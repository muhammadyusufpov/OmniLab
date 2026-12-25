import json
from decimal import Decimal

from django.test import Client, TestCase
from django.urls import reverse

from .measured_experiment import UnsupportedExperiment, calculate_neutralization, calculate_measured_transfers, calculate_flask_preparation


class MeasuredExperimentTests(TestCase):
    def test_reagent_bottle_cap_preserves_contents_and_guards_pour(self):
        prepare = {"type": "prepare", "vessel": "reagent_bottle", "chemical": "HCl", "molarity": "0.10", "volume_ml": "25"}
        pour = {"type": "transfer", "source_id": "s1", "destination_id": "b1", "volume_ml": "10"}
        with self.assertRaisesRegex(UnsupportedExperiment, "Open the Reagent Bottle cap"):
            calculate_measured_transfers([prepare])
        opened = [{"type": "set_bottle_cap", "open": True}, prepare]
        capped = opened + [{"type": "set_bottle_cap", "open": False}]
        closed_state = calculate_measured_transfers(capped)
        self.assertEqual(closed_state["sources"][0]["remaining_ml"], "25")
        self.assertEqual(closed_state["beakers"]["b1"]["volume_ml"], "0")
        self.assertFalse(closed_state["bottle_cap_open"])
        with self.assertRaisesRegex(UnsupportedExperiment, "Open the Reagent Bottle cap"):
            calculate_measured_transfers(capped + [pour])
        result = calculate_measured_transfers(capped + [{"type": "set_bottle_cap", "open": True}, pour])
        self.assertEqual(result["sources"][0]["remaining_ml"], "15")
        self.assertEqual(result["beakers"]["b1"]["volume_ml"], "10")
        self.assertEqual(result["beakers"]["b1"]["acid_mmol"], "1.00")
        self.assertEqual(result, calculate_measured_transfers(capped + [{"type": "set_bottle_cap", "open": True}, pour]))

    def test_volumetric_flask_requires_each_step_before_concentration(self):
        actions = [
            {"type": "add_sample", "chemical": "NaCl", "mass_g": "0.5844"},
            {"type": "add_water", "volume_ml": "60"},
            {"type": "dissolve"},
            {"type": "fill_to_mark"},
        ]
        for count in range(4):
            partial = calculate_flask_preparation(actions[:count])
            self.assertIsNone(partial["marked_volume_ml"])
            self.assertIsNone(partial["molarity_mol_l"])
        result = calculate_flask_preparation(actions)
        self.assertEqual(result["marked_volume_ml"], "100")
        self.assertEqual(result["molarity_mol_l"], "0.1000")
        self.assertTrue(result["homogeneous"])
        self.assertEqual(result["steps"][-1]["water_added_ml"], "60")
        self.assertEqual(result, calculate_flask_preparation(actions))

    def test_volumetric_flask_rejects_invalid_inputs_and_heat(self):
        sample = {"type": "add_sample", "chemical": "NaCl", "mass_g": "0.6"}
        for actions in ([{"type": "add_water", "volume_ml": "60"}],
                        [dict(sample, chemical="NaOH")], [dict(sample, mass_g="4")],
                        [sample, {"type": "heat"}],
                        [sample, {"type": "add_water", "volume_ml": "100"}],
                        [sample, {"type": "add_water", "volume_ml": "60"}, {"type": "fill_to_mark"}]):
            with self.subTest(actions=actions), self.assertRaises(UnsupportedExperiment):
                calculate_flask_preparation(actions)

    def test_volumetric_flask_api_and_controls_are_available(self):
        page = self.client.get(reverse("chemistry_lab"))
        self.assertContains(page, 'id="volumetric-preparation"')
        response = self.client.post(reverse("measured_neutralization_result"),
                                    data=json.dumps({"flask_actions": [
                                        {"type": "add_sample", "chemical": "NaCl", "mass_g": "0.5844"},
                                        {"type": "add_water", "volume_ml": "60"},
                                        {"type": "dissolve"}, {"type": "fill_to_mark"}]}),
                                    content_type="application/json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["molarity_mol_l"], "0.1000")

    def test_old_experiment_pages_return_to_lab(self):
        lab_url = reverse("chemistry_lab")
        for route in ("experiments_library", "measured_neutralization", "filtration_experiment", "peroxide_kinetics", "ideal_gas_lesson"):
            with self.subTest(route=route):
                page = self.client.get(reverse(route))
                self.assertEqual(page.status_code, 302)
                self.assertEqual(page["Location"], lab_url)
        lab = self.client.get(lab_url)
        self.assertContains(lab, 'id="glassware-grid"')
        self.assertContains(lab, 'id="trigger-apparatus"')

    def test_three_beakers_keep_separate_contents_and_replay_steps(self):
        actions = [
            {"type": "prepare", "vessel": "round_bottom_flask", "chemical": "HCl", "molarity": "0.10", "volume_ml": "30"},
            {"type": "prepare", "vessel": "round_bottom_flask", "chemical": "NaOH", "molarity": "0.10", "volume_ml": "20"},
            {"type": "transfer", "source_id": "s1", "destination_id": "b1", "volume_ml": "20"},
            {"type": "transfer", "source_id": "s2", "destination_id": "b2", "volume_ml": "10"},
            {"type": "transfer", "source_id": "s1", "destination_id": "b3", "volume_ml": "10"},
            {"type": "transfer", "source_id": "b1", "destination_id": "b2", "volume_ml": "5"},
        ]
        result = calculate_measured_transfers(actions)
        self.assertEqual([result["beakers"][id]["volume_ml"] for id in ("b1", "b2", "b3")], ["15", "15", "10"])
        self.assertEqual(result["beakers"]["b2"]["acid_mmol"], "0.5000")
        self.assertEqual(Decimal(result["beakers"]["b2"]["base_mmol"]), Decimal("1"))
        self.assertEqual(result["sources"][0]["remaining_ml"], "0")
        self.assertEqual(len(result["actions"]), len(actions))
        self.assertEqual(result["actions"][2]["beakers"]["b1"]["volume_ml"], "20")
        self.assertEqual(result["actions"][5]["beakers"], result["beakers"])
        self.assertEqual(result, calculate_measured_transfers(actions))
        with self.assertRaisesRegex(UnsupportedExperiment, "different receiving"):
            calculate_measured_transfers(actions + [{"type": "transfer", "source_id": "b2", "destination_id": "b2", "volume_ml": "1"}])

    def test_each_action_records_the_state_after_that_step(self):
        actions = [
            {"type": "prepare", "vessel": "round_bottom_flask", "chemical": "HCl", "molarity": "0.10", "volume_ml": "20"},
            {"type": "prepare", "vessel": "round_bottom_flask", "chemical": "NaOH", "molarity": "0.10", "volume_ml": "20"},
            {"type": "transfer", "source_id": "s1", "destination_id": "b1", "volume_ml": "10"},
            {"type": "transfer", "source_id": "s2", "destination_id": "b1", "volume_ml": "5"},
            {"type": "transfer", "source_id": "b1", "destination_id": "b2", "volume_ml": "5"},
        ]
        history = calculate_measured_transfers(actions)["actions"]
        self.assertEqual([step["sources_remaining_ml"].get("s1") for step in history],
                         ["20", "20", "10", "10", "10"])
        self.assertEqual(history[2]["beakers"]["b1"]["volume_ml"], "10")
        self.assertEqual(history[3]["beakers"]["b1"]["volume_ml"], "15")
        self.assertEqual(Decimal(history[3]["beakers"]["b1"]["theoretical_nacl_g"]), Decimal("0.02922"))
        self.assertEqual(history[4]["beakers"]["b2"]["volume_ml"], "5")
        self.assertEqual(history[4]["beakers"]["b1"]["volume_ml"], "10")
        self.assertContains(self.client.get(reverse("chemistry_lab")), 'id="measured-sequence-steps"')

    def test_special_glassware_tracks_capacity_contents_and_transfer(self):
        for vessel, volume in (("reagent_bottle", "25"), ("volumetric_flask", "100"),
                               ("separatory_funnel", "40"), ("distillation_flask", "30")):
            actions = ([{"type": "set_bottle_cap", "open": True}] if vessel == "reagent_bottle" else []) + [{"type": "prepare", "vessel": vessel, "chemical": "HCl", "molarity": "0.10", "volume_ml": volume},
                       {"type": "transfer", "source_id": "s1", "volume_ml": "10"}]
            result = calculate_measured_transfers(actions)
            self.assertEqual(result["sources"][0]["vessel"], vessel)
            self.assertEqual(result["sources"][0]["capacity_ml"], "100")
            self.assertEqual(Decimal(result["sources"][0]["remaining_ml"]), Decimal(volume) - 10)
            self.assertEqual(result["result"]["acid_mmol"], "1.00")
            self.assertEqual(result["result"]["total_volume_ml"], "10")
        for volume in ("99", "101"):
            with self.assertRaises(UnsupportedExperiment):
                calculate_measured_transfers([{"type": "prepare", "vessel": "volumetric_flask", "chemical": "HCl", "molarity": "0.1", "volume_ml": volume}])
        with self.assertRaisesRegex(UnsupportedExperiment, "supported source glassware"):
            calculate_measured_transfers([{"type": "prepare", "vessel": {}, "chemical": "HCl", "molarity": "0.1", "volume_ml": "10"}])
        for kind in ("separate", "distill"):
            with self.assertRaisesRegex(UnsupportedExperiment, "not modeled"):
                calculate_measured_transfers([{"type": kind}])

    def test_more_solution_holders_share_the_same_bounded_balance(self):
        vessels = (("round_bottom_flask", "100"), ("florence_flask", "100"),
                   ("dropping_funnel", "50"), ("sample_vial", "25"))
        for vessel, capacity in vessels:
            with self.subTest(vessel=vessel):
                portion = "5" if vessel == "dropping_funnel" else "10"
                actions = [
                    {"type": "prepare", "vessel": vessel, "chemical": "HCl", "molarity": "0.10", "volume_ml": capacity},
                    {"type": "transfer", "source_id": "s1", "volume_ml": portion},
                ]
                result = calculate_measured_transfers(actions)
                self.assertEqual(result["sources"][0]["capacity_ml"], capacity)
                self.assertEqual(Decimal(result["sources"][0]["remaining_ml"]), Decimal(capacity) - Decimal(portion))
                self.assertEqual(Decimal(result["result"]["acid_mmol"]), Decimal(portion) / 10)
                with self.assertRaisesRegex(UnsupportedExperiment, "between 1 and"):
                    calculate_measured_transfers([dict(actions[0], volume_ml=str(int(capacity) + 1))])
        with self.assertRaisesRegex(UnsupportedExperiment, "portions of 1 to 5 mL"):
            calculate_measured_transfers([
                {"type": "prepare", "vessel": "dropping_funnel", "chemical": "HCl", "molarity": "0.10", "volume_ml": "50"},
                {"type": "transfer", "source_id": "s1", "volume_ml": "6"},
            ])

    def test_dropping_funnel_updates_each_confirmed_drop_and_stops_at_empty(self):
        prepare = {"type": "prepare", "vessel": "dropping_funnel", "chemical": "HCl",
                   "molarity": "0.10", "volume_ml": "1"}
        first = {"type": "drip", "source_id": "s1", "destination_id": "b1", "volume_ml": "0.05"}
        next_drop = dict(first, volume_ml="0.10")
        one = calculate_measured_transfers([prepare, first])
        two = calculate_measured_transfers([prepare, next_drop])
        self.assertEqual(one["sources"][0]["remaining_ml"], "0.95")
        self.assertEqual(one["beakers"]["b1"]["volume_ml"], "0.05")
        self.assertEqual(two["sources"][0]["remaining_ml"], "0.90")
        self.assertEqual(two["beakers"]["b1"]["volume_ml"], "0.10")
        full = calculate_measured_transfers([prepare, dict(first, volume_ml="1.00")])
        self.assertEqual(full["sources"][0]["remaining_ml"], "0.00")
        self.assertEqual(full["beakers"]["b1"]["acid_mmol"], "0.1000")
        with self.assertRaisesRegex(UnsupportedExperiment, "solution left"):
            calculate_measured_transfers([prepare, dict(first, volume_ml="1.00"), first])
        for invalid in ("0.01", "0.06", "5.05"):
            with self.subTest(invalid=invalid), self.assertRaises(UnsupportedExperiment):
                calculate_measured_transfers([prepare, dict(first, volume_ml=invalid)])
        with self.assertRaisesRegex(UnsupportedExperiment, "Only a prepared dropping funnel"):
            calculate_measured_transfers([
                {"type": "set_bottle_cap", "open": True}, dict(prepare, vessel="reagent_bottle"), first,
            ])

    def test_burette_and_cylinder_share_calibrated_beaker_state(self):
        actions = [
            {"type": "prepare", "vessel": "graduated_cylinder", "chemical": "HCl", "molarity": "0.10", "volume_ml": "25"},
            {"type": "transfer", "source_id": "s1", "destination_id": "b1", "volume_ml": "20"},
            {"type": "prepare", "vessel": "burette", "chemical": "NaOH", "molarity": "0.10", "volume_ml": "50"},
            {"type": "transfer", "source_id": "s2", "destination_id": "b1", "volume_ml": "0.5"},
        ]
        result = calculate_measured_transfers(actions)
        self.assertEqual(result["sources"][0]["remaining_ml"], "5")
        self.assertEqual(result["sources"][1]["remaining_ml"], "49.5")
        self.assertEqual(result["beakers"]["b1"]["volume_ml"], "20.5")
        self.assertEqual(result["beakers"]["b1"]["acid_mmol"], "2.00")
        self.assertEqual(result["beakers"]["b1"]["base_mmol"], "0.050")
        for amount in ("0.05", "0.15", "5.1"):
            with self.subTest(amount=amount), self.assertRaises(UnsupportedExperiment):
                calculate_measured_transfers(actions[:-1] + [dict(actions[-1], volume_ml=amount)])
        with self.assertRaises(UnsupportedExperiment):
            calculate_measured_transfers([dict(actions[0], volume_ml="101")])

    def test_apparatus_actions_change_state_or_explain_limit(self):
        prepare = {"type": "prepare", "vessel": "round_bottom_flask", "chemical": "HCl", "molarity": "0.10", "volume_ml": "25"}
        transfer = {"type": "transfer", "source_id": "s1", "volume_ml": "10"}
        base = [prepare, transfer]
        unstirred = calculate_measured_transfers(base)
        stirred = calculate_measured_transfers(base + [{"type": "stir"}])
        self.assertFalse(unstirred["apparatus"]["stirred_since_last_transfer"])
        self.assertTrue(stirred["apparatus"]["stirred_since_last_transfer"])
        self.assertEqual(stirred["result"], unstirred["result"])
        self.assertFalse(calculate_measured_transfers(base + [{"type": "stir"}, transfer])["apparatus"]["stirred_since_last_transfer"])
        with self.assertRaisesRegex(UnsupportedExperiment, "Transfer a solution"):
            calculate_measured_transfers([prepare, {"type": "stir"}])
        for kind, message in (("heat", "not modeled"), ("filter", "not modeled")):
            with self.assertRaisesRegex(UnsupportedExperiment, message):
                calculate_measured_transfers(base + [{"type": kind}])

    def test_transfers_deplete_sources_and_change_result(self):
        actions = [
            {"type": "prepare", "vessel": "round_bottom_flask", "chemical": "HCl", "molarity": "0.10", "volume_ml": "25"},
            {"type": "prepare", "vessel": "round_bottom_flask", "chemical": "NaOH", "molarity": "0.10", "volume_ml": "25"},
            {"type": "transfer", "source_id": "s1", "volume_ml": "25"},
            {"type": "transfer", "source_id": "s2", "volume_ml": "10"},
        ]
        first = calculate_measured_transfers(actions)
        self.assertEqual(first["sources"][0]["remaining_ml"], "0")
        self.assertEqual(first["sources"][1]["remaining_ml"], "15")
        self.assertEqual(Decimal(first["result"]["theoretical_nacl_g"]), Decimal("0.05844"))
        self.assertEqual(first, calculate_measured_transfers(actions))
        more = calculate_measured_transfers(actions + [{"type": "transfer", "source_id": "s2", "volume_ml": "15"}])
        self.assertEqual(Decimal(more["result"]["theoretical_nacl_g"]), Decimal("0.1461"))
        self.assertEqual(more["sources"][1]["remaining_ml"], "0")
        with self.assertRaises(UnsupportedExperiment):
            calculate_measured_transfers(actions + [{"type": "transfer", "source_id": "s2", "volume_ml": "16"}])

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
        page = client.get(reverse("chemistry_lab"))
        self.assertEqual(page.status_code, 200)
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
        transfer_response = client.post(
            reverse("measured_neutralization_result"),
            data=json.dumps({"actions": [
                {"type": "prepare", "vessel": "round_bottom_flask", "chemical": "HCl", "molarity": "0.1", "volume_ml": "20"},
                {"type": "transfer", "source_id": "s1", "volume_ml": "5"},
            ]}),
            content_type="application/json", HTTP_X_CSRFTOKEN=csrf,
        )
        self.assertEqual(transfer_response.status_code, 200)
        self.assertEqual(transfer_response.json()["sources"][0]["remaining_ml"], "15")
