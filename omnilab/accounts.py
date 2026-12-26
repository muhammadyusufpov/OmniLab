import json
import os
import hashlib
import hmac
import re
from pathlib import Path
from urllib.parse import urlparse

from django.conf import settings
from django.contrib.auth import authenticate, get_user_model, login, logout
from django.contrib.auth import update_session_auth_hash
from django.contrib.auth.forms import PasswordChangeForm, SetPasswordForm
from django.contrib.auth.decorators import login_required
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.http import HttpResponseBadRequest, Http404, JsonResponse
from django.http import HttpResponse
from PIL import Image, UnidentifiedImageError
from django.shortcuts import get_object_or_404, redirect, render
from django.db import transaction
from django.urls import Resolver404, resolve, reverse
from django.views.decorators.http import require_POST

from .models import SavedExperiment, ExperimentNotebook, LabNotebook, UserProfile
from .measured_experiment import calculate_measured_transfers, UnsupportedExperiment, GLASSWARE, REACTION_EQUATION
from datetime import date


def _available():
    return settings.OMNILAB_ACCOUNTS_ENABLED


def _next_destination(request):
    target = request.POST.get("next") or request.GET.get("next") or ""
    if not target.startswith("/") or target.startswith("//") or "?" in target:
        return ""
    if "#" in target:
        path, fragment = target.split("#", 1)
        if path == reverse("chemical_inventory") and re.fullmatch(r"chemical-[a-z0-9-]+", fragment, re.I):
            return target
        return ""
    try:
        route = resolve(target).url_name or ""
    except Resolver404:
        return ""
    if route in {"chemistry_lab", "chemical_inventory", "measured_neutralization", "first_experiment", "reaction_pair_index", "guide_library"} or route.startswith("guide_"):
        return target
    return ""


def _auth_page(request, mode, error=None, email="", error_field=None):
    return render(request, "account/auth.html", {
        "mode": mode, "error": error, "email": email, "error_field": error_field,
        "available": _available(), "next_destination": _next_destination(request),
        "oauth_github_enabled": bool(settings.SOCIALACCOUNT_PROVIDERS['github'].get('APP')),
        "oauth_google_enabled": bool(settings.SOCIALACCOUNT_PROVIDERS['google'].get('APP')),
    }, status=503 if not _available() else 200)


def sign_up(request):
    if request.user.is_authenticated:
        return redirect(_next_destination(request) or settings.LOGIN_REDIRECT_URL)
    if not _available():
        return _auth_page(request, "signup")
    if request.method == "POST":
        email = request.POST.get("email", "").strip().lower()
        password = request.POST.get("password", "")
        try:
            validate_email(email)
        except ValidationError:
            return _auth_page(request, "signup", "Enter a valid email address.", email, "email")
        if len(email) > 150:
            return _auth_page(request, "signup", "Enter a valid email address.", email, "email")
        User = get_user_model()
        if User.objects.filter(username__iexact=email).exists():
            return _auth_page(request, "signup", "This email is already in use.", email, "email")
        try:
            validate_password(password)
        except ValidationError as exc:
            return _auth_page(request, "signup", " ".join(exc.messages), email, "password")
        user = User.objects.create_user(username=email, email=email, password=password)
        login(request, user, backend='django.contrib.auth.backends.ModelBackend')
        request.session['omnilab_signup_completed'] = True
        return redirect(_next_destination(request) or settings.LOGIN_REDIRECT_URL)
    return _auth_page(request, "signup")


def sign_in(request):
    if request.user.is_authenticated:
        return redirect(_next_destination(request) or settings.LOGIN_REDIRECT_URL)
    if not _available():
        return _auth_page(request, "signin")
    if request.method == "POST":
        email = request.POST.get("email", "").strip().lower()
        try:
            validate_email(email)
        except ValidationError:
            return _auth_page(request, "signin", "Enter a valid email address.", email, "email")
        user = authenticate(request, username=email, password=request.POST.get("password", ""))
        if user is None:
            return _auth_page(request, "signin", "Incorrect email or password.", email, "password")
        login(request, user)
        return redirect(_next_destination(request) or settings.LOGIN_REDIRECT_URL)
    return _auth_page(request, "signin")


@require_POST
def sign_out(request):
    logout(request)
    return redirect(settings.OMNILAB_PUBLIC_ORIGIN + "/" if settings.IS_PRODUCTION_ENVIRONMENT else "index")


@login_required(login_url="sign_in")
def dashboard(request):
    if request.GET.get("section") == "settings":
        return redirect("account_settings", account_id=_account_id(request.user))
    return render(request, "account/dashboard.html", _dashboard_context(request))


def _identity_suffix(user):
    return hmac.new(settings.SECRET_KEY.encode(), f"omnilab-settings:{user.pk}".encode(), hashlib.sha256).hexdigest()[:20]


def _workspace_id(user):
    return f"wsp-{_identity_suffix(user)}"


def _account_id(user):
    return f"usr-{_identity_suffix(user)}"


@login_required(login_url="sign_in")
def workspace_settings(request, workspace_id):
    if workspace_id != _workspace_id(request.user):
        raise Http404("Workspace not found.")
    if request.method == "POST":
        action = request.POST.get("action")
        profile, _ = UserProfile.objects.get_or_create(user=request.user)
        error = None
        if action == "name":
            name = " ".join(request.POST.get("workspace_name", "").split())
            if not name or len(name) > 80:
                error = "Enter a workspace name of 80 characters or fewer."
            else:
                profile.workspace_name = name
                profile.save(update_fields=["workspace_name"])
        elif action == "email":
            email = request.POST.get("workspace_email", "").strip()
            try:
                validate_email(email)
            except ValidationError:
                error = "Enter a valid email address."
            if not error:
                profile.workspace_email = email
                profile.save(update_fields=["workspace_email"])
        elif action == "avatar":
            upload = request.FILES.get("workspace_avatar")
            if not upload:
                error = "Choose an image."
            elif upload.size > 5 * 1024 * 1024:
                error = "Image must be 5 MB or smaller."
            else:
                try:
                    image = Image.open(upload)
                    image.verify()
                    if image.format not in {"JPEG", "PNG", "WEBP"}:
                        error = "Choose a JPEG, PNG, or WebP image."
                except (UnidentifiedImageError, OSError, ValueError):
                    error = "Choose a valid image."
                finally:
                    upload.seek(0)
            if not error:
                if not all(os.getenv(key) for key in ("IMAGEKIT_URL_ENDPOINT", "IMAGEKIT_PUBLIC_KEY", "IMAGEKIT_PRIVATE_KEY")):
                    error = "Avatar storage is unavailable. Try again later."
                else:
                    try:
                        profile.workspace_avatar.save(upload.name, upload, save=True)
                    except Exception:
                        error = "Avatar upload failed. Try again later."
        elif action == "avatar_reset":
            if profile.workspace_avatar:
                profile.workspace_avatar.delete(save=True)
        else:
            return HttpResponseBadRequest("Unknown workspace action.")
        if error:
            return render(request, "account/dashboard.html", _dashboard_context(request, workspace_settings_section=True, workspace_error=error), status=400)
        return redirect(reverse("workspace_settings", kwargs={"workspace_id": workspace_id}) + "?saved=1")
    return render(request, "account/dashboard.html", _dashboard_context(request, workspace_settings_section=True))


@login_required(login_url="sign_in")
def account_settings(request, account_id):
    if account_id != _account_id(request.user):
        raise Http404("Account not found.")
    return render(request, "account/dashboard.html", _dashboard_context(request, settings_section=True))


def _dashboard_context(request, **extra):
    selected = None
    if request.GET.get("section") != "settings" and request.GET.get("notebook", "").isdecimal():
        selected = get_object_or_404(LabNotebook, pk=request.GET["notebook"], owner=request.user)
    profile = UserProfile.objects.filter(user=request.user).first()
    social_avatar_url = ""
    social_name = ""
    for account in request.user.socialaccount_set.filter(provider__in=("google", "github")):
        data = account.extra_data or {}
        candidate = data.get("picture") if account.provider == "google" else data.get("avatar_url")
        name = data.get("name")
        if not social_name and isinstance(name, str):
            social_name = name.strip()
        if not social_avatar_url and isinstance(candidate, str) and urlparse(candidate).scheme == "https" and urlparse(candidate).netloc:
            social_avatar_url = candidate
    full_name = request.user.get_full_name().strip()
    profile_full_name = full_name or social_name
    display_name = full_name or social_name or (request.user.email or request.user.username).split("@")[0]
    initial = (profile.monogram if profile and profile.monogram else (full_name or display_name)[:1]).upper()
    context = {
        "saved_work": SavedExperiment.objects.filter(owner=request.user)[:30],
        "notebooks": ExperimentNotebook.objects.filter(owner=request.user)[:30],
        "lab_notebooks": LabNotebook.objects.filter(owner=request.user),
        "selected_notebook": selected,
        "notebook_section": request.GET.get("section") == "notebook" or selected is not None,
        "settings_section": False,
        "workspace_settings_section": False,
        "workspace_id": _workspace_id(request.user),
        "workspace_name": profile.workspace_name if profile else "My Workspace",
        "workspace_email": (profile.workspace_email if profile and profile.workspace_email else request.user.email),
        "workspace_avatar_url": profile.workspace_avatar.url if profile and profile.workspace_avatar else "",
        "account_id": _account_id(request.user),
        "profile": profile,
        "display_name": display_name,
        "profile_full_name": profile_full_name,
        "avatar_initial": initial or "?",
        "avatar_can_reset": bool(profile and (profile.avatar or profile.monogram)),
        "monogram_color": (profile.monogram_color if profile and profile.monogram_color else "#e8dcff"),
        "social_avatar_url": social_avatar_url,
        "password_form": PasswordChangeForm(request.user) if request.user.has_usable_password() else SetPasswordForm(request.user),
    }
    context.update(extra)
    return context


@login_required(login_url="sign_in")
@require_POST
def update_account_settings(request):
    action = request.POST.get("action")
    user = request.user
    error = None
    if action == "name":
        full_name = " ".join(request.POST.get("full_name", "").split())
        if not full_name or len(full_name) > 150:
            error = "Enter a name of up to 150 characters."
        else:
            user.first_name, _, user.last_name = full_name.partition(" ")
            user.save(update_fields=["first_name", "last_name"])
    elif action == "email":
        email = request.POST.get("email", "").strip().lower()
        try:
            validate_email(email)
        except ValidationError:
            error = "Enter a valid email address."
        if not error and (len(email) > 150 or get_user_model().objects.exclude(pk=user.pk).filter(username__iexact=email).exists()):
            error = "This email is unavailable."
        if not error:
            with transaction.atomic():
                user.username = email
                user.email = email
                user.save(update_fields=["username", "email"])
    elif action == "avatar":
        upload = request.FILES.get("avatar")
        if not upload:
            error = "Choose an image."
        elif upload.size > 5 * 1024 * 1024:
            error = "Image must be 5 MB or smaller."
        else:
            try:
                image = Image.open(upload)
                image.verify()
                if image.format not in {"JPEG", "PNG", "WEBP"}:
                    error = "Choose a JPEG, PNG, or WebP image."
            except (UnidentifiedImageError, OSError, ValueError):
                error = "Choose a valid image."
            finally:
                upload.seek(0)
            if not error:
                if not all(os.getenv(key) for key in ("IMAGEKIT_URL_ENDPOINT", "IMAGEKIT_PUBLIC_KEY", "IMAGEKIT_PRIVATE_KEY")):
                    error = "Avatar storage is unavailable. Try again later."
                else:
                    try:
                        profile, _ = UserProfile.objects.get_or_create(user=user)
                        profile.avatar.save(upload.name, upload, save=True)
                    except Exception:
                        error = "Avatar upload failed. Try again later."
    elif action == "monogram":
        monogram = request.POST.get("monogram", "").strip().upper()
        color = request.POST.get("monogram_color", "#e8dcff")
        if not monogram:
            monogram = _dashboard_context(request)["avatar_initial"]
        if len(monogram) != 1 or not monogram.isalpha():
            error = "Enter one letter for your monogram."
        elif color not in ("#c9edff", "#b7f9d4", "#cefaad", "#f7ddc9", "#f5c5ff", "#e8dcff", "#f8d2d7", "#fff3ac"):
            error = "Choose a monogram color."
        else:
            profile, _ = UserProfile.objects.get_or_create(user=user)
            profile.monogram = monogram
            profile.monogram_color = color
            profile.avatar = None
            profile.save(update_fields=["monogram", "monogram_color", "avatar"])
    elif action == "avatar_reset":
        profile, _ = UserProfile.objects.get_or_create(user=user)
        profile.avatar = None
        profile.monogram = ""
        profile.monogram_color = "#e8dcff"
        profile.save(update_fields=["avatar", "monogram", "monogram_color"])
    elif action == "password":
        if len(request.POST.get("new_password1", "")) < 8:
            error = "Use at least 8 characters."
        else:
            form = PasswordChangeForm(user, request.POST) if user.has_usable_password() else SetPasswordForm(user, request.POST)
            if form.is_valid():
                form.save()
                update_session_auth_hash(request, user)
            else:
                error = " ".join(message for errors in form.errors.values() for message in errors)
    elif action == "delete_account":
        if request.POST.get("confirmation", "") != "delete my account":
            error = "Type delete my account to confirm."
        else:
            profile = UserProfile.objects.filter(user=user).first()
            try:
                if profile and profile.avatar:
                    profile.avatar.delete(save=False)
                if profile and profile.workspace_avatar:
                    profile.workspace_avatar.delete(save=False)
            except Exception:
                error = "Account deletion is unavailable. Try again later."
            if not error:
                user.delete()
                logout(request)
                return redirect(settings.OMNILAB_PUBLIC_ORIGIN + "/" if settings.IS_PRODUCTION_ENVIRONMENT else "index")
    else:
        return HttpResponseBadRequest("Unknown account action.")
    if error:
        return render(request, "account/dashboard.html", _dashboard_context(request, settings_section=True, settings_error=error, settings_error_action=action), status=400)
    return redirect(reverse("account_settings", kwargs={"account_id": _account_id(user)}) + "?saved=" + action)


LAB_SNAPSHOT_KEYS = frozenset({
    "savedChemicals", "savedLiquidColor", "savedPourVolumeMl", "savedReaction", "savedGlasswareType", "savedWorkbenchVessel", "twoVessels",
    "measuredGlassware:v1", "manualGlassware:v1", "physicalTools:v1", "experimentalApparatus:v1", "measurementInstruments:v1",
})
LAB_WORKBENCH_VESSELS = frozenset({
    "flask", "beaker", "tube", "cylinder", "Volumetric Flask", "Round Bottom Flask",
    "Florence Flask", "Separatory Funnel", "Dropping Funnel", "Reagent Bottle",
    "Evaporating Dish", "Crucible", "Mortar and Pestle", "Condenser",
    "Distillation Flask", "Gas Collection Jar", "Petri Dish", "Sample Vial", "Desiccator",
})


@login_required(login_url="sign_in")
@require_POST
def save_lab_notebook(request):
    if not _available():
        return JsonResponse({"error": "Accounts are unavailable."}, status=503)
    if len(request.body) > 100_000:
        return JsonResponse({"error": "This experiment is too large to save."}, status=400)
    try:
        payload = json.loads(request.body)
        if not isinstance(payload, dict):
            raise ValueError("Invalid experiment.")
        title = payload.get("title", "")
        note = payload.get("note", "")
        snapshot = payload.get("snapshot")
        if not isinstance(title, str) or len(title.strip()) > 100:
            raise ValueError("Name must be 100 characters or fewer.")
        if not isinstance(note, str) or len(note) > 280:
            raise ValueError("Note must be 280 characters or fewer.")
        if not isinstance(snapshot, dict) or snapshot.get("version") != 1:
            raise ValueError("Invalid experiment state.")
        state = snapshot.get("storage")
        if not isinstance(state, dict) or set(state) - LAB_SNAPSHOT_KEYS:
            raise ValueError("Invalid experiment state.")
        if any(not isinstance(value, str) or len(value) > 60_000 for value in state.values()):
            raise ValueError("Invalid experiment state.")
        if "savedGlasswareType" in state and state["savedGlasswareType"] not in ("Reagent Bottle", "Volumetric Flask"):
            raise ValueError("Invalid source glassware.")
        if "savedWorkbenchVessel" in state and state["savedWorkbenchVessel"] not in LAB_WORKBENCH_VESSELS:
            raise ValueError("Invalid workbench vessel.")
        if "savedPourVolumeMl" in state:
            try:
                volume = int(state["savedPourVolumeMl"])
            except ValueError:
                raise ValueError("Invalid poured volume.")
            vessel = state.get("savedWorkbenchVessel")
            capacity = {"tube": 25, "beaker": 100}.get(vessel)
            if (capacity is None or "savedGlasswareType" in state
                    or not 0 < volume <= capacity or str(volume) != state["savedPourVolumeMl"]):
                raise ValueError("Invalid poured volume.")
        if "savedChemicals" in state:
            chemicals = json.loads(state["savedChemicals"])
            if not isinstance(chemicals, list) or len(chemicals) > 20 or any(
                not isinstance(item, str) or item not in _CHEMICAL_IDS for item in chemicals
            ):
                raise ValueError("Invalid chemical selection.")
    except (ValueError, TypeError, UnicodeDecodeError) as exc:
        return JsonResponse({"error": str(exc)}, status=400)
    with transaction.atomic():
        get_user_model().objects.select_for_update().get(pk=request.user.pk)
        if not title.strip():
            used = set(LabNotebook.objects.filter(owner=request.user, title__startswith="Untitled")
                       .values_list("title", flat=True))
            title = "Untitled"
            suffix = 2
            while title in used:
                title = f"Untitled {suffix}"
                suffix += 1
        notebook = LabNotebook.objects.create(
            owner=request.user, title=title.strip(), note=note.strip(), snapshot=snapshot,
        )
    return JsonResponse({"id": notebook.pk, "title": notebook.title,
                         "dashboard_url": settings.LOGIN_REDIRECT_URL + "?section=notebook"}, status=201)


@login_required(login_url="sign_in")
@require_POST
def delete_lab_notebook(request, pk):
    notebook = get_object_or_404(LabNotebook, pk=pk, owner=request.user)
    if request.POST.get("confirm") != "delete":
        return HttpResponseBadRequest("Confirm deletion first.")
    notebook.delete()
    return redirect(settings.LOGIN_REDIRECT_URL + "?section=notebook")


def _notebook_result(notebook):
    actions = notebook.actions
    legacy_bottle_cap_open = any(
        action.get("type") == "prepare" and action.get("vessel", "reagent_bottle") == "reagent_bottle"
        for action in actions if isinstance(action, dict)
    ) and not any(action.get("type") == "set_bottle_cap" for action in actions if isinstance(action, dict))
    return calculate_measured_transfers(actions, legacy_bottle_cap_open=legacy_bottle_cap_open)


@login_required(login_url="sign_in")
@require_POST
def save_notebook(request):
    if not _available():
        return JsonResponse({"error": "Accounts are unavailable."}, status=503)
    if len(request.body) > 16000:
        return JsonResponse({"error": "Notebook is too large."}, status=400)
    try:
        payload = json.loads(request.body)
        if not isinstance(payload, dict):
            raise ValueError("Enter notebook details.")
        title = payload.get("title")
        day = payload.get("date")
        minutes = payload.get("duration_minutes")
        actions = payload.get("actions")
        if not isinstance(title, str) or not 1 <= len(title.strip()) <= 100:
            raise ValueError("Enter a title of up to 100 characters.")
        if not isinstance(day, str) or date.fromisoformat(day).isoformat() != day:
            raise ValueError("Enter a valid date.")
        if not isinstance(minutes, int) or isinstance(minutes, bool) or not 0 <= minutes <= 1440:
            raise ValueError("Enter a duration from 0 to 1440 minutes.")
        for key in ("observation", "conclusion", "notes"):
            if not isinstance(payload.get(key, ""), str) or len(payload.get(key, "")) > 2000:
                raise ValueError(f"{key.capitalize()} must be under 2000 characters.")
        if not isinstance(actions, list) or not any(a.get("type") == "transfer" for a in actions if isinstance(a, dict)):
            raise ValueError("Transfer a solution before saving a notebook.")
        _notebook = calculate_measured_transfers(actions)
        if not _notebook["result"]:
            raise ValueError("Transfer a solution before saving a notebook.")
    except (ValueError, TypeError, UnicodeDecodeError, UnsupportedExperiment) as exc:
        return JsonResponse({"error": str(exc)}, status=400)
    notebook_id = payload.get("notebook_id")
    if notebook_id is not None:
        if not isinstance(notebook_id, int) or isinstance(notebook_id, bool):
            return JsonResponse({"error": "Invalid notebook."}, status=400)
        notebook = get_object_or_404(ExperimentNotebook, pk=notebook_id, owner=request.user)
        status = 200
    else:
        if ExperimentNotebook.objects.filter(owner=request.user).count() >= 30:
            return JsonResponse({"error": "Delete a notebook before adding another."}, status=400)
        notebook = ExperimentNotebook(owner=request.user)
        status = 201
    notebook.title = title.strip()
    notebook.experiment_date = day
    notebook.duration_minutes = minutes
    notebook.actions = actions
    notebook.observation = payload.get("observation", "")
    notebook.conclusion = payload.get("conclusion", "")
    notebook.notes = payload.get("notes", "")
    notebook.save()
    return JsonResponse({"id": notebook.pk, "dashboard_url": settings.LOGIN_REDIRECT_URL}, status=status)


@login_required(login_url="sign_in")
def open_notebook(request, pk):
    notebook = get_object_or_404(ExperimentNotebook, pk=pk, owner=request.user)
    return render(request, "account/notebook.html", {
        "notebook": notebook,
        "steps": _notebook_result(notebook)["steps"],
    })


@login_required(login_url="sign_in")
def export_notebook(request, pk):
    notebook = get_object_or_404(ExperimentNotebook, pk=pk, owner=request.user)
    result = _notebook_result(notebook)
    document = {
        "title": notebook.title, "date": notebook.experiment_date.isoformat(),
        "duration_minutes": notebook.duration_minutes,
        "experiment": "Measured HCl and NaOH neutralization", "equation": REACTION_EQUATION,
        "apparatus": sorted({GLASSWARE[a.get("vessel", "reagent_bottle")]["label"] for a in notebook.actions if a.get("type") == "prepare"}) + ["250 mL beaker"],
        "materials": sorted({f'{a["chemical"]}(aq)' for a in notebook.actions if a.get("type") == "prepare"}),
        "parameters_and_actions": notebook.actions, "steps": result["steps"],
        "graph": {"x": "Total transferred volume (mL)", "y": "Theoretical NaCl (g)",
                  "points": [{"volume_ml": s["total_volume_ml"], "theoretical_nacl_g": s["theoretical_nacl_g"]} for s in result["steps"]]},
        "result": result["result"], "observation": notebook.observation,
        "conclusion": notebook.conclusion, "notes": notebook.notes,
        "study_boundary": "Educational aid, not a verified simulation or a replacement for supervision. The ideal model does not calculate pH, temperature, speed, or measured yield.",
        "sources": ["https://openstax.org/books/chemistry-2e/pages/3-3-molarity", "https://openstax.org/books/chemistry-2e/pages/4-5-quantitative-chemical-analysis"],
    }
    response = HttpResponse(json.dumps(document, ensure_ascii=False, indent=2), content_type="application/json; charset=utf-8")
    response["Content-Disposition"] = f'attachment; filename="omnilab-notebook-{notebook.pk}.json"'
    return response


@login_required(login_url="sign_in")
@require_POST
def delete_notebook(request, pk):
    notebook = get_object_or_404(ExperimentNotebook, pk=pk, owner=request.user)
    notebook.delete()
    return redirect(settings.LOGIN_REDIRECT_URL)


_CHEMICAL_IDS = {
    item["id"] for item in json.loads(
        (Path(settings.BASE_DIR) / "static/js/chemicaldata.json").read_text()
    )
}


@login_required(login_url="sign_in")
@require_POST
def save_chemicals(request):
    if not _available():
        return JsonResponse({"error": "Accounts are unavailable."}, status=503)
    try:
        payload = json.loads(request.body)
    except (ValueError, UnicodeDecodeError):
        return HttpResponseBadRequest("Invalid request")
    chemicals = payload.get("chemicals") if isinstance(payload, dict) else None
    if not isinstance(chemicals, list) or not 1 <= len(chemicals) <= 20:
        return JsonResponse({"error": "Select chemicals before saving."}, status=400)
    if any(not isinstance(item, str) or item not in _CHEMICAL_IDS for item in chemicals):
        return JsonResponse({"error": "Invalid chemical selection."}, status=400)
    if len(set(chemicals)) != len(chemicals):
        return JsonResponse({"error": "Each chemical can appear once."}, status=400)
    if SavedExperiment.objects.filter(owner=request.user).count() >= 30:
        return JsonResponse({"error": "Delete a saved set before adding another."}, status=400)
    experiment = SavedExperiment.objects.create(
        owner=request.user,
        title=" + ".join(chemicals[:3]) + (" + more" if len(chemicals) > 3 else ""),
        chemicals=chemicals,
    )
    return JsonResponse({"id": experiment.pk, "dashboard_url": settings.LOGIN_REDIRECT_URL}, status=201)


@login_required(login_url="sign_in")
def open_saved_chemicals(request, pk):
    get_object_or_404(SavedExperiment, pk=pk, owner=request.user)
    return redirect(f"{reverse('chemistry_lab')}?saved_chemicals={pk}")


@login_required(login_url="sign_in")
@require_POST
def delete_saved_chemicals(request, pk):
    experiment = get_object_or_404(SavedExperiment, pk=pk, owner=request.user)
    experiment.delete()
    return redirect(settings.LOGIN_REDIRECT_URL)
