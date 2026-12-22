"""Brand links on public pages return to the marketing home."""

import re

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from django.urls import reverse


@override_settings(ALLOWED_HOSTS=["omnilab.ink", "dashboard.omnilab.ink", "testserver"], SECURE_SSL_REDIRECT=False)
class BrandHomeLinkTests(TestCase):
    pages = ("index", "faq", "contact", "pricing", "terms", "privacy", "chemistry_product")

    def test_brand_links_reach_home_for_guests_and_members(self):
        user = get_user_model().objects.create_user(
            username="logo-link-test@example.com",
            email="logo-link-test@example.com",
            password="Logo-link-test-2026",
        )
        for signed_in in (False, True):
            if signed_in:
                self.client.force_login(user)
            for page in self.pages:
                with self.subTest(page=page, signed_in=signed_in):
                    response = self.client.get(reverse(page), HTTP_HOST="omnilab.ink")
                    self.assertEqual(response.status_code, 200)
                    html = response.content.decode()
                    header_style = "pricing-brand" if page in ("faq", "contact", "pricing") else "landing-brand"
                    for style in (header_style, "site-footer-brand"):
                        links = re.findall(rf'<a class="{style}"[^>]+>', html)
                        self.assertEqual(len(links), 1)
                        self.assertIn('href="/"', links[0])
                        self.assertIn('aria-label="OmniLab home"', links[0])
