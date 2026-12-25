"""Runs the website and the API on your computer: python3 server.py"""
import os
import secrets
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from api.index import handler as Api

HERE = Path(__file__).parent


class Local(Api, SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path.startswith("/api/"):
            Api._answer(self)
        else:
            SimpleHTTPRequestHandler.do_GET(self)


if (HERE / ".env").exists():
    for line in (HERE / ".env").read_text().splitlines():
        name, equals, value = line.partition("=")
        if equals and not name.startswith("#"):
            os.environ.setdefault(name.strip(), value.strip().strip("\"'"))

if __name__ == "__main__":
    os.environ.setdefault("API_KEY_SECRET", secrets.token_hex(32))  # keys last until you stop the server
    port = int(os.environ.get("PORT", 8000))
    print(f"Open http://localhost:{port}")
    ThreadingHTTPServer(("127.0.0.1", port), partial(Local, directory=str(HERE / "public"))).serve_forever()
