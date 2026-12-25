"""Vercel entry point. Every /api/v1/... request arrives here (see vercel.json)."""
import json
import sys
import traceback
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from mltrack.accounts import SESSION_LIFETIME  # noqa: E402
from mltrack.service import COOKIE, KEY_ROUTES, MAX_BYTES, Reply, Request, handle  # noqa: E402


class handler(BaseHTTPRequestHandler):
    def _answer(self):
        url, head = urlsplit(self.path), self.headers
        route = parse_qs(url.query).get("route", [url.path.removeprefix("/api/v1")])[0].strip("/")
        try:
            size = max(0, int(head.get("Content-Length") or 0))
        except ValueError:
            size = 0
        cookies = dict(c.strip().partition("=")[::2] for c in (head.get("Cookie") or "").split(";"))
        host = head.get("x-forwarded-host") or head.get("Host")
        try:
            reply = handle(Request(
                self.command, route, self.rfile.read(min(size, MAX_BYTES + 1)),
                authorization=head.get("Authorization") or "", gemini_key=head.get("X-Gemini-Key") or "",
                session=cookies.get(COOKIE, ""),
                address=(head.get("x-forwarded-for") or self.client_address[0]).split(",")[0].strip(),
                same_site=urlsplit(head.get("Origin") or "").netloc == host))
        except Exception:
            traceback.print_exc()  # the details go to the server log, never to the visitor
            reply = Reply(500, {"error": {"code": "server_error", "message": "Something broke on our side. Try again."}})
        self._send(reply, route)

    def _send(self, reply, route):
        payload = b"" if reply.status == 204 else json.dumps(reply.data).encode()
        self.send_response(reply.status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
        if reply.session is not None:
            secure = "; Secure" if self.headers.get("x-forwarded-proto") == "https" else ""
            age = SESSION_LIFETIME if reply.session else 0
            self.send_header("Set-Cookie", f"{COOKIE}={reply.session}; Path=/; Max-Age={age}; HttpOnly; SameSite=Lax{secure}")
        if route in KEY_ROUTES:  # other websites may call these; they use keys, never cookies
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type, X-Gemini-Key")
            self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
        self.end_headers()
        self.wfile.write(payload)

    do_GET = do_POST = do_PUT = do_PATCH = do_DELETE = _answer

    def do_OPTIONS(self):
        url = urlsplit(self.path)
        self._send(Reply(204), parse_qs(url.query).get("route", [url.path.removeprefix("/api/v1")])[0].strip("/"))
