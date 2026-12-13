from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("omnilab", "0005_userprofile_monogram")]

    operations = [
        migrations.AddField(
            model_name="userprofile",
            name="monogram_color",
            field=models.CharField(blank=True, default="#e8dcff", max_length=7),
        ),
    ]
