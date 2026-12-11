import json
from pathlib import Path

from django.conf import settings
from django.test import SimpleTestCase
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
