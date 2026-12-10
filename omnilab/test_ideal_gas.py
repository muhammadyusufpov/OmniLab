import json

from django.test import SimpleTestCase
from django.urls import reverse

from .ideal_gas import UnsupportedGasState, calculate_ideal_gas


class IdealGasTests(SimpleTestCase):
    def test_pressure_increases_when_volume_falls(self):
        at_one_liter = calculate_ideal_gas(1, 25)
        at_half_liter = calculate_ideal_gas(0.5, 25)
        self.assertAlmostEqual(at_one_liter["current"]["pressure_atm"],
                               0.04 * 0.08206 * 298.15, places=5)
        self.assertAlmostEqual(at_half_liter["current"]["pressure_atm"],
                               2 * at_one_liter["current"]["pressure_atm"], places=4)
        self.assertEqual(at_half_liter["current"]["pressure_atm"],
                         at_half_liter["points"][0]["pressure_atm"])
        self.assertEqual(at_one_liter["current"]["pressure_atm"],
                         at_one_liter["points"][5]["pressure_atm"])

    def test_temperature_changes_pressure_at_fixed_volume(self):
        cold = calculate_ideal_gas(1, 0)
        warm = calculate_ideal_gas(1, 50)
        self.assertGreater(warm["current"]["pressure_atm"], cold["current"]["pressure_atm"])
        self.assertAlmostEqual(warm["current"]["pressure_atm"] / cold["current"]["pressure_atm"],
                               323.15 / 273.15, places=4)

    def test_unsupported_conditions_are_rejected(self):
        for volume, temperature in [(0.49, 25), (2.01, 25), (1, -1), (1, 51),
                                    (float("nan"), 25), (True, 25), ({}, 25), (1, None)]:
            with self.subTest(volume=volume, temperature=temperature):
                with self.assertRaises(UnsupportedGasState):
                    calculate_ideal_gas(volume, temperature)

    def test_page_and_api_share_model_boundary(self):
        page = self.client.get(reverse("ideal_gas_lesson"))
        self.assertEqual(page.status_code, 200)
        self.assertContains(page, "OpenStax Chemistry 2e")
        self.assertContains(page, "not a verified simulation")
        endpoint = reverse("ideal_gas_result")
        valid = self.client.post(endpoint, data=json.dumps({"volume_l": 1, "temperature_c": 25}),
                                 content_type="application/json")
        self.assertEqual(valid.status_code, 200)
        self.assertEqual(valid.json()["current"]["pressure_atm"],
                         calculate_ideal_gas(1, 25)["current"]["pressure_atm"])
        for payload in ({"volume_l": 3, "temperature_c": 25}, [], {"volume_l": 1}):
            with self.subTest(payload=payload):
                response = self.client.post(endpoint, data=json.dumps(payload), content_type="application/json")
                self.assertEqual(response.status_code, 400)
                self.assertNotIn("current", response.json())
