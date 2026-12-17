import hashlib
import hmac
import json
import re
import smtplib
import socket
import ssl
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from django.conf import settings


CONFIGURATION_FAILURE = "configuration"
AUTHENTICATION_FAILURE = "authentication"
CONNECTION_FAILURE = "connection"
TIMEOUT_FAILURE = "timeout"
RECIPIENT_FAILURE = "recipient"
UNKNOWN_FAILURE = "unknown"
RESEND_EMAILS_URL = "https://api.resend.com/emails"
RESEND_FROM_EMAIL = "OmniLab Contact <support@omnilab.ink>"
RESEND_TO_EMAIL = "support@omnilab.ink"


class ResendDeliveryError(Exception):
    """A safe, structured failure from Resend's HTTP API."""

    def __init__(self, category, http_status=None, provider_message="none"):
        self.category = category
        self.http_status = http_status
        self.provider_message = provider_message
        super().__init__(category)


def _safe_resend_message(raw, api_key):
    """Keep provider diagnostics while removing keys and log delimiters."""
    try:
        payload = json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, ValueError):
        return "unavailable"
    if not isinstance(payload, dict) or not isinstance(payload.get("message"), str):
        return "unavailable"
    message = payload["message"].replace(api_key, "[redacted]")
    message = re.sub(r"[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}", "[redacted email]", message, flags=re.I)
    return " ".join(message.split())[:240] or "unavailable"


def send_contact_email_via_resend(*, subject, body, reply_to):
    """Submit one contact message over HTTPS; never retry an uncertain send."""
    api_key = settings.RESEND_API_KEY
    if not api_key:
        raise ContactEmailConfigurationError

    data = json.dumps({
        "from": RESEND_FROM_EMAIL,
        "to": [RESEND_TO_EMAIL],
        "reply_to": reply_to,
        "subject": subject,
        "text": body,
    }).encode("utf-8")
    idempotency_key = hmac.new(
        settings.SECRET_KEY.encode("utf-8"), data, hashlib.sha256
    ).hexdigest()
    request = Request(
        RESEND_EMAILS_URL,
        data=data,
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
            "Idempotency-Key": idempotency_key,
        },
        method="POST",
    )
    try:
        with urlopen(request, timeout=settings.EMAIL_TIMEOUT) as response:
            status = response.status
            result = json.load(response)
    except HTTPError as error:
        try:
            provider_message = _safe_resend_message(error.read(4096), api_key)
        finally:
            error.close()
        category = (
            AUTHENTICATION_FAILURE if error.code in (401, 403) else
            RECIPIENT_FAILURE if error.code == 422 else
            UNKNOWN_FAILURE
        )
        raise ResendDeliveryError(category, error.code, provider_message) from None
    except (TimeoutError, socket.timeout):
        raise ResendDeliveryError(TIMEOUT_FAILURE) from None
    except (URLError, OSError):
        raise ResendDeliveryError(CONNECTION_FAILURE) from None
    except (ValueError, UnicodeDecodeError, TypeError):
        raise ResendDeliveryError(UNKNOWN_FAILURE, provider_message="invalid_response") from None

    if status not in (200, 201) or not isinstance(result, dict) or not result.get("id"):
        raise ResendDeliveryError(UNKNOWN_FAILURE, status, "invalid_response")
    return result["id"]


class ContactEmailConfigurationError(Exception):
    """Raised when contact delivery lacks a required protected setting."""


class ContactEmailDeliveryCountError(Exception):
    """Raised when the email backend does not accept exactly one message."""


def validate_contact_email_configuration():
    """Fail safely when production SMTP settings are incomplete."""
    if settings.EMAIL_BACKEND != "django.core.mail.backends.smtp.EmailBackend":
        return

    required_values = (
        settings.EMAIL_HOST,
        settings.EMAIL_HOST_USER,
        settings.EMAIL_HOST_PASSWORD,
        settings.DEFAULT_FROM_EMAIL,
        settings.OMNILAB_CONTACT_TO_EMAIL,
    )
    if not all(required_values) or settings.EMAIL_PORT < 1:
        raise ContactEmailConfigurationError


def get_contact_email_failure_category(error):
    """Map mail exceptions to a stable category without exposing details."""
    if isinstance(error, (TimeoutError, socket.timeout)):
        return TIMEOUT_FAILURE
    if isinstance(error, smtplib.SMTPAuthenticationError):
        return AUTHENTICATION_FAILURE
    if isinstance(error, smtplib.SMTPRecipientsRefused):
        return RECIPIENT_FAILURE
    if isinstance(
        error,
        (
            ContactEmailConfigurationError,
            smtplib.SMTPNotSupportedError,
        ),
    ):
        return CONFIGURATION_FAILURE
    if isinstance(
        error,
        (
            smtplib.SMTPConnectError,
            smtplib.SMTPHeloError,
            smtplib.SMTPServerDisconnected,
            ConnectionError,
            socket.gaierror,
            ssl.SSLError,
            OSError,
        ),
    ):
        return CONNECTION_FAILURE
    return UNKNOWN_FAILURE
