"""API keys that carry their own signed details, so no key database is needed.

Format: mlt_<details>.<signature>
The details (id, owner, scopes, expiry) are readable but cannot be changed:
any edit breaks the HMAC-SHA256 signature made with API_KEY_SECRET.
"""
import base64
import binascii
import hashlib
import hmac
import json
import secrets
import time

SCOPES = ("rank", "document")
LIFETIME = 30 * 24 * 3600


class InvalidKey(Exception):
    """The key is missing, malformed, changed, expired or revoked."""


def _sign(body, secret):
    digest = hmac.new(secret.encode(), body.encode(), hashlib.sha256).digest()
    return base64.urlsafe_b64encode(digest).decode().rstrip("=")


def create(owner, scopes, secret, now=None):
    details = {"id": secrets.token_hex(6), "owner": owner, "scopes": list(scopes),
               "expires": int((now or time.time()) + LIFETIME)}
    raw = json.dumps(details, separators=(",", ":")).encode()
    body = base64.urlsafe_b64encode(raw).decode().rstrip("=")
    return f"mlt_{body}.{_sign(body, secret)}", details


def verify(key, secret, revoked=(), now=None):
    body, dot, signature = (key or "").removeprefix("mlt_").partition(".")
    if not (key or "").startswith("mlt_") or not dot:
        raise InvalidKey("Send your API key as: Authorization: Bearer mlt_...")
    if not hmac.compare_digest(signature.encode(), _sign(body, secret).encode()):
        raise InvalidKey("This API key is not valid.")
    try:
        details = json.loads(base64.urlsafe_b64decode(body + "=" * (-len(body) % 4)))
    except (binascii.Error, ValueError):
        raise InvalidKey("This API key is not valid.") from None
    if details["expires"] < (now or time.time()):
        raise InvalidKey("This API key has expired. Create a new one.")
    if details["id"] in revoked:
        raise InvalidKey("This API key has been revoked.")
    return details
