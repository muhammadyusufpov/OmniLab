import json
import re
from io import BytesIO
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core import mail
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.urls import reverse
from types import SimpleNamespace

from allauth.core.exceptions import ImmediateHttpResponse
from allauth.socialaccount.models import SocialAccount
from .oauth import OmniLabSocialAccountAdapter

from .models import SavedExperiment, UserProfile
from .accounts import _workspace_id, _account_id


@override_settings(OMNILAB_ACCOUNTS_ENABLED=True)
class AccountSettingsTests(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(
            username="profile@example.com", email="profile@example.com", password="Good-password-2026",
        )
        self.client.force_login(self.user)

    def test_workspace_and_account_routes_share_identity_and_block_other_users(self):
        workspace_id = _workspace_id(self.user)
        account_id = _account_id(self.user)
        self.assertTrue(workspace_id.startswith("wsp-"))
        self.assertEqual(workspace_id.removeprefix("wsp-"), account_id.removeprefix("usr-"))
        workspace_url = reverse("workspace_settings", args=[workspace_id])
        account_url = reverse("account_settings", args=[account_id])
        self.assertTrue(workspace_url.startswith("/w/"))
        self.assertTrue(account_url.startswith("/u/usr-"))
        workspace = self.client.get(workspace_url)
        self.assertContains(workspace, workspace_id)
        self.assertContains(workspace, f'href="{workspace_url}"')
        self.assertContains(workspace, f'href="{account_url}"')
        self.assertContains(self.client.get(account_url), 'id="profile"')
        self.assertRedirects(self.client.get(reverse("dashboard") + "?section=settings"), account_url)
        other = get_user_model().objects.create_user(username="other@example.com", email="other@example.com", password="Good-password-2026")
        self.assertEqual(self.client.get(reverse("workspace_settings", args=[_workspace_id(other)])).status_code, 404)
        self.assertEqual(self.client.get(reverse("account_settings", args=[_account_id(other)])).status_code, 404)

    def test_settings_navigation_and_profile_updates(self):
        page = self.client.get(reverse("account_settings", args=[_account_id(self.user)]))
        self.assertContains(page, 'id="profile"')
        self.assertContains(page, 'href="#security"')
        self.assertContains(page, 'enctype="multipart/form-data"')
        self.assertContains(page, 'class="avatar-monogram"')
        self.assertNotContains(page, "Workspace /")
        self.assertNotContains(page, "Introducing Sandboxes")
        self.client.post(reverse("update_account_settings"), {"action": "name", "full_name": "Ada Lovelace"})
        self.user.refresh_from_db()
        self.assertEqual(self.user.get_full_name(), "Ada Lovelace")
        self.assertNotContains(page, 'id="email-current-password"')
        self.assertContains(page, 'Settings</a>')
        response = self.client.post(reverse("update_account_settings"), {
            "action": "email", "email": "new@example.com",
        })
        self.assertEqual(response.status_code, 302)
        self.user.refresh_from_db()
        self.assertEqual(self.user.email, "new@example.com")
        self.assertEqual(self.user.username, "new@example.com")

    def test_password_change_keeps_session(self):
        page = self.client.get(reverse("account_settings", args=[_account_id(self.user)]))
        self.assertContains(page, 'data-open-dialog="password-dialog">Update Password</button>')
        response = self.client.post(reverse("update_account_settings"), {
            "action": "password", "old_password": "Good-password-2026",
            "new_password1": "Better-password-2026", "new_password2": "Better-password-2026",
        })
        self.assertEqual(response.status_code, 302)
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password("Better-password-2026"))
        self.assertEqual(self.client.get(reverse("dashboard")).status_code, 200)

    def test_oauth_account_creates_first_password_in_modal(self):
        self.user.set_unusable_password()
        self.user.save(update_fields=["password"])
        self.client.force_login(self.user)
        SocialAccount.objects.create(user=self.user, provider="google", uid="new-oauth", extra_data={"name": "Ada Lovelace"})
        page = self.client.get(reverse("account_settings", args=[_account_id(self.user)]))
        self.assertContains(page, 'data-open-dialog="password-dialog">Create Password</button>')
        self.assertContains(page, 'value="Ada Lovelace"')
        self.assertNotContains(page, 'id="old-password"')
        short = self.client.post(reverse("update_account_settings"), {"action": "password", "new_password1": "short", "new_password2": "short"})
        self.assertEqual(short.status_code, 400)
        self.assertContains(short, 'id="password-error" class="settings-field-error" role="alert"', status_code=400)
        self.assertContains(short, "Use at least 8 characters.", status_code=400)
        self.user.refresh_from_db()
        self.assertFalse(self.user.has_usable_password())
        response = self.client.post(reverse("update_account_settings"), {"action": "password", "new_password1": "Good-password-2027", "new_password2": "Good-password-2027"})
        self.assertEqual(response.status_code, 302)
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password("Good-password-2027"))
        self.assertContains(self.client.get(reverse("account_settings", args=[_account_id(self.user)])), 'data-open-dialog="password-dialog">Update Password</button>')

    def test_delete_account_requires_exact_phrase_and_removes_saved_work(self):
        SavedExperiment.objects.create(owner=self.user, title="Test experiment", chemicals=[])
        denied = self.client.post(reverse("update_account_settings"), {"action": "delete_account", "confirmation": "sudo delete my account"})
        self.assertEqual(denied.status_code, 400)
        self.assertTrue(get_user_model().objects.filter(pk=self.user.pk).exists())
        response = self.client.post(reverse("update_account_settings"), {"action": "delete_account", "confirmation": "delete my account"})
        self.assertRedirects(response, reverse("index"))
        self.assertFalse(get_user_model().objects.filter(pk=self.user.pk).exists())
        self.assertFalse(SavedExperiment.objects.filter(title="Test experiment").exists())
        self.assertRedirects(self.client.get(reverse("dashboard")), "/sign-in/?next=/dashboard/")

    def test_delete_account_removes_uploaded_avatar_first(self):
        profile = UserProfile.objects.create(user=self.user, avatar="avatars/test.png")
        with patch("config.storage_backends.ImageKit.list_files") as listed, patch("config.storage_backends.ImageKit.delete_file") as deleted:
            listed.return_value.list = [SimpleNamespace(file_path="/avatars/test.png", file_id="test-id")]
            response = self.client.post(reverse("update_account_settings"), {"action": "delete_account", "confirmation": "delete my account"})
        self.assertEqual(response.status_code, 302)
        deleted.assert_called_once_with(file_id="test-id")
        self.assertFalse(UserProfile.objects.filter(pk=profile.pk).exists())

    def test_avatar_rejects_non_image_and_large_file(self):
        for upload in [
            SimpleUploadedFile("avatar.png", b"not an image", content_type="image/png"),
            SimpleUploadedFile("avatar.png", b"x" * (5 * 1024 * 1024 + 1), content_type="image/png"),
        ]:
            with self.subTest(upload=upload.size):
                response = self.client.post(reverse("update_account_settings"), {"action": "avatar", "avatar": upload})
                self.assertEqual(response.status_code, 400)
        self.assertFalse(UserProfile.objects.filter(user=self.user).exists())

    def test_avatar_upload_uses_imagekit_storage(self):
        from PIL import Image

        buffer = BytesIO()
        Image.new("RGB", (16, 16), "green").save(buffer, format="PNG")
        upload = SimpleUploadedFile("avatar.png", buffer.getvalue(), content_type="image/png")
        with patch.dict("os.environ", {
            "IMAGEKIT_URL_ENDPOINT": "https://ik.example.test/demo",
            "IMAGEKIT_PUBLIC_KEY": "public-test", "IMAGEKIT_PRIVATE_KEY": "private-test",
        }), patch("config.storage_backends.ImageKit.upload_file") as send:
            send.return_value.file_path = "/avatars/unique-avatar.png"
            response = self.client.post(reverse("update_account_settings"), {"action": "avatar", "avatar": upload})
            page = self.client.get(reverse("account_settings", args=[_account_id(self.user)]))
        self.assertEqual(response.status_code, 302)
        self.assertEqual(self.user.omnilab_profile.avatar.name, "avatars/unique-avatar.png")
        self.assertTrue(send.called)
        self.assertContains(page, 'class="avatar-photo"', count=4)
        self.assertNotContains(page, 'class="avatar-photo-backdrop"')
        self.assertContains(page, 'https://ik.example.test/demo/tr:w-400/avatars/unique-avatar.png')
        self.assertNotContains(page, 'fo-face')

    def test_workspace_identity_is_saved_and_kept_separate_from_account(self):
        workspace_url = reverse("workspace_settings", args=[_workspace_id(self.user)])
        self.assertEqual(self.client.post(workspace_url, {"action": "name", "workspace_name": "  Chemistry   Team  "}).status_code, 302)
        self.assertEqual(self.client.post(workspace_url, {"action": "email", "workspace_email": "updates@example.com"}).status_code, 302)
        self.user.refresh_from_db()
        profile = self.user.omnilab_profile
        self.assertEqual(profile.workspace_name, "Chemistry Team")
        self.assertEqual(profile.workspace_email, "updates@example.com")
        self.assertEqual(self.user.email, "profile@example.com")
        self.assertContains(self.client.get(reverse("dashboard")), "Chemistry Team")
        self.assertContains(self.client.get(workspace_url), "updates@example.com")
        other = get_user_model().objects.create_user(username="other@example.com", email="other@example.com", password="Good-password-2026")
        self.assertEqual(self.client.post(reverse("workspace_settings", args=[_workspace_id(other)]), {"action": "name", "workspace_name": "Other"}).status_code, 404)

    def test_workspace_settings_reject_invalid_identity(self):
        workspace_url = reverse("workspace_settings", args=[_workspace_id(self.user)])
        self.assertEqual(self.client.post(workspace_url, {"action": "name", "workspace_name": " "}).status_code, 400)
        self.assertEqual(self.client.post(workspace_url, {"action": "email", "workspace_email": "not-an-email"}).status_code, 400)
        self.assertEqual(self.client.post(workspace_url, {"action": "avatar", "workspace_avatar": SimpleUploadedFile("x.png", b"not an image", content_type="image/png")}).status_code, 400)

    def test_workspace_avatar_upload_and_reset(self):
        from PIL import Image

        workspace_url = reverse("workspace_settings", args=[_workspace_id(self.user)])
        buffer = BytesIO()
        Image.new("RGB", (16, 16), "green").save(buffer, format="PNG")
        upload = SimpleUploadedFile("workspace.png", buffer.getvalue(), content_type="image/png")
        with patch.dict("os.environ", {
            "IMAGEKIT_URL_ENDPOINT": "https://ik.example.test/demo",
            "IMAGEKIT_PUBLIC_KEY": "public-test", "IMAGEKIT_PRIVATE_KEY": "private-test",
        }), patch("config.storage_backends.ImageKit.upload_file") as send:
            send.return_value.file_path = "/workspace_avatars/unique-workspace.png"
            response = self.client.post(workspace_url, {"action": "avatar", "workspace_avatar": upload})
        self.assertEqual(response.status_code, 302)
        self.user.omnilab_profile.refresh_from_db()
        self.assertEqual(self.user.omnilab_profile.workspace_avatar.name, "workspace_avatars/unique-workspace.png")
        self.assertContains(self.client.get(workspace_url), "unique-workspace.png")
        with patch("config.storage_backends.ImageKit.list_files") as listed, patch("config.storage_backends.ImageKit.delete_file") as deleted:
            listed.return_value.list = [SimpleNamespace(file_path="/workspace_avatars/unique-workspace.png", file_id="test-id")]
            response = self.client.post(workspace_url, {"action": "avatar_reset"})
        self.assertEqual(response.status_code, 302)
        deleted.assert_called_once_with(file_id="test-id")
        self.user.omnilab_profile.refresh_from_db()
        self.assertFalse(self.user.omnilab_profile.workspace_avatar)

    def test_monogram_and_reset_follow_name(self):
        self.client.post(reverse("update_account_settings"), {"action": "name", "full_name": "Ada Lovelace"})
        page = self.client.get(reverse("account_settings", args=[_account_id(self.user)]))
        self.assertContains(page, 'aria-label="Your initial">A</span>')
        self.assertNotContains(page, "Reset to default")
        response = self.client.post(reverse("update_account_settings"), {"action": "monogram", "monogram": "m", "monogram_color": "#b7f9d4"})
        self.assertEqual(response.status_code, 302)
        self.assertContains(self.client.get(reverse("dashboard")), 'aria-label="Your monogram" style="background:#b7f9d4">M</span>')
        self.assertContains(self.client.get(reverse("account_settings", args=[_account_id(self.user)])), "Reset to default")
        self.assertEqual(self.client.post(reverse("update_account_settings"), {"action": "monogram", "monogram": "", "monogram_color": "#cefaad"}).status_code, 302)
        self.assertContains(self.client.get(reverse("dashboard")), 'aria-label="Your monogram" style="background:#cefaad">M</span>')
        self.assertEqual(self.client.post(reverse("update_account_settings"), {"action": "monogram", "monogram": "12"}).status_code, 400)
        self.assertEqual(self.client.post(reverse("update_account_settings"), {"action": "monogram", "monogram": "B", "monogram_color": "red"}).status_code, 400)
        self.client.post(reverse("update_account_settings"), {"action": "avatar_reset"})
        self.assertContains(self.client.get(reverse("dashboard")), 'aria-label="Your initial">A</span>')
        self.assertNotContains(self.client.get(reverse("account_settings", args=[_account_id(self.user)])), "Reset to default")
        self.assertEqual(self.client.post(reverse("update_account_settings"), {"action": "monogram", "monogram": "", "monogram_color": "#f7ddc9"}).status_code, 302)
        self.assertContains(self.client.get(reverse("dashboard")), 'aria-label="Your monogram" style="background:#f7ddc9">A</span>')

    def test_social_avatar_and_name_are_fallbacks(self):
        SocialAccount.objects.create(
            user=self.user, provider="google", uid="profile-test",
            extra_data={"name": "Ada Lovelace", "picture": "https://example.test/avatar.png"},
        )
        page = self.client.get(reverse("dashboard"))
        self.assertContains(page, "Ada Lovelace")
        self.assertContains(page, 'src="https://example.test/avatar.png"')
        self.client.post(reverse("update_account_settings"), {"action": "monogram", "monogram": "Q"})
        page = self.client.get(reverse("dashboard"))
        self.assertContains(page, 'aria-label="Your monogram" style="background:#e8dcff">Q</span>')
        self.assertNotContains(page, 'src="https://example.test/avatar.png"')


@override_settings(OMNILAB_ACCOUNTS_ENABLED=True)
class AccountFlowTests(TestCase):
    @override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")
    def test_password_reset_from_sign_in_to_new_password(self):
        old_password = "Good-password-2026"
        new_password = "New-good-password-2026"
        user = get_user_model().objects.create_user(
            username="student@example.com", email="student@example.com", password=old_password,
        )
        sign_in = self.client.get(reverse("sign_in"))
        self.assertContains(sign_in, 'href="/password-reset/">Forgot password?</a>')
        reset_page = self.client.get(reverse("password_reset"))
        self.assertContains(reset_page, "Send reset link")
        self.assertNotContains(reset_page, "support@render.com")
        self.assertRedirects(
            self.client.post(reverse("password_reset"), {"email": user.email}),
            reverse("password_reset_done"),
        )
        self.assertEqual(len(mail.outbox), 1)
        reset_url = re.search(r"https?://[^\s]+/password-reset/[^\s]+", mail.outbox[0].body).group()
        response = self.client.get(reset_url)
        self.assertEqual(response.status_code, 302)
        response = self.client.get(response["Location"])
        self.assertContains(response, "Choose a new password")
        self.assertRedirects(
            self.client.post(response.request["PATH_INFO"], {
                "new_password1": new_password, "new_password2": new_password,
            }), reverse("password_reset_complete"),
        )
        user.refresh_from_db()
        self.assertTrue(user.check_password(new_password))
        self.assertFalse(user.check_password(old_password))

    @override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")
    def test_password_reset_does_not_reveal_unknown_email(self):
        self.assertRedirects(
            self.client.post(reverse("password_reset"), {"email": "unknown@example.com"}),
            reverse("password_reset_done"),
        )
        self.assertEqual(len(mail.outbox), 0)

    def test_auth_errors_appear_below_the_relevant_field(self):
        for route, data, field in [
            ("sign_in", {"email": "wrong", "password": "anything"}, "email"),
            ("sign_in", {"email": "student@example.com", "password": "wrong"}, "password"),
            ("sign_up", {"email": "wrong", "password": "Good-password-2026"}, "email"),
            ("sign_up", {"email": "student@example.com", "password": "short"}, "password"),
        ]:
            with self.subTest(route=route, field=field):
                response = self.client.post(reverse(route), data)
                self.assertContains(response, f'id="{field}-error" class="auth-field-error" role="alert"')
                self.assertContains(response, 'aria-invalid="true"')

        response = self.client.post(reverse("password_reset"), {"email": "wrong"})
        self.assertContains(response, 'id="id_email-error" class="auth-field-error" role="alert"')
        self.assertContains(response, 'Enter a valid email address.')

    def test_unknown_email_shows_the_requested_sign_in_error(self):
        response = self.client.post(reverse("sign_in"), {
            "email": "missing-student@example.com", "password": "Good-password-2026",
        })
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, 'id="password-error" class="auth-field-error" role="alert" >Incorrect email or password.</p>')
        self.assertContains(response, 'id="password" name="password" type="password" autocomplete="current-password" required aria-describedby="password-error" aria-invalid="true"')

    def test_oauth_buttons_wait_for_provider_configuration(self):
        response = self.client.get(reverse('sign_in'))
        self.assertContains(response, 'action="/accounts/github/login/"')
        self.assertContains(response, 'action="/accounts/google/login/"')
        self.assertContains(response, 'GitHub sign-in is not configured yet')
        self.assertContains(response, 'Google sign-in is not configured yet')

    @override_settings(SOCIALACCOUNT_PROVIDERS={
        'github': {'SCOPE': ['user:email'], 'APP': {'client_id': 'test-id', 'secret': 'test-secret', 'key': ''}},
        'google': {'SCOPE': ['email', 'profile'], 'OAUTH_PKCE_ENABLED': True,
                   'APP': {'client_id': 'test-id', 'secret': 'test-secret', 'key': ''}},
    })
    def test_configured_oauth_buttons_start_provider_flow(self):
        response = self.client.get(reverse('sign_in'))
        self.assertNotContains(response, 'sign-in is not configured yet')
        for provider, destination in [('github', 'github.com'), ('google', 'accounts.google.com')]:
            response = self.client.post(reverse(f'{provider}_login'))
            self.assertEqual(response.status_code, 302)
            self.assertIn(destination, response['Location'])

    def test_social_signup_requires_verified_new_email(self):
        adapter = OmniLabSocialAccountAdapter()
        user = SimpleNamespace(email='', username='')
        login = SimpleNamespace(is_existing=False, user=user, email_addresses=[
            SimpleNamespace(email='student@example.com', verified=False),
        ])
        with self.assertRaises(ImmediateHttpResponse):
            adapter.pre_social_login(None, login)
        login.email_addresses[0].verified = True
        adapter.pre_social_login(None, login)
        self.assertEqual(user.username, 'student@example.com')
        get_user_model().objects.create_user(username='student@example.com', email='student@example.com')
        with self.assertRaises(ImmediateHttpResponse):
            adapter.pre_social_login(None, login)

    def test_guest_can_use_lab_but_dashboard_requires_login(self):
        self.assertEqual(self.client.get(reverse("chemistry_lab")).status_code, 200)
        response = self.client.get(reverse("dashboard"))
        self.assertRedirects(response, "/sign-in/?next=/dashboard/")
        home = self.client.get(reverse("index")).content.decode()
        self.assertIn("Start for free", home)
        self.assertIn("Learn more", home)
        self.assertIn("Get Started", home)
        self.assertIn(f'class="landing-primary" href="{reverse("sign_in")}"', home)
        guest_lab = self.client.get(reverse("chemistry_lab"))
        self.assertContains(guest_lab, 'id="guide-library-title"')
        self.assertContains(guest_lab, 'class="site-footer"')
        self.assertContains(guest_lab, f'class="guide-library-overview-link" href="{reverse("sign_in")}?next={reverse("guide_library")}"')

    def test_signed_in_lab_hides_guest_intro_and_keeps_controls_clear(self):
        guest_lab = self.client.get(reverse("chemistry_lab"))
        self.assertNotContains(guest_lab, "Run your first experiment")

        user = get_user_model().objects.create_user(
            username="student@example.com", password="Good-password-2026"
        )
        self.client.force_login(user)
        lab = self.client.get(reverse("chemistry_lab"))
        self.assertNotContains(lab, "<h1>Test chemical reactions in a virtual lab</h1>")
        self.assertNotContains(lab, "Run your first experiment")
        self.assertContains(lab, 'id="save-chemicals"')
        self.assertContains(lab, 'data-authenticated="true"')
        self.assertNotContains(lab, 'class="analysis-save-button" id="save-chemicals"')
        self.assertNotContains(lab, '>Dashboard</a>')
        self.assertNotContains(lab, 'class="lab-dashboard-mark"')
        self.assertContains(lab, 'class="analysis-mixture-row"')
        self.assertContains(lab, 'id="sub-panel-apparatus"')
        self.assertContains(lab, 'id="tool-watch-glass"')
        self.assertNotContains(lab, 'id="add-second-vessel"')
        self.assertNotContains(lab, 'id="apparatus-status"')
        self.assertContains(lab, 'Chatting</button>')
        self.assertNotContains(lab, 'id="guide-library-title"')
        self.assertNotContains(lab, 'class="site-footer"')
        self.assertContains(self.client.get(reverse("index")), f'class="landing-primary" href="{reverse("dashboard")}"')
        self.assertContains(self.client.get(reverse("dashboard")), '<title>OmniLab Dashboard</title>')

    def test_signup_login_and_saved_chemical_set(self):
        response = self.client.post(reverse("sign_up"), {
            "email": "student@example.com", "password": "Good-password-2026",
        })
        self.assertRedirects(response, reverse("dashboard"))
        self.assertContains(self.client.get(reverse("dashboard")), "Experiment Notebook")
        response = self.client.post(
            reverse("save_chemicals"),
            data=json.dumps({"chemicals": ["Na", "Cl2"]}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 201)
        experiment = SavedExperiment.objects.get()
        self.assertEqual(experiment.chemicals, ["Na", "Cl2"])
        open_response = self.client.get(reverse("open_saved_chemicals", kwargs={"pk": experiment.pk}))
        self.assertRedirects(open_response, f"{reverse('chemistry_lab')}?saved_chemicals={experiment.pk}")
        self.assertContains(self.client.get(open_response.url), 'lab-notebook-state')
        self.client.post(reverse("sign_out"))
        self.assertEqual(self.client.get(reverse("dashboard")).status_code, 302)
        self.assertRedirects(self.client.post(reverse("sign_in"), {
            "email": "student@example.com", "password": "Good-password-2026",
        }), reverse("dashboard"))

    @override_settings(OMNILAB_PUBLIC_ORIGIN='https://testserver', OMNILAB_NOINDEX=False)
    def test_signup_completion_is_only_on_first_successful_page(self):
        signup = reverse('sign_up')
        self.assertContains(self.client.get(signup), "capture('signup_started');")
        invalid = self.client.post(signup, {
            'email': 'student@example.com', 'password': 'short',
        })
        self.assertNotContains(invalid, "capture('signup_completed');")
        self.assertRedirects(self.client.post(signup, {
            'email': 'student@example.com', 'password': 'Good-password-2026',
        }), reverse('dashboard'), fetch_redirect_response=False)
        self.assertContains(self.client.get(reverse('dashboard')), "capture('signup_completed');", count=1)
        self.assertNotContains(self.client.get(reverse('dashboard')), "capture('signup_completed');")

    def test_home_cta_signs_in_to_dashboard(self):
        lab = reverse("chemistry_lab")
        sign_in = reverse("sign_in")
        home = self.client.get(reverse("index"))
        self.assertContains(home, f'class="landing-primary" href="{sign_in}"')
        self.assertContains(self.client.get(f"{sign_in}?next={lab}"), f'name="next" value="{lab}"')
        user = get_user_model().objects.create_user(
            username="student@example.com", email="student@example.com", password="Good-password-2026"
        )
        self.assertRedirects(self.client.post(sign_in, {
            "email": user.email, "password": "Good-password-2026",
        }), reverse("dashboard"))
        self.assertRedirects(self.client.post(sign_in, {
            "email": user.email, "password": "Good-password-2026", "next": lab,
        }), lab)
        self.assertRedirects(self.client.get(f"{sign_in}?next=https://example.com"), reverse("dashboard"))

    def test_saved_sets_are_private_and_delete_requires_post(self):
        first = get_user_model().objects.create_user(username="first@example.com", password="Good-password-2026")
        second = get_user_model().objects.create_user(username="second@example.com", password="Good-password-2026")
        experiment = SavedExperiment.objects.create(owner=first, title="Na", chemicals=["Na"])
        self.client.force_login(second)
        self.assertEqual(self.client.get(reverse("open_saved_chemicals", kwargs={"pk": experiment.pk})).status_code, 404)
        self.assertEqual(self.client.post(reverse("delete_saved_chemicals", kwargs={"pk": experiment.pk})).status_code, 404)
        self.assertEqual(self.client.get(reverse("delete_saved_chemicals", kwargs={"pk": experiment.pk})).status_code, 405)
        self.assertEqual(SavedExperiment.objects.count(), 1)

    def test_invalid_selection_and_duplicate_email_are_rejected(self):
        user = get_user_model().objects.create_user(username="student@example.com", password="Good-password-2026")
        self.client.force_login(user)
        for chemicals in ([], ["Unknown"], ["Na", "Na"]):
            response = self.client.post(reverse("save_chemicals"), data=json.dumps({"chemicals": chemicals}), content_type="application/json")
            self.assertEqual(response.status_code, 400)
        self.client.post(reverse("sign_out"))
        response = self.client.post(reverse("sign_up"), {"email": "Student@example.com", "password": "Good-password-2026"})
        self.assertContains(response, "already in use")

    @override_settings(OMNILAB_ACCOUNTS_ENABLED=False)
    def test_signup_is_disabled_without_durable_database(self):
        response = self.client.get(reverse("sign_up"))
        self.assertEqual(response.status_code, 503)
        self.assertContains(response, "temporarily unavailable", status_code=503)
