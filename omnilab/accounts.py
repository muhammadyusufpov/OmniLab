import json
from pathlib import Path

from django.conf import settings
from django.contrib.auth import authenticate, get_user_model, login, logout
from django.contrib.auth.decorators import login_required
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.http import HttpResponseBadRequest, JsonResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import Resolver404, resolve, reverse
from django.views.decorators.http import require_POST

from .models import SavedExperiment


def _available():
    return settings.OMNILAB_ACCOUNTS_ENABLED


def _next_destination(request):
    target = request.POST.get("next") or request.GET.get("next") or ""
    if not target.startswith("/") or target.startswith("//") or "?" in target or "#" in target:
        return ""
    try:
        route = resolve(target).url_name or ""
    except Resolver404:
        return ""
    if route in {"chemistry_lab", "first_experiment", "reaction_pair_index", "guide_library"} or route.startswith("guide_"):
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
        return redirect(_next_destination(request) or "dashboard")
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
        return redirect(_next_destination(request) or "dashboard")
    return _auth_page(request, "signup")


def sign_in(request):
    if request.user.is_authenticated:
        return redirect(_next_destination(request) or "dashboard")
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
            return _auth_page(request, "signin", "Email or password is incorrect.", email, "password")
        login(request, user)
        return redirect(_next_destination(request) or "dashboard")
    return _auth_page(request, "signin")


@require_POST
def sign_out(request):
    logout(request)
    return redirect("index")


@login_required(login_url="sign_in")
def dashboard(request):
    return render(request, "account/dashboard.html", {
        "saved_work": SavedExperiment.objects.filter(owner=request.user)[:30],
    })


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
    return JsonResponse({"id": experiment.pk, "dashboard_url": reverse("dashboard")}, status=201)


@login_required(login_url="sign_in")
def open_saved_chemicals(request, pk):
    experiment = get_object_or_404(SavedExperiment, pk=pk, owner=request.user)
    return render(request, "account/open_saved.html", {"chemicals": experiment.chemicals})


@login_required(login_url="sign_in")
@require_POST
def delete_saved_chemicals(request, pk):
    experiment = get_object_or_404(SavedExperiment, pk=pk, owner=request.user)
    experiment.delete()
    return redirect("dashboard")
