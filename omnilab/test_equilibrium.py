import json
import math

from django.test import SimpleTestCase
from django.urls import reverse

from .equilibrium import UnsupportedEquilibriumState, calculate_equilibrium


class EquilibriumModelTests(SimpleTestCase):
    def test_textbook_example_and_shared_curve(self):
        result = calculate_equilibrium(0.10)
        no2 = result["current"]["no2_m"]
        n2o4 = result["current"]["n2o4_m"]
        self.assertAlmostEqual(no2 + 2 * n2o4, 0.10, places=5)
        self.assertAlmostEqual(n2o4 / no2**2, 160, delta=0.02)
        self.assertAlmostEqual(no2, 0.016, delta=0.001)
        self.assertEqual(result["points"][8]["no2_m"], no2)

    def test_more_initial_no2_changes_both_equilibrium_readings(self):
        low = calculate_equilibrium(0.02)["current"]
        high = calculate_equilibrium(0.20)["current"]
        self.assertGreater(high["no2_m"], low["no2_m"])
        self.assertGreater(high["n2o4_m"], low["n2o4_m"])

    def test_unsupported_inputs_fail_clearly(self):
        for value in (None, True, {}, "x", "nan", math.inf, 0.019, 0.201):
            with self.subTest(value=value), self.assertRaises(UnsupportedEquilibriumState):
                calculate_equilibrium(value)


class EquilibriumEndpointTests(SimpleTestCase):
    def test_endpoint_returns_result_and_rejects_out_of_range(self):
        url = reverse("equilibrium_result")
        response = self.client.post(url, data=json.dumps({"initial_no2_m": 0.10}), content_type="application/json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["current"]["no2_m"], response.json()["points"][8]["no2_m"])
        rejected = self.client.post(url, data=json.dumps({"initial_no2_m": 1}), content_type="application/json")
        self.assertEqual(rejected.status_code, 400)
        self.assertIn("0.02–0.20", rejected.json()["error"])

    def test_lab_contains_source_boundary_and_controls(self):
        response = self.client.get(reverse("chemistry_lab"))
        self.assertEqual(response.status_code, 200)
        for text in (b'equilibrium-form', b'OpenStax Chemistry 2e', b'not a verified simulation'):
            self.assertIn(text, response.content)
