import json

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse

from .models import LabNotebook


class LabNotebookTests(TestCase):
    def setUp(self):
        user_model = get_user_model()
        self.owner = user_model.objects.create_user(username="owner@example.com", password="Testpass123!")
        self.other = user_model.objects.create_user(username="other@example.com", password="Testpass123!")
        self.client.force_login(self.owner)
        self.snapshot = {"version": 1, "storage": {
            "savedChemicals": json.dumps(["H2O"]),
            "twoVessels": json.dumps({"vessels": [{"id": "a", "volume_ml": 25}]}),
            "measuredGlassware:v1": json.dumps({"actions": [{"type": "transfer", "volume_ml": 5}]}),
            "manualGlassware:v1": json.dumps({"selected": "Test Tube", "step": 1}),
            "physicalTools:v1": json.dumps({"tool": "Crucible", "input": {"mass": "5", "energy": "50"}}),
            "experimentalApparatus:v1": json.dumps({"active": "hotplate"}),
        }}

    def save(self, title="", note=""):
        return self.client.post(reverse("save_lab_notebook"),
                                data=json.dumps({"title": title, "note": note, "snapshot": self.snapshot}),
                                content_type="application/json")

    def test_save_uses_sequential_untitled_names_and_preserves_state(self):
        first = self.save(note="Trial one")
        second = self.save()
        self.assertEqual(first.status_code, 201)
        self.assertEqual(second.status_code, 201)
        self.assertEqual([first.json()["title"], second.json()["title"]], ["Untitled", "Untitled 2"])
        saved = LabNotebook.objects.get(pk=first.json()["id"])
        self.assertEqual(saved.note, "Trial one")
        self.assertEqual(saved.snapshot, self.snapshot)

    def test_long_note_is_rejected_without_saving(self):
        response = self.save(note="x" * 281)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(LabNotebook.objects.count(), 0)

    def test_chat_history_cannot_be_saved_in_experiment(self):
        snapshot = {"version": 1, "storage": {**self.snapshot["storage"], "chatHistory": "private chat"}}
        response = self.client.post(reverse("save_lab_notebook"),
                                    data=json.dumps({"title": "Chat test", "note": "", "snapshot": snapshot}),
                                    content_type="application/json")
        self.assertEqual(response.status_code, 400)
        self.assertFalse(LabNotebook.objects.exists())

    def test_version_two_saves_unknown_measurements_and_restores_legacy_storage(self):
        unknown = lambda unit: {"value": None, "unit": unit, "evidence": "unknown"}
        model = {"version": 2, "selectedVesselId": "primary", "equipment": [], "vessels": [{
            "id": "primary", "kind": "flask", "contents": [{
                "chemicalId": "H2O", "formula": "H2O", "phase": "liquid", "moles": unknown("mol")
            }], "volume": unknown("mL"), "temperature": unknown("°C"),
            "ph": unknown("pH"), "attachments": []
        }]}
        model["lessons"] = {"measuredGlassware:v1": '{"step":2}'}
        snapshot = {"version": 2, "storage": self.snapshot["storage"], "model": model}
        response = self.client.post(reverse("save_lab_notebook"),
                                    data=json.dumps({"title": "Water setup", "snapshot": snapshot}),
                                    content_type="application/json")
        self.assertEqual(response.status_code, 201)
        saved = LabNotebook.objects.get(pk=response.json()["id"])
        self.assertEqual(saved.snapshot, snapshot)
        lab = self.client.get(reverse("chemistry_lab") + f"?notebook={saved.pk}")
        self.assertContains(lab, "lab-notebook-state")
        self.assertEqual(saved.snapshot["model"]["lessons"], {"measuredGlassware:v1": '{"step":2}'})

    def test_version_two_rejects_invented_chemical_facts(self):
        unknown = lambda unit: {"value": None, "unit": unit, "evidence": "unknown"}
        model = {"version": 2, "selectedVesselId": "primary", "equipment": [], "vessels": [{
            "id": "primary", "kind": "flask", "contents": [{
                "chemicalId": "H2O", "formula": "Fake", "phase": "liquid", "moles": unknown("mol")
            }], "volume": unknown("mL"), "temperature": unknown("°C"),
            "ph": unknown("pH"), "attachments": []
        }]}
        snapshot = {"version": 2, "storage": {}, "model": model}
        response = self.client.post(reverse("save_lab_notebook"),
                                    data=json.dumps({"title": "Invalid", "snapshot": snapshot}),
                                    content_type="application/json")
        self.assertEqual(response.status_code, 400)
        self.assertFalse(LabNotebook.objects.exists())

    def test_dashboard_detail_and_lab_restore_are_owner_scoped(self):
        notebook_id = self.save(title="Salt test", note="Observe color").json()["id"]
        detail = self.client.get(reverse("dashboard") + f"?notebook={notebook_id}")
        self.assertContains(detail, "Salt test")
        self.assertContains(detail, "Observe color")
        lab = self.client.get(reverse("chemistry_lab") + f"?notebook={notebook_id}")
        self.assertContains(lab, "lab-notebook-state")
        self.assertContains(lab, "experimentalApparatus:v1")
        self.client.force_login(self.other)
        self.assertEqual(self.client.get(reverse("dashboard") + f"?notebook={notebook_id}").status_code, 404)
        self.assertEqual(self.client.get(reverse("chemistry_lab") + f"?notebook={notebook_id}").status_code, 404)

    def test_delete_requires_confirmation_and_ownership(self):
        notebook_id = self.save(title="Keep me").json()["id"]
        url = reverse("delete_lab_notebook", args=[notebook_id])
        self.assertEqual(self.client.post(url).status_code, 400)
        self.client.force_login(self.other)
        self.assertEqual(self.client.post(url, {"confirm": "delete"}).status_code, 404)
        self.client.force_login(self.owner)
        self.assertEqual(self.client.post(url, {"confirm": "delete"}).status_code, 302)
        self.assertFalse(LabNotebook.objects.filter(pk=notebook_id).exists())
