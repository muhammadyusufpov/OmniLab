"""Bounded, server-side Groq chat for the chemistry workspace."""

import hashlib
import json
import logging
import os
import re
import sqlite3
import time
from pathlib import Path
from urllib import error, request as urlrequest

from django.core.cache import cache
from django.conf import settings
from django.http import JsonResponse

from .views import get_client_network_address, increment_reaction_request_count


logger = logging.getLogger(__name__)
GROQ_BASE = "https://api.groq.com/openai/v1"
MAX_QUESTION = 1000
MAX_HISTORY = 8
MAX_HISTORY_TEXT = 8000
GUEST_DAILY_LIMIT = 5
MEMBER_DAILY_LIMIT = 25
MAX_RESPONSE_BYTES = 262144
MAX_ERROR_BYTES = 4096


def family_for(model_id):
    lowered = model_id.lower()
    if "deepseek" in lowered:
        return "DeepSeek"
    if "qwen" in lowered or "qwq" in lowered:
        return "Qwen"
    return None


def groq_request(path, key, payload=None):
    data = None if payload is None else json.dumps(payload).encode("utf-8")
    req = urlrequest.Request(
        GROQ_BASE + path,
        data=data,
        headers={
            "Authorization": f"Bearer {key}",
            "Content-Type": "application/json",
            "User-Agent": "OmniLab/1.0",
        },
        method="POST" if data is not None else "GET",
    )
    try:
        with urlrequest.urlopen(req, timeout=15) as response:
            raw = response.read(MAX_RESPONSE_BYTES + 1)
    except error.HTTPError as exc:
        # Log the provider's reason without exposing the bearer key or a full response.
        raw_error = exc.read(MAX_ERROR_BYTES + 1).decode("utf-8", errors="replace")
        try:
            details = json.loads(raw_error)
            provider_error = details.get("error", details) if isinstance(details, dict) else details
            message = provider_error.get("message", provider_error) if isinstance(provider_error, dict) else provider_error
            message = str(message)
        except json.JSONDecodeError:
            message = raw_error
        message = message.replace(key, "[REDACTED]")
        message = re.sub(r"gsk_[A-Za-z0-9_-]+", "[REDACTED]", message)
        message = " ".join(message.split())[:MAX_ERROR_BYTES]
        logger.warning("Groq %s HTTP %s: %s", path, exc.code, message or "empty error response")
        raise
    if len(raw) > MAX_RESPONSE_BYTES:
        raise ValueError("Groq response too large")
    return json.loads(raw)


def available_models(key):
    # Models are account-specific and change. Never advertise retired IDs.
    cache_key = "omnilab:groq:models:" + hashlib.sha256(key.encode()).hexdigest()
    last_good_key = cache_key + ":last-good"
    cached = cache.get(cache_key)
    if cached is not None:
        return cached
    try:
        data = groq_request("/models", key)
    except (error.URLError, ValueError, json.JSONDecodeError, KeyError) as exc:
        # Keep a previously verified list during a temporary provider outage.
        # An authentication failure must not reuse it.
        if not isinstance(exc, error.HTTPError) or exc.code not in (401, 403):
            last_good = cache.get(last_good_key)
            if last_good is not None:
                return last_good
        raise
    models = {"DeepSeek": [], "Qwen": []}
    for item in data.get("data", []):
        model_id = item.get("id") if isinstance(item, dict) else None
        if not isinstance(model_id, str):
            continue
        family = family_for(model_id)
        if family and item.get("active", True):
            models[family].append(model_id)
    for family in models:
        models[family] = sorted(set(models[family]))
    cache.set(cache_key, models, 300)
    cache.set(last_good_key, models, 86400)
    return models


def configured_key():
    """Accept whitespace and shell-style quotes pasted into host settings."""
    return os.getenv("GROQ_API_KEY", "").strip().strip('"').strip("'").strip('"').strip()


def model_list_error(exc):
    # Provider details stay in server logs, not browser responses.
    if isinstance(exc, error.HTTPError):
        if exc.code in (401, 403):
            return JsonResponse({
                "message": "AI chat is unavailable. Use Reaction analysis to study supported chemical pairs.",
                "error_code": "groq_key_rejected",
            }, status=503)
        if exc.code == 429:
            return JsonResponse({"message": "Chat is busy. Try again shortly.", "error_code": "groq_rate_limited"}, status=503)
    else:
        logger.warning("Groq model list unavailable: %s", type(exc).__name__)
    return JsonResponse({"message": "Models are unavailable. Try again later.", "error_code": "groq_unavailable"}, status=503)


def chat_models(request):
    if request.method != "GET":
        return JsonResponse({"message": "Only GET requests are accepted."}, status=405)
    key = configured_key()
    if not key:
        return JsonResponse({"message": "Chat is not configured yet."}, status=503)
    try:
        models = available_models(key)
    except (error.URLError, ValueError, json.JSONDecodeError, KeyError) as exc:
        return model_list_error(exc)
    return JsonResponse({"models": models})


def validate_history(history):
    if not isinstance(history, list) or len(history) > MAX_HISTORY:
        return None
    messages = []
    total = 0
    for index, item in enumerate(history):
        if not isinstance(item, dict) or set(item) != {"role", "content"}:
            return None
        role, content = item["role"], item["content"]
        if role != ("user" if index % 2 == 0 else "assistant"):
            return None
        if not isinstance(content, str) or not content.strip() or len(content) > 4000:
            return None
        total += len(content)
        messages.append({"role": role, "content": content.strip()})
    if len(messages) % 2 or total > MAX_HISTORY_TEXT:
        return None
    return messages


def daily_chat_identity(request):
    day = int(time.time()) // 86400
    if request.user.is_authenticated:
        identity = f"user:{request.user.pk}"
    else:
        identity = f"guest:{get_client_network_address(request)}"
    return hashlib.sha256(identity.encode()).hexdigest(), day


def daily_chat_count(request, delta=1):
    """Reserve or release one successful-answer slot in a shared UTC-day counter."""
    digest, day = daily_chat_identity(request)
    path = Path(settings.OMNILAB_REACTION_RATE_LIMIT_DATABASE_PATH)
    path.parent.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(path, timeout=5) as connection:
        connection.execute("PRAGMA busy_timeout = 5000")
        connection.execute("""CREATE TABLE IF NOT EXISTS chat_daily_limits (
            client_digest TEXT NOT NULL, day_number INTEGER NOT NULL,
            request_count INTEGER NOT NULL,
            PRIMARY KEY (client_digest, day_number)
        ) WITHOUT ROWID""")
        connection.execute("""INSERT INTO chat_daily_limits VALUES (?, ?, ?)
            ON CONFLICT(client_digest, day_number)
            DO UPDATE SET request_count = MAX(0, request_count + excluded.request_count)""", (digest, day, delta))
        count = connection.execute("""SELECT request_count FROM chat_daily_limits
            WHERE client_digest = ? AND day_number = ?""", (digest, day)).fetchone()[0]
        connection.execute("DELETE FROM chat_daily_limits WHERE day_number < ?", (day - 1,))
    return count


def chat_reply(request):
    if request.method != "POST":
        return JsonResponse({"message": "Only POST requests are accepted."}, status=405)
    key = configured_key()
    if not key:
        return JsonResponse({"message": "Chat is not configured yet."}, status=503)
    if len(request.body) > 20000:
        return JsonResponse({"message": "Message is too long."}, status=400)
    try:
        body = json.loads(request.body)
    except (UnicodeDecodeError, json.JSONDecodeError):
        return JsonResponse({"message": "Invalid message."}, status=400)
    if not isinstance(body, dict):
        return JsonResponse({"message": "Invalid message."}, status=400)
    model = body.get("model")
    question = body.get("question")
    history = validate_history(body.get("history", []))
    if (
        not isinstance(model, str)
        or not isinstance(question, str)
        or not question.strip()
        or len(question) > MAX_QUESTION
        or history is None
    ):
        return JsonResponse({"message": "Check the model and question."}, status=400)
    try:
        models = available_models(key)
    except (error.URLError, ValueError, json.JSONDecodeError, KeyError) as exc:
        return model_list_error(exc)
    if model not in models["DeepSeek"] + models["Qwen"]:
        return JsonResponse({"message": "This model is no longer available."}, status=400)

    limit = MEMBER_DAILY_LIMIT if request.user.is_authenticated else GUEST_DAILY_LIMIT
    if daily_chat_count(request) > limit:
        daily_chat_count(request, -1)
        message = ("Daily chat limit reached. Try again tomorrow." if request.user.is_authenticated
                   else "Daily guest limit reached. Sign up to continue.")
        return JsonResponse({"message": message, "error_code": "daily_limit", "limit": limit}, status=429)

    # The SQLite counter is shared by all Gunicorn workers on this host.
    window = int(time.time()) // 600
    digest = hashlib.sha256(("groq:" + get_client_network_address(request)).encode()).hexdigest()
    if increment_reaction_request_count(digest, window) > 12:
        daily_chat_count(request, -1)
        return JsonResponse({"message": "Chat limit reached. Try again in ten minutes."}, status=429)
    try:
        result = groq_request("/chat/completions", key, {
            "model": model,
            "messages": [
                {"role": "system", "content": "You are OmniLab's chemistry study assistant. Give clear educational explanations. The lab's predicted reactions are not verified experiments. Never claim a prediction is confirmed, and do not replace teacher supervision or lab safety rules."},
                *history,
                {"role": "user", "content": question.strip()},
            ],
            "max_completion_tokens": 512,
        })
        answer = result["choices"][0]["message"]["content"]
        if not isinstance(answer, str) or not answer.strip():
            raise ValueError("Empty Groq answer")
    except error.HTTPError as exc:
        daily_chat_count(request, -1)
        # Never return provider details or credentials to the browser.
        status = 429 if exc.code == 429 else 503
        alternatives = [candidate for family in ("Qwen", "DeepSeek")
                        for candidate in models[family] if candidate != model]
        return JsonResponse({
            "message": "Chat is busy. Try again shortly.",
            "error_code": "groq_rate_limited" if status == 429 else "groq_unavailable",
            "fallback_model": alternatives[0] if status == 429 and alternatives else None,
        }, status=status)
    except (error.URLError, ValueError, KeyError, IndexError, TypeError, json.JSONDecodeError):
        daily_chat_count(request, -1)
        logger.warning("Groq chat unavailable", exc_info=False)
        return JsonResponse({"message": "Chat is unavailable. Try again later."}, status=503)
    return JsonResponse({"answer": answer.strip(), "model": model})
