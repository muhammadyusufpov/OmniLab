from django.test import SimpleTestCase
from django.urls import reverse

from .kinetics import UnsupportedKinetics, calculate_peroxide_kinetics


class PeroxideKineticsTests(SimpleTestCase):
    def test_reference_rates_and_shared_sample(self):
        cold = calculate_peroxide_kinetics(40, 300)
        hot = calculate_peroxide_kinetics(50, 300)
        self.assertAlmostEqual(cold["rate_constant_per_min"], 0.00193, places=8)
        self.assertAlmostEqual(hot["rate_constant_per_min"], 0.00432, places=8)
        self.assertLess(hot["current"]["h2o2_mol_l"], cold["current"]["h2o2_mol_l"])
        self.assertGreater(hot["current"]["rate_mol_l_min"], cold["current"]["rate_mol_l_min"])
        self.assertEqual(hot["current"]["h2o2_mol_l"], hot["points"][5]["h2o2_mol_l"])

    def test_outside_model_is_rejected(self):
        for temperature, elapsed in [(39.9, 0), (50.1, 0), (40, -1), (40, 1201), (float("nan"), 0)]:
            with self.subTest(temperature=temperature, elapsed=elapsed):
                with self.assertRaises(UnsupportedKinetics):
                    calculate_peroxide_kinetics(temperature, elapsed)

    def test_page_and_api(self):
        page = self.client.get(reverse("peroxide_kinetics"))
        self.assertEqual(page.status_code, 200)
        self.assertContains(page, "Wilkes University")
        response = self.client.post(reverse("peroxide_kinetics_result"),
                                    data='{"temperature_c":45,"elapsed_min":300}',
                                    content_type="application/json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["temperature_c"], 45)
        rejected = self.client.post(reverse("peroxide_kinetics_result"),
                                    data='{"temperature_c":20,"elapsed_min":300}',
                                    content_type="application/json")
        self.assertEqual(rejected.status_code, 400)
