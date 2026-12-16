"""Production dashboard host routing and local development behavior."""

import os
import subprocess
import sys

from django.conf import settings
from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings


PRODUCTION_ROUTES = override_settings(
    ALLOWED_HOSTS=["omnilab.ink", "dashboard.omnilab.ink", "testserver"],
    IS_PRODUCTION_ENVIRONMENT=True,
    SECURE_SSL_REDIRECT=False,
    LOGIN_REDIRECT_URL="https://dashboard.omnilab.ink/",
    SESSION_COOKIE_DOMAIN=".omnilab.ink",
    CSRF_COOKIE_DOMAIN=".omnilab.ink",
)


@PRODUCTION_ROUTES
class DashboardSubdomainTests(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(
            username="dashboard@example.com",
            email="dashboard@example.com",
            password="Good-password-2026",
        )

    def test_apex_dashboard_permanently_redirects_and_keeps_query(self):
        response = self.client.get("/dashboard/?section=notebook", HTTP_HOST="omnilab.ink")
        self.assertEqual(response.status_code, 301)
        self.assertEqual(response["Location"], "https://dashboard.omnilab.ink/?section=notebook")

        old_subdomain_path = self.client.get("/dashboard/?section=notebook", HTTP_HOST="dashboard.omnilab.ink")
        self.assertEqual(old_subdomain_path.status_code, 301)
        self.assertEqual(old_subdomain_path["Location"], "https://dashboard.omnilab.ink/?section=notebook")

    def test_dashboard_root_uses_dashboard_view_and_shared_session(self):
        self.client.force_login(self.user)
        page = self.client.get("/", HTTP_HOST="dashboard.omnilab.ink")
        self.assertEqual(page.status_code, 200)
        self.assertContains(page, "Welcome to OmniLab")
        self.assertContains(page, 'href="https://dashboard.omnilab.ink/"')
        self.assertEqual(self.client.get("/", HTTP_HOST="omnilab.ink").status_code, 200)

    def test_dashboard_auth_and_account_endpoints_remain_available(self):
        sign_in = self.client.get("/sign-in/", HTTP_HOST="dashboard.omnilab.ink")
        self.assertEqual(sign_in.status_code, 200)
        self.assertEqual(sign_in.cookies[settings.CSRF_COOKIE_NAME]["domain"], ".omnilab.ink")
        self.assertEqual(self.client.get("/accounts/login/", HTTP_HOST="dashboard.omnilab.ink").status_code, 200)
        self.client.force_login(self.user)
        self.assertEqual(self.client.get("/api/notebooks/", HTTP_HOST="dashboard.omnilab.ink").status_code, 405)

    def test_unauthenticated_dashboard_uses_local_auth_path(self):
        page = self.client.get("/", HTTP_HOST="dashboard.omnilab.ink")
        self.assertEqual(page.status_code, 302)
        self.assertEqual(page["Location"], "/sign-in/?next=/")

    def test_sign_in_on_apex_redirects_to_dashboard_with_shared_cookie(self):
        response = self.client.post(
            "/sign-in/",
            {"email": "dashboard@example.com", "password": "Good-password-2026"},
            HTTP_HOST="omnilab.ink",
        )
        self.assertEqual(response.status_code, 302)
        self.assertEqual(response["Location"], "https://dashboard.omnilab.ink/")
        self.assertEqual(response.cookies[settings.SESSION_COOKIE_NAME]["domain"], ".omnilab.ink")
        self.assertContains(self.client.get("/", HTTP_HOST="dashboard.omnilab.ink"), "Welcome to OmniLab")


class DashboardLocalDevelopmentTests(TestCase):
    def test_local_root_stays_marketing_and_dashboard_path_stays_available(self):
        with override_settings(ALLOWED_HOSTS=["localhost", "127.0.0.1", "testserver"]):
            self.assertEqual(self.client.get("/", HTTP_HOST="localhost").status_code, 200)
            self.assertEqual(self.client.get("/dashboard/", HTTP_HOST="127.0.0.1").status_code, 302)


class DashboardProductionSettingsTests(TestCase):
    def test_production_cookie_domains_and_secure_flags(self):
        environment = os.environ.copy()
        environment.update({"RENDER": "true", "OMNILAB_DJANGO_SECRET_KEY": "test-only-secret-key"})
        result = subprocess.run(
            [sys.executable, "-c", "from config import settings; print(settings.SESSION_COOKIE_DOMAIN, settings.CSRF_COOKIE_DOMAIN, settings.SESSION_COOKIE_SECURE, settings.CSRF_COOKIE_SECURE, settings.LOGIN_REDIRECT_URL)"],
            cwd=settings.BASE_DIR,
            env=environment,
            capture_output=True,
            text=True,
            check=True,
        )
        self.assertEqual(
            result.stdout.strip(),
            ".omnilab.ink .omnilab.ink True True https://dashboard.omnilab.ink/",
        )
