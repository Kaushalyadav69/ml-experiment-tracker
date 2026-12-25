"""Vercel runs this while building the site. It makes the secret that signs API keys,
so nobody has to create one by hand. The file it writes is never committed to Git."""
import secrets
from pathlib import Path

Path("mltrack/_secret.py").write_text(f'SECRET = "{secrets.token_hex(32)}"\n')
