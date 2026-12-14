from django.db import models
from django.conf import settings


class UserProfile(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="omnilab_profile")
    avatar = models.ImageField(upload_to="avatars/", blank=True, null=True)
    monogram = models.CharField(max_length=1, blank=True)
    monogram_color = models.CharField(max_length=7, blank=True, default="#e8dcff")
    workspace_name = models.CharField(max_length=80, default="My Workspace")
    workspace_email = models.EmailField(blank=True)
    workspace_avatar = models.ImageField(upload_to="workspace_avatars/", blank=True, null=True)

    def __str__(self):
        return f"Profile for {self.user_id}"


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
