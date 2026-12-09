import json
from decimal import Decimal

from django.test import Client, TestCase
from django.urls import reverse

from .measured_experiment import UnsupportedExperiment, calculate_neutralization


class MeasuredExperimentTests(TestCase):
    def test_ordered_additions_change_theoretical_amount(self):
        steps = [
            {"chemical": "HCl", "molarity": "0.10", "volume_ml": "25"},
            {"chemical": "NaOH", "molarity": "0.10", "volume_ml": "10"},
            {"chemical": "NaOH", "molarity": "0.10", "volume_ml": "15"},
        ]
        results = calculate_neutralization(steps)["steps"]
        self.assertEqual(Decimal(results[0]["theoretical_nacl_g"]), Decimal("0"))
        self.assertEqual(results[1]["limiting_reagent"], "NaOH")
        self.assertEqual(Decimal(results[1]["theoretical_nacl_g"]), Decimal("0.05844"))
        self.assertEqual(results[2]["limiting_reagent"], "equal amounts")
        self.assertEqual(Decimal(results[2]["theoretical_nacl_g"]), Decimal("0.1461"))
        self.assertEqual(results[2]["total_volume_ml"], "50")

    def test_capacity_and_unsupported_inputs_fail(self):
        with self.assertRaises(UnsupportedExperiment):
            calculate_neutralization([{"chemical": "HCl", "molarity": 2, "volume_ml": 25}])
        with self.assertRaises(UnsupportedExperiment):
            calculate_neutralization([{"chemical": "HCl", "molarity": .1, "volume_ml": 100}] * 3)
        with self.assertRaises(UnsupportedExperiment):
            calculate_neutralization([{"chemical": "H2SO4", "molarity": .1, "volume_ml": 25}])

    def test_api_and_page(self):
        client = Client(enforce_csrf_checks=True)
        page = client.get(reverse("measured_neutralization"))
        self.assertEqual(page.status_code, 200)
        self.assertContains(page, "Change the amounts")
        csrf = page.cookies["csrftoken"].value
        response = client.post(
            reverse("measured_neutralization_result"),
            data=json.dumps({"additions": [{"chemical": "HCl", "molarity": ".1", "volume_ml": "25"}]}),
            content_type="application/json", HTTP_X_CSRFTOKEN=csrf,
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["result"]["acid_mmol"], "2.5")
        self.assertEqual(client.post(reverse("measured_neutralization_result"),
                                     data='{"additions":{}}', content_type="application/json",
                                     HTTP_X_CSRFTOKEN=csrf).status_code, 400)
