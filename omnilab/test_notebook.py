import json

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from django.urls import reverse

from .models import ExperimentNotebook


@override_settings(OMNILAB_ACCOUNTS_ENABLED=True)
class NotebookTests(TestCase):
    def setUp(self):
        self.student = get_user_model().objects.create_user(username='student@example.com', password='secret123')
        self.other = get_user_model().objects.create_user(username='other@example.com', password='secret123')
        self.actions = [
            {'type': 'set_bottle_cap', 'open': True},
            {'type': 'prepare', 'chemical': 'HCl', 'molarity': '0.10', 'volume_ml': '25', 'vessel': 'reagent_bottle'},
            {'type': 'prepare', 'chemical': 'NaOH', 'molarity': '0.10', 'volume_ml': '25', 'vessel': 'reagent_bottle'},
            {'type': 'transfer', 'source_id': 's1', 'volume_ml': '10'},
            {'type': 'transfer', 'source_id': 's2', 'volume_ml': '10'},
        ]
        self.payload = {
            'title': 'Acid and base', 'date': '2026-12-09', 'duration_minutes': 12,
            'actions': self.actions, 'observation': 'Solution stayed clear.',
            'conclusion': 'Equal amounts reacted.', 'notes': 'Repeat at 0.2 mol/L.',
        }

    def test_save_reopen_export_and_delete(self):
        self.client.force_login(self.student)
        response = self.client.post(reverse('save_notebook'), json.dumps(self.payload), content_type='application/json')
        self.assertEqual(response.status_code, 201)
        notebook = ExperimentNotebook.objects.get(owner=self.student)
        self.assertEqual(notebook.actions, self.actions)
        self.assertContains(self.client.get(reverse('dashboard')), 'Experiment Notebook')
        opened = self.client.get(reverse('open_notebook', args=[notebook.pk]))
        self.assertContains(opened, 'Saved notebook')
        self.assertContains(opened, 'Solution stayed clear.')
        exported = self.client.get(reverse('export_notebook', args=[notebook.pk]))
        data = json.loads(exported.content)
        self.assertIn('attachment;', exported['Content-Disposition'])
        self.assertEqual(data['graph']['x'], 'Total transferred volume (mL)')
        self.assertEqual(data['result']['theoretical_nacl_g'], '0.05844')
        self.assertEqual(data['notes'], self.payload['notes'])
        self.assertIn('not a verified simulation', data['study_boundary'])
        updated = self.client.post(reverse('save_notebook'), json.dumps({**self.payload, 'notebook_id': notebook.pk, 'notes': 'Updated.'}), content_type='application/json')
        self.assertEqual(updated.status_code, 200)
        notebook.refresh_from_db()
        self.assertEqual(notebook.notes, 'Updated.')
        self.assertEqual(ExperimentNotebook.objects.count(), 1)
        self.assertRedirects(self.client.post(reverse('delete_notebook', args=[notebook.pk])), reverse('dashboard'))
        self.assertFalse(ExperimentNotebook.objects.exists())

    def test_old_bottle_notebook_still_opens(self):
        notebook = ExperimentNotebook.objects.create(
            owner=self.student, title='Earlier bottle work', experiment_date='2026-12-09',
            duration_minutes=12, actions=self.actions[1:])
        self.client.force_login(self.student)
        self.assertEqual(self.client.get(reverse('open_notebook', args=[notebook.pk])).status_code, 200)
        export = self.client.get(reverse('export_notebook', args=[notebook.pk]))
        self.assertEqual(export.status_code, 200)
        self.assertEqual(json.loads(export.content)['result']['theoretical_nacl_g'], '0.05844')

    def test_rejects_invalid_or_uncomputed_notebook(self):
        self.client.force_login(self.student)
        for changes in ({'actions': []}, {'actions': [{'type': 'heat'}]}, {'date': 'not-a-date'},
                        {'duration_minutes': -1}, {'notes': 'x' * 2001}):
            with self.subTest(changes=changes):
                payload = {**self.payload, **changes}
                response = self.client.post(reverse('save_notebook'), json.dumps(payload), content_type='application/json')
                self.assertEqual(response.status_code, 400)
        self.assertFalse(ExperimentNotebook.objects.exists())

    def test_notebook_is_private(self):
        self.assertEqual(self.client.post(reverse('save_notebook'), json.dumps(self.payload), content_type='application/json').status_code, 302)
        self.client.force_login(self.student)
        notebook = ExperimentNotebook.objects.create(owner=self.student, title='Private', experiment_date='2026-12-09', duration_minutes=1, actions=self.actions)
        self.client.force_login(self.other)
        self.assertEqual(self.client.post(reverse('save_notebook'), json.dumps({**self.payload, 'notebook_id': notebook.pk}), content_type='application/json').status_code, 404)
        for name in ('open_notebook', 'export_notebook'):
            self.assertEqual(self.client.get(reverse(name, args=[notebook.pk])).status_code, 404)
        self.assertEqual(self.client.post(reverse('delete_notebook', args=[notebook.pk])).status_code, 404)
