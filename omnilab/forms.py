from django import forms


REACTION_FEEDBACK_SOURCE = "reaction_feedback"


class ContactForm(forms.Form):
    name = forms.CharField(
        max_length=100,
        strip=True,
        required=False,
        error_messages={"required": "Enter your name."},
    )
    first_name = forms.CharField(max_length=50, strip=True, required=False)
    last_name = forms.CharField(max_length=50, strip=True, required=False)
    email = forms.EmailField(
        max_length=254,
        error_messages={
            "required": "Enter your email address.",
            "invalid": "Enter a valid email address.",
        },
    )
    subject = forms.CharField(max_length=120, required=False, strip=True)
    message = forms.CharField(
        max_length=4000,
        strip=True,
        widget=forms.Textarea,
        error_messages={"required": "Enter a message."},
    )
    session_interest = forms.BooleanField(required=False)
    source = forms.CharField(required=False, widget=forms.HiddenInput)
    website = forms.CharField(required=False, widget=forms.HiddenInput)

    def clean(self):
        data = super().clean()
        if data.get("source") == REACTION_FEEDBACK_SOURCE:
            if not data.get("name"):
                self.add_error("name", "Enter your name.")
        elif data.get("first_name") or data.get("last_name"):
            if not data.get("first_name"):
                self.add_error("first_name", "Enter your first name.")
            if not data.get("last_name"):
                self.add_error("last_name", "Enter your last name.")
            if data.get("first_name") and data.get("last_name"):
                data["name"] = f"{data['first_name']} {data['last_name']}"
        elif not data.get("name"):
            self.add_error("first_name", "Enter your first name.")
            self.add_error("last_name", "Enter your last name.")
        return data

    def clean_subject(self):
        subject = self.cleaned_data["subject"]
        return " ".join(subject.splitlines())

    def clean_source(self):
        source = self.cleaned_data["source"]
        return source if source == REACTION_FEEDBACK_SOURCE else ""
