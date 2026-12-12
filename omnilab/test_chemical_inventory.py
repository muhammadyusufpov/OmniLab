import json
from pathlib import Path

from django.conf import settings
from django.contrib.auth import get_user_model
from django.test import SimpleTestCase, TestCase
from django.urls import reverse

from .views import CHEMICAL_CATEGORIES


class ChemicalInventoryTests(SimpleTestCase):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        data_dir = Path(settings.BASE_DIR) / "static" / "js"
        cls.inventory = json.loads((data_dir / "chemical-inventory.json").read_text())
        cls.lab_chemicals = json.loads((data_dir / "chemicaldata.json").read_text())

    def test_reference_covers_lab_inventory_and_all_classes(self):
        inventory_ids = [item["id"] for item in self.inventory]
        self.assertEqual(len(inventory_ids), len(set(inventory_ids)))
        self.assertTrue({item["id"] for item in self.lab_chemicals}.issubset(inventory_ids))
        for category in CHEMICAL_CATEGORIES:
            with self.subTest(category=category):
                self.assertTrue(any(category in item["categories"] for item in self.inventory))

    def test_beginner_images_and_hazard_boundaries(self):
        beginner = [item for item in self.inventory if item["beginner"]]
        self.assertEqual(len(beginner), 8)
        for item in self.inventory:
            with self.subTest(name=item["name"]):
                self.assertTrue(item["safety_note"])
                self.assertTrue(item["verification_status"])
                if item["beginner"]:
                    image = Path(settings.BASE_DIR) / "static" / item["sample_image"]
                    self.assertTrue(image.is_file())
                if item["source_url"]:
                    self.assertTrue(item["source_url"].startswith("https://pubchem.ncbi.nlm.nih.gov/compound/"))
                if item["hazard_tier"] == "high":
                    self.assertTrue(item["safety_source_url"])

    def test_public_reference_is_linked_from_lab(self):
        response = self.client.get(reverse("chemical_inventory"))
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "Virtual learning only")
        self.assertContains(response, "Bromothymol blue")
        self.assertContains(response, "GHS hazard class")
        self.assertEqual(response.context["chemical_count"], len(self.inventory))
        lab_response = self.client.get(reverse("chemistry_lab"))
        self.assertContains(lab_response, reverse("chemical_inventory"))

    def test_periodic_reference_and_photo_paths(self):
        data_dir = Path(settings.BASE_DIR) / "static" / "js"
        elements = json.loads((data_dir / "periodic-elements.json").read_text())
        self.assertEqual(len(elements), 118)
        self.assertEqual([item["number"] for item in elements], list(range(1, 119)))
        self.assertEqual(len({item["symbol"] for item in elements}), 118)
        for chemical in self.lab_chemicals:
            photo = chemical.get("photo")
            if photo:
                with self.subTest(chemical=chemical["id"]):
                    self.assertTrue((Path(settings.BASE_DIR) / "static" / photo).is_file())


class LabAudienceTests(TestCase):
    def test_guest_keeps_guide_promo_and_footer(self):
        response = self.client.get(reverse("chemistry_lab"))
        self.assertContains(response, 'id="guide-library"')
        self.assertContains(response, 'class="site-footer"')
        self.assertNotContains(response, 'class="lab-guides-link-wrap"')

    def test_signed_in_user_sees_short_guides_link(self):
        user = get_user_model().objects.create_user(username="lab-audience", password="test-password-123")
        self.client.force_login(user)
        response = self.client.get(reverse("chemistry_lab"))
        self.assertNotContains(response, 'id="guide-library"')
        self.assertNotContains(response, 'class="site-footer"')
        self.assertContains(response, 'class="lab-guides-link-wrap"')
        self.assertContains(response, reverse("guide_library"))
