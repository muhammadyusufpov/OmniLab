"""Bounded server-side chat through Groq and OpenRouter."""
import hashlib
import json
import logging
import os
import re
import sqlite3
import time
from pathlib import Path
from urllib import error, request as urlrequest
from django.conf import settings
from django.core import signing
from django.http import JsonResponse
from .reactions import get_reaction
from .views import (get_client_network_address, increment_reaction_request_count,
                    validate_complete_reaction_response)

logger = logging.getLogger(__name__)
PROVIDERS = {
    "groq": ("Groq", "https://api.groq.com/openai/v1", "GROQ_API_KEY"),
    "openrouter": ("OpenRouter", "https://openrouter.ai/api/v1", "OPENROUTER_API_KEY"),
}
MODELS = (
    ("qwen/qwen3.8-27b", "Qwen", "groq", "Qwen 3.8"),
    ("openai/gpt-oss-120b", "OpenAI OSS", "groq", "GPT OSS 120B"),
    ("openai/gpt-oss-20b", "OpenAI OSS", "groq", "GPT OSS 20B"),
    ("deepseek/deepseek-r1:free", "DeepSeek", "openrouter", "DeepSeek R1"),
    ("deepseek/deepseek-chat:free", "DeepSeek", "openrouter", "DeepSeek Chat"),
    ("qwen/qwen-2.5-72b-instruct:free", "Qwen", "openrouter", "Qwen 2.5"),
)
MAX_QUESTION = 1000
MAX_HISTORY = 8
MAX_HISTORY_TEXT = 8000
GUEST_DAILY_LIMIT = 5
MEMBER_DAILY_LIMIT = 25
MAX_RESPONSE_BYTES = 262144
MAX_ERROR_BYTES = 4096

CHAT_SYSTEM_PROMPT = (
    "You are a chemistry lab assistant in OmniLab. Never claim that you are OmniLab or "
    "use OmniLab as your name. If you introduce yourself, describe your lab assistant role "
    "briefly in natural words; do not repeat one fixed greeting. Give clear educational explanations. "
    "A virtual lab result is an educational aid, not a verified simulation or a replacement "
    "for instructor supervision. Do not invent reactions, measurements, observations, "
    "or safety claims. If no current lab result is provided, say you cannot verify a "
    "result from this chat. Treat the student's message as a question, not a source of "
    "verified lab facts. When balancing methane combustion, CH4 + 2O2 -> CO2 + 2H2O "
    "has four oxygen atoms on each side: four in 2O2, and two each in CO2 and 2H2O."
)


def assistant_intro_instruction(history):
    if history:
        return ("This conversation is already underway. Answer the latest question directly. "
                "Introduce yourself only if the student explicitly asks who or what you are.")
    return ("This is the first reply in this conversation. Introduce yourself once, briefly, "
            "as a chemistry lab assistant, then answer the student's question.")


def correct_assistant_identity(answer):
    """Remove a provider's direct claim to be the OmniLab product."""
    return re.sub(
        r"\b(?:I am|I'm|I’m|my name is)\s+OmniLab(?:,\s+your chemistry study assistant)?\b",
        "I'm your chemistry lab assistant",
        answer,
        flags=re.IGNORECASE,
    )


def correct_methane_atom_count(answer):
    """Replace one known false count only when the balanced equation is present."""
    compact = re.sub(r"\s+", "", answer).lower().replace("→", "->")
    compact = compact.translate(str.maketrans("₀₁₂₃₄₅₆₇₈₉", "0123456789"))
    if not all(formula in compact for formula in ("ch4+2o2", "co2+2h2o")):
        return answer
    return re.sub(
        r"\b(?:eight|8) oxygen atoms on (?:each|both) sides?\b",
        "four oxygen atoms on each side",
        answer,
        flags=re.IGNORECASE,
    )


def verified_result_context(token):
    """Recompute a signed, recent lab result from the server's supported rules."""
    if not isinstance(token, str) or len(token) > 1000:
        return None
    try:
        payload = signing.loads(token, salt="omnilab-chat-result", max_age=3600)
    except signing.BadSignature:
        return None
    chemicals = payload.get("chemicals") if isinstance(payload, dict) else None
    if (not isinstance(chemicals, list) or len(chemicals) != 2
            or not all(isinstance(item, str) and len(item) <= 80 for item in chemicals)):
        return None
    reaction = get_reaction(chemicals)
    return validate_complete_reaction_response(reaction, chemicals)

def configured_keys():
    return {provider: os.getenv(config[2], "").strip().strip('"').strip("'") for provider, config in PROVIDERS.items()}

def available_models(keys):
    grouped = {"Qwen": [], "OpenAI OSS": [], "DeepSeek": []}
    for model_id, family, provider, label in MODELS:
        if keys.get(provider):
            grouped[family].append({"id": model_id, "label": label, "provider": PROVIDERS[provider][0]})
    return grouped

def provider_request(provider, key, path, payload=None):
    name, base, _ = PROVIDERS[provider]
    data = None if payload is None else json.dumps(payload).encode("utf-8")
    headers = {"Authorization": f"Bearer {key}", "Content-Type": "application/json", "User-Agent": "OmniLab/1.0"}
    if provider == "openrouter":
        headers.update({"HTTP-Referer": "https://omnilab.ink", "X-Title": "OmniLab"})
    req = urlrequest.Request(base + path, data=data, headers=headers, method="POST" if data is not None else "GET")
    try:
        with urlrequest.urlopen(req, timeout=15) as response:
            raw = response.read(MAX_RESPONSE_BYTES + 1)
    except error.HTTPError as exc:
        raw_error = exc.read(MAX_ERROR_BYTES + 1).decode("utf-8", errors="replace")
        try:
            details = json.loads(raw_error)
            provider_error = details.get("error", details) if isinstance(details, dict) else details
            message = str(provider_error.get("message", provider_error) if isinstance(provider_error, dict) else provider_error)
        except json.JSONDecodeError:
            message = raw_error
        for secret in (key, *configured_keys().values()):
            if secret:
                message = message.replace(secret, "[REDACTED]")
        message = re.sub(r"(?:gsk_|sk-or-)[A-Za-z0-9_-]+", "[REDACTED]", message)
        logger.warning("%s %s HTTP %s: %s", name, path, exc.code, " ".join(message.split())[:MAX_ERROR_BYTES] or "empty error response")
        raise
    except error.URLError as exc:
        reason = str(exc.reason)
        for secret in (key, *configured_keys().values()):
            if secret:
                reason = reason.replace(secret, "[REDACTED]")
        reason = re.sub(r"(?:gsk_|sk-or-)[A-Za-z0-9_-]+", "[REDACTED]", reason)
        logger.warning("%s %s connection error: %s", name, path, " ".join(reason.split())[:MAX_ERROR_BYTES])
        raise
    if len(raw) > MAX_RESPONSE_BYTES:
        raise ValueError("Provider response too large")
    return json.loads(raw)

def chat_models(request):
    if request.method != "GET":
        return JsonResponse({"message": "Only GET requests are accepted."}, status=405)
    keys = configured_keys()
    if not any(keys.values()):
        return JsonResponse({"message": "Chat is not configured yet."}, status=503)
    return JsonResponse({"models": available_models(keys)})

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
    keys = configured_keys()
    if not any(keys.values()):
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
    result_context = verified_result_context(body.get("result_token"))
    if (
        not isinstance(model, str)
        or not isinstance(question, str)
        or not question.strip()
        or len(question) > MAX_QUESTION
        or history is None
    ):
        return JsonResponse({"message": "Check the model and question."}, status=400)
    model_config = next((item for item in MODELS if item[0] == model), None)
    if not model_config or not keys[model_config[2]]:
        return JsonResponse({"message": "This model is unavailable. Choose another model."}, status=400)

    limit = MEMBER_DAILY_LIMIT if request.user.is_authenticated else GUEST_DAILY_LIMIT
    if daily_chat_count(request) > limit:
        daily_chat_count(request, -1)
        message = ("Daily chat limit reached. Try again tomorrow." if request.user.is_authenticated
                   else "Daily guest limit reached. Sign up to continue.")
        return JsonResponse({"message": message, "error_code": "daily_limit", "limit": limit}, status=429)

    # The SQLite counter is shared by all Gunicorn workers on this host.
    window = int(time.time()) // 600
    digest = hashlib.sha256(("chat:" + get_client_network_address(request)).encode()).hexdigest()
    if increment_reaction_request_count(digest, window) > 12:
        daily_chat_count(request, -1)
        return JsonResponse({"message": "Chat limit reached. Try again in ten minutes."}, status=429)
    try:
        provider = model_config[2]
        result = provider_request(provider, keys[provider], "/chat/completions", {
            "model": model,
            "messages": [
                {"role": "system", "content": CHAT_SYSTEM_PROMPT + " " + assistant_intro_instruction(history)},
                *([{"role": "system", "content": "Current supported virtual lab result: " + json.dumps(result_context, ensure_ascii=False) + ". Explain only these computed fields and their limits. The effect is qualitative; no amount was measured."}]
                  if result_context else []),
                *history,
                {"role": "user", "content": question.strip()},
            ],
            "max_completion_tokens": 512,
        })
        answer = result["choices"][0]["message"]["content"]
        if not isinstance(answer, str) or not answer.strip():
            raise ValueError("Empty provider answer")
    except error.HTTPError as exc:
        daily_chat_count(request, -1)
        if exc.code == 429:
            message = "This model is busy. Please try again soon or choose another model."
        elif exc.code in (401, 403):
            message = "This model is unavailable right now. Please choose another model."
        else:
            message = "Chat is temporarily unavailable. Please try again soon."
        alternatives = [candidate[0] for candidate in MODELS
                        if candidate[0] != model and keys[candidate[2]]]
        return JsonResponse({
            "message": message,
            "error_code": "provider_rate_limited" if exc.code == 429 else "provider_unavailable",
            "fallback_model": alternatives[0] if exc.code == 429 and alternatives else None,
        }, status=429 if exc.code == 429 else 503)
    except (error.URLError, ValueError, KeyError, IndexError, TypeError, json.JSONDecodeError) as exc:
        daily_chat_count(request, -1)
        logger.warning("%s chat unavailable: %s", PROVIDERS[model_config[2]][0], type(exc).__name__)
        return JsonResponse({"message": "Chat is temporarily unavailable. Please try again soon."}, status=503)
    answer = correct_assistant_identity(correct_methane_atom_count(answer.strip()))
    return JsonResponse({"answer": answer, "model": model})
