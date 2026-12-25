"""Vercel entry point. Every /api/v1/... request arrives here (see vercel.json)."""
import json
import sys
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from mltrack.service import MAX_BYTES, handle  # noqa: E402


class handler(BaseHTTPRequestHandler):
    def _answer(self):
        url = urlsplit(self.path)
        route = parse_qs(url.query).get("route", [url.path.removeprefix("/api/v1")])[0].strip("/")
        try:
            size = max(0, int(self.headers.get("Content-Length") or 0))
        except ValueError:
            size = 0
        body = self.rfile.read(min(size, MAX_BYTES + 1))
        address = (self.headers.get("x-forwarded-for") or self.client_address[0]).split(",")[0].strip()
        status, data = handle(self.command, route, self.headers.get("Authorization") or "", body, address,
                              self.headers.get("X-Gemini-Key") or "")
        self._send(status, json.dumps(data).encode())

    def _send(self, status, payload=b""):
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
        # Other websites may call this API; it uses keys, never cookies.
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type, X-Gemini-Key")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.end_headers()
        self.wfile.write(payload)

    do_GET = do_POST = do_PUT = do_PATCH = do_DELETE = _answer

    def do_OPTIONS(self):
        self._send(204)
