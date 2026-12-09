import json
from decimal import Decimal

from django.test import Client, TestCase
from django.urls import reverse

from .separation_experiment import UnsupportedSeparation, calculate_filtration


class SeparationExperimentTests(TestCase):
    def test_filter_flow_conserves_each_material(self):
        setup = {"type": "prepare", "water_ml": "50.5", "sand_g": "5.2"}
        prepared = calculate_filtration([setup])
        ready = calculate_filtration([setup, {"type": "place_filter"}])
        filtered = calculate_filtration([setup, {"type": "place_filter"}, {"type": "pour"}])
        self.assertEqual(prepared["stage"], "prepared")
        self.assertEqual(ready["stage"], "ready_to_pour")
        self.assertEqual(filtered["stage"], "filtered")
        self.assertEqual(Decimal(filtered["source"]["water_ml"]) + Decimal(filtered["filtrate_water_ml"]), Decimal("50.5"))
        self.assertEqual(Decimal(filtered["source"]["sand_g"]) + Decimal(filtered["retained_sand_g"]), Decimal("5.2"))
        self.assertEqual(filtered, calculate_filtration([setup, {"type": "place_filter"}, {"type": "pour"}]))

    def test_unsupported_actions_and_invalid_inputs_leave_no_result(self):
        setup = {"type": "prepare", "water_ml": "50", "sand_g": "5"}
        for actions in ([{"type": "pour"}], [setup, {"type": "pour"}], [setup, {"type": "prepare", "water_ml": 5, "sand_g": 2}]):
            with self.assertRaises(UnsupportedSeparation):
                calculate_filtration(actions)
        for kind in ("distill", "evaporate", "condense", "separate_layers"):
            with self.assertRaisesRegex(UnsupportedSeparation, "does not model"):
                calculate_filtration([setup, {"type": kind}])
        for water in (0, -1, 101, "NaN", True):
            with self.assertRaises(UnsupportedSeparation):
                calculate_filtration([{**setup, "water_ml": water}])

    def test_page_and_csrf_protected_api(self):
        client = Client(enforce_csrf_checks=True)
        page = client.get(reverse("filtration_experiment"))
        self.assertEqual(page.status_code, 200)
        self.assertContains(page, "Separate sand")
        self.assertEqual(client.post(reverse("filtration_experiment_result"), data='{}', content_type="application/json").status_code, 403)
        token = page.cookies["csrftoken"].value
        response = client.post(reverse("filtration_experiment_result"),
                               data=json.dumps({"actions": [{"type": "prepare", "water_ml": "50", "sand_g": "5"}, {"type": "place_filter"}, {"type": "pour"}]}),
                               content_type="application/json", HTTP_X_CSRFTOKEN=token)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["filtrate_water_ml"], "50")
        self.assertEqual(response.json()["retained_sand_g"], "5")
