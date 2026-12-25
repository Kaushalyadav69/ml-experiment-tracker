"""Accounts, log-in sessions and API keys.

Passwords are stored as scrypt hashes. Session tokens and API keys are long random strings, and only
their SHA-256 hash is stored, so a copy of the database does not let anyone log in.
"""
import hashlib
import hmac
import re
import secrets
import time

SESSION_LIFETIME = 7 * 24 * 3600
KEY_LIFETIME = 90 * 24 * 3600
SCOPES = ("rank", "document", "save")
COST = {"n": 2 ** 14, "r": 8, "p": 5}


def new_id():
    return secrets.token_hex(8)


def hash_password(password, salt=None):
    salt = salt or secrets.token_bytes(16)
    return salt.hex() + ":" + hashlib.scrypt(password.encode(), salt=salt, **COST).hex()


_NOBODY = hash_password("nobody")


def password_matches(password, stored):
    """Takes the same time when there is no such account, so timing does not reveal who has one."""
    salt = bytes.fromhex((stored or _NOBODY).split(":")[0])
    return hmac.compare_digest(hash_password(password, salt), stored or _NOBODY) and stored is not None


def token_hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


def clean_email(value):
    email = value.strip().lower() if isinstance(value, str) else ""
    return email if len(email) <= 254 and re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email) else None


def start_session(db, user_id):
    now, token = int(time.time()), secrets.token_urlsafe(32)
    db.run("DELETE FROM sessions WHERE expires < ?", now)
    db.run("INSERT INTO sessions (token_hash, user_id, expires) VALUES (?, ?, ?)",
           token_hash(token), user_id, now + SESSION_LIFETIME)
    return token


def user_for(db, token):
    if not token:
        return None
    return db.one("SELECT u.id, u.email, u.name, u.password FROM sessions s JOIN users u ON u.id = s.user_id "
                  "WHERE s.token_hash = ? AND s.expires > ?", token_hash(token), int(time.time()))


def create_key(db, user_id, name, scopes):
    now, key = int(time.time()), "mlt_" + secrets.token_urlsafe(32)
    row = {"id": new_id(), "name": name, "hint": key[:8] + "..." + key[-4:], "scopes": scopes,
           "created": now, "expires": now + KEY_LIFETIME, "last_used": None}
    db.run("INSERT INTO api_keys (id, user_id, name, key_hash, hint, scopes, created, expires) "
           "VALUES (?, ?, ?, ?, ?, ?, ?, ?)", row["id"], user_id, name, token_hash(key), row["hint"],
           " ".join(scopes), now, row["expires"])
    return {"key": key, **row}


def owner_of(db, key):
    """The API key's details, or None if it is wrong, expired or deleted."""
    now = int(time.time())
    row = db.one("SELECT * FROM api_keys WHERE key_hash = ? AND expires > ?", token_hash(key), now)
    if row:
        db.run("UPDATE api_keys SET last_used = ? WHERE id = ?", now, row["id"])
    return row
