from django.test import TestCase
from django.urls import reverse
from .molecules import MOLECULAR_ATOM_MODELS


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


class LabMolecularAtomTests(TestCase):
    def test_lab_includes_sourced_atom_compositions(self):
        response = self.client.get(reverse("chemistry_lab"))
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, 'id="molecular-atoms"')
        for identifier in ("H2O", "CO2", "NH3"):
            model = MOLECULAR_ATOM_MODELS[identifier]
            self.assertContains(response, model["source_url"])
            self.assertContains(response, model["description"])
            self.assertGreater(len(model["atoms"]), 1)
            self.assertTrue(all(atom["count"] > 0 for atom in model["atoms"]))

    def test_no_unverified_catalog_compositions_are_exposed(self):
        self.assertEqual(set(MOLECULAR_ATOM_MODELS), {"H2O", "CO2", "NH3"})
