from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("omnilab", "0004_userprofile")]

    operations = [
        migrations.AddField(
            model_name="userprofile",
            name="monogram",
            field=models.CharField(blank=True, max_length=1),
        ),
    ]
