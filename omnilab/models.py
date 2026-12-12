from django.db import models
from django.conf import settings


class SavedExperiment(models.Model):
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="saved_experiments")
    title = models.CharField(max_length=100)
    chemicals = models.JSONField(default=list)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]


class ExperimentNotebook(models.Model):
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="experiment_notebooks")
    title = models.CharField(max_length=100)
    experiment_date = models.DateField()
    duration_minutes = models.PositiveSmallIntegerField()
    actions = models.JSONField()
    observation = models.TextField(blank=True)
    conclusion = models.TextField(blank=True)
    notes = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]


class LabNotebook(models.Model):
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="lab_notebooks")
    title = models.CharField(max_length=100)
    note = models.CharField(max_length=280, blank=True)
    snapshot = models.JSONField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]
