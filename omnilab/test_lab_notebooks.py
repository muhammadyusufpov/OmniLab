import json
from html.parser import HTMLParser

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse

from .models import LabNotebook


class NotebookStateParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.in_state = False
        self.state = ""

    def handle_starttag(self, tag, attrs):
        self.in_state = tag == "script" and ("id", "lab-notebook-state") in attrs

    def handle_data(self, data):
        if self.in_state:
            self.state += data

    def handle_endtag(self, tag):
        if tag == "script":
            self.in_state = False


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

    def test_prepared_demo_saves_visible_pair_across_fresh_sign_in(self):
        demo = self.client.get(reverse("chemistry_lab") + "?demo=sodium-chlorine")
        parser = NotebookStateParser()
        parser.feed(demo.content.decode())
        self.assertContains(demo, "Na + Cl2")
        self.assertTrue(parser.state)
        initial_state = json.loads(parser.state)
        self.assertEqual(json.loads(initial_state["storage"]["savedChemicals"]), ["Na", "Cl2"])

        saved = self.client.post(
            reverse("save_lab_notebook"),
            data=json.dumps({"title": "Prepared pair", "note": "", "snapshot": initial_state}),
            content_type="application/json",
        )
        self.assertEqual(saved.status_code, 201)
        self.client.logout()
        self.assertTrue(self.client.login(username="owner@example.com", password="Testpass123!"))
        reopened = self.client.get(reverse("chemistry_lab") + f"?notebook={saved.json()['id']}")
        parser = NotebookStateParser()
        parser.feed(reopened.content.decode())
        restored_state = json.loads(parser.state)
        self.assertEqual(json.loads(restored_state["storage"]["savedChemicals"]), ["Na", "Cl2"])
        self.assertEqual(restored_state["storage"]["savedLiquidColor"], initial_state["storage"]["savedLiquidColor"])

        manual = self.save(title="Manual pair")
        manual_state = LabNotebook.objects.get(pk=manual.json()["id"]).snapshot
        self.assertEqual(manual_state, self.snapshot)
        manual_reopened = self.client.get(reverse("chemistry_lab") + f"?notebook={manual.json()['id']}")
        parser = NotebookStateParser()
        parser.feed(manual_reopened.content.decode())
        self.assertEqual(json.loads(parser.state), self.snapshot)

    def test_delete_requires_confirmation_and_ownership(self):
        notebook_id = self.save(title="Keep me").json()["id"]
        url = reverse("delete_lab_notebook", args=[notebook_id])
        self.assertEqual(self.client.post(url).status_code, 400)
        self.client.force_login(self.other)
        self.assertEqual(self.client.post(url, {"confirm": "delete"}).status_code, 404)
        self.client.force_login(self.owner)
        self.assertEqual(self.client.post(url, {"confirm": "delete"}).status_code, 302)
        self.assertFalse(LabNotebook.objects.filter(pk=notebook_id).exists())
