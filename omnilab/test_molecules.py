from django.test import TestCase
from django.urls import reverse


class WaterMoleculePageTests(TestCase):
    def test_water_structure_is_readable_and_sourced(self):
        response = self.client.get(reverse("water_molecule"))
        self.assertEqual(response.status_code, 200)
        for text in ("104.5°", "Oxygen to hydrogen 1", "Oxygen to hydrogen 2", "single covalent bond",
                     "Atom sizes and distances are illustrative", "Chemistry 2e, section 7.6"):
            self.assertContains(response, text)
        self.assertContains(response, 'aria-labelledby="diagram-title diagram-desc"')

    def test_chemistry_product_links_to_water(self):
        response = self.client.get(reverse("chemistry_product"))
        self.assertContains(response, reverse("water_molecule"))
