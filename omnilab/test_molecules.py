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

    def test_sourced_geometry_matches_supported_bond_diagrams(self):
        expected = {
            "H2O": ("Bent", "104.5°", 2),
            "CO2": ("Linear", "180°", 2),
            "NH3": ("Trigonal pyramidal", "106.8°", 3),
        }
        for identifier, (name, angle, bond_count) in expected.items():
            model = MOLECULAR_ATOM_MODELS[identifier]
            geometry = model["geometry"]
            self.assertEqual((geometry["name"], geometry["angle"]), (name, angle))
            self.assertEqual(len(model["structure"]["bonds"]), bond_count)
            self.assertEqual(geometry["source_url"],
                             "https://openstax.org/books/chemistry-2e/pages/7-6-molecular-structure-and-polarity")
        ammonia_bonds = MOLECULAR_ATOM_MODELS["NH3"]["structure"]["bonds"]
        self.assertEqual({bond.get("perspective") for bond in ammonia_bonds},
                         {None, "wedge", "dash"})

    def test_bond_diagrams_match_atoms_and_expected_orders(self):
        expected = {
            "H2O": [("O", "H1", "single"), ("O", "H2", "single")],
            "CO2": [("O1", "C", "double"), ("C", "O2", "double")],
            "NH3": [("N", "H1", "single"), ("N", "H2", "single"),
                    ("N", "H3", "single")],
        }
        for identifier, expected_bonds in expected.items():
            model = MOLECULAR_ATOM_MODELS[identifier]
            structure = model["structure"]
            ids = {atom["id"] for atom in structure["atoms"]}
            counts = {atom["symbol"]: 0 for atom in model["atoms"]}
            for atom in structure["atoms"]:
                counts[atom["symbol"]] += 1
            self.assertEqual(counts, {atom["symbol"]: atom["count"] for atom in model["atoms"]})
            self.assertEqual(
                [(bond["from"], bond["to"], bond["order"]) for bond in structure["bonds"]],
                expected_bonds,
            )
            for bond in structure["bonds"]:
                self.assertIn(bond["from"], ids)
                self.assertIn(bond["to"], ids)
            self.assertTrue(model["bond_source_url"].startswith("https://openstax.org/"))
