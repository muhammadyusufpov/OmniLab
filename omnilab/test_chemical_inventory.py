import json
from pathlib import Path

from django.conf import settings
from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse

from .views import CHEMICAL_CATEGORIES
from .reactions import supported_reaction_pairs


class ChemicalInventoryTests(TestCase):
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

    def test_lab_cards_record_concentration_scope_and_actual_pairs(self):
        lab_cards = [item for item in self.inventory if item["lab_supported"]]
        self.assertEqual(len(lab_cards), len(self.lab_chemicals))
        self.assertEqual({item["id"] for item in lab_cards}, {item["id"] for item in self.lab_chemicals})
        pairs = supported_reaction_pairs()
        for item in lab_cards:
            with self.subTest(chemical=item["id"]):
                self.assertTrue(item["formula"])
                self.assertTrue(item["physical_state"])
                self.assertTrue(item["concentration_boundary"])
                self.assertTrue(item["safety_note"])
                self.assertTrue(item["source_url"])
                self.assertTrue(item["safety_source_url"])
                self.assertTrue(any(item["id"] in pair for pair in pairs))

    def test_reference_is_linked_from_lab_for_signed_in_users(self):
        user = get_user_model().objects.create_user(username="chemical-reader", password="test-password-123")
        self.client.force_login(user)
        response = self.client.get(reverse("chemical_inventory"))
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "Virtual learning only")
        self.assertContains(response, "Bromothymol blue")
        self.assertContains(response, "GHS hazard class")
        self.assertContains(response, "Concentration scope")
        self.assertContains(response, "Virtual reaction pairs")
        self.assertContains(response, "The measured neutralization lesson accepts 0.01 to 1.00 mol/L")
        self.assertEqual(response.context["chemical_count"], len(self.inventory))
        lab_response = self.client.get(reverse("chemistry_lab"))
        self.assertContains(lab_response, reverse("chemical_inventory"))

    def test_locked_reference_contains_only_new_substances_with_photos(self):
        data_dir = Path(settings.BASE_DIR) / "static" / "js"
        locked = json.loads((data_dir / "locked-chemicals.json").read_text())
        self.assertEqual(len(locked), 8)
        self.assertEqual(len({item["id"] for item in locked}), len(locked))
        self.assertFalse({item["id"] for item in locked} & {item["id"] for item in self.lab_chemicals})
        for chemical in locked:
            self.assertTrue((Path(settings.BASE_DIR) / "static" / chemical["photo"]).is_file())
        for chemical in self.lab_chemicals:
            photo = chemical.get("photo")
            if photo:
                with self.subTest(chemical=chemical["id"]):
                    self.assertTrue((Path(settings.BASE_DIR) / "static" / photo).is_file())


class LabAudienceTests(TestCase):
    def test_guest_sees_guides_and_footer_and_inventory_redirects(self):
        response = self.client.get(reverse("chemistry_lab"))
        self.assertContains(response, 'id="guide-library"')
        self.assertContains(response, 'class="site-footer"')
        self.assertContains(response, 'class="lab-guides-link-wrap"')
        self.assertContains(response, f'href="{reverse("guide_library")}"')
        self.assertNotContains(response, 'id="guided-lessons"')
        self.assertContains(response, f"{reverse('sign_in')}?next={reverse('chemical_inventory')}")
        inventory = self.client.get(reverse("chemical_inventory"))
        self.assertEqual(inventory.status_code, 302)
        self.assertEqual(inventory.url, f"{reverse('sign_in')}?next={reverse('chemical_inventory')}")

    def test_signed_in_user_sees_short_guides_link(self):
        user = get_user_model().objects.create_user(username="lab-audience", password="test-password-123")
        self.client.force_login(user)
        response = self.client.get(reverse("chemistry_lab"))
        self.assertNotContains(response, 'id="guide-library"')
        self.assertNotContains(response, 'class="site-footer"')
        self.assertContains(response, 'class="lab-guides-link-wrap"')
        self.assertContains(response, reverse("guide_library"))
