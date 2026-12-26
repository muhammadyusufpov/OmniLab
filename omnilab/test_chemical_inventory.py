import json
from pathlib import Path

from django.conf import settings
from django.contrib.auth import get_user_model
from django.test import RequestFactory, TestCase
from django.urls import reverse
from django.utils.text import slugify

from .views import CHEMICAL_CATEGORIES
from .accounts import _next_destination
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
                self.assertTrue(item["physical_state"])
                self.assertTrue(item["concentration_boundary"])
                self.assertTrue(item["safety_note"])
                if any(item["id"] in pair for pair in pairs):
                    self.assertTrue(item["formula"])
                    self.assertTrue(item["source_url"])
                    self.assertTrue(item["safety_source_url"])
                else:
                    self.assertIn("No reaction pair is supported", item["concentration_boundary"])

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

    def test_new_substances_share_the_lab_selector_and_keep_photos(self):
        new_ids = {"C12H22O11", "C6H12O6", "C6H8O7", "C6H10O5", "MIX-FOOD-COLOR", "BTB", "CALCITE", "GLY"}
        self.assertTrue(new_ids.issubset({item["id"] for item in self.lab_chemicals}))
        lab_response = self.client.get(reverse("chemistry_lab"))
        self.assertNotContains(lab_response, 'id="locked-chemical-grid"')
        for chemical in self.lab_chemicals:
            photo = chemical.get("photo")
            if photo:
                with self.subTest(chemical=chemical["id"]):
                    self.assertTrue((Path(settings.BASE_DIR) / "static" / photo).is_file())

    def test_sign_in_keeps_a_link_to_one_chemical_card(self):
        target = reverse("chemical_inventory") + "#chemical-c12h22o11"
        request = RequestFactory().get(reverse("sign_in"), {"next": target})
        self.assertEqual(_next_destination(request), target)
        other = RequestFactory().get(reverse("sign_in"), {"next": "/admin/#chemical-c12h22o11"})
        self.assertEqual(_next_destination(other), "")


class LabAudienceTests(TestCase):
    def test_guest_sees_guides_footer_and_all_inventory_cards(self):
        response = self.client.get(reverse("chemistry_lab"))
        self.assertContains(response, 'id="guide-library"')
        self.assertContains(response, 'class="site-footer"')
        self.assertNotContains(response, 'class="lab-guides-link-wrap"')
        self.assertContains(response, f"{reverse('sign_in')}?next={reverse('guide_library')}")
        self.assertNotContains(response, 'id="guided-lessons"')
        self.assertContains(response, f'href="{reverse("chemical_inventory")}">View chemical cards</a>')
        inventory = self.client.get(reverse("chemical_inventory"))
        self.assertEqual(inventory.status_code, 200)
        self.assertEqual(inventory.context["chemical_count"], 46)
        for chemical in inventory.context["chemicals"]:
            with self.subTest(chemical=chemical["id"]):
                self.assertContains(inventory, f'id="chemical-{slugify(chemical["id"])}"')

    def test_guest_cannot_save_or_open_account_chemicals(self):
        self.assertRedirects(
            self.client.post(reverse("save_chemicals"), data="{}", content_type="application/json"),
            f'{reverse("sign_in")}?next={reverse("save_chemicals")}',
            fetch_redirect_response=False,
        )
        self.assertRedirects(
            self.client.get(reverse("open_saved_chemicals", args=[1])),
            f'{reverse("sign_in")}?next={reverse("open_saved_chemicals", args=[1])}',
            fetch_redirect_response=False,
        )

    def test_signed_in_user_sees_short_guides_link(self):
        user = get_user_model().objects.create_user(username="lab-audience", password="test-password-123")
        self.client.force_login(user)
        response = self.client.get(reverse("chemistry_lab"))
        self.assertNotContains(response, 'id="guide-library"')
        self.assertNotContains(response, 'class="site-footer"')
        self.assertContains(response, 'class="lab-guides-link-wrap"')
        self.assertContains(response, reverse("guide_library"))
