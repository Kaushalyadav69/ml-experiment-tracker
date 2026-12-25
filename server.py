"""Runs the website and its API on your computer: python3 server.py

Build the pages first: cd web && npm install && npm run build
"""
import os
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from api.index import handler as Api

HERE = Path(__file__).parent
PAGES = HERE / "web" / "dist"


class Local(Api, SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path.startswith("/api/"):
            return Api._answer(self)
        # Addresses such as /login are drawn by JavaScript, so they all get the same page.
        path = Path(self.translate_path(self.path))
        if not path.is_file():
            self.path = "/index.html"
        SimpleHTTPRequestHandler.do_GET(self)

    def end_headers(self):
        if not self.path.startswith("/api/"):
            self.send_header("Cache-Control", "no-cache")  # always check for a newer file
        super().end_headers()


if (HERE / ".env").exists():
    for line in (HERE / ".env").read_text().splitlines():
        name, equals, value = line.partition("=")
        if equals and not name.startswith("#"):
            os.environ.setdefault(name.strip(), value.strip().strip("\"'"))

if __name__ == "__main__":
    port = int(os.environ.get("PORT", 8000))
    host = os.environ.get("HOST", "127.0.0.1")  # only this computer, unless HOST says otherwise
    print(f"Open http://localhost:{port}", flush=True)
    ThreadingHTTPServer((host, port), partial(Local, directory=str(PAGES))).serve_forever()
