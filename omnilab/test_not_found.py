"""The public 404 response uses the site's own navigation and visual design."""

from django.test import SimpleTestCase, override_settings


@override_settings(ALLOWED_HOSTS=["testserver"], SECURE_SSL_REDIRECT=False, DEBUG=False)
class NotFoundPageTests(SimpleTestCase):
    def test_unknown_page_uses_branded_404(self):
        response = self.client.get("/this-page-does-not-exist/")

        self.assertEqual(response.status_code, 404)
        self.assertContains(response, "<title>Not Found | OmniLab</title>", status_code=404)
        self.assertContains(response, "Page not found.", status_code=404)
        self.assertContains(response, 'href="/"', status_code=404)
        self.assertContains(response, 'class="landing-header"', status_code=404)
        self.assertContains(response, 'class="site-footer"', status_code=404)
