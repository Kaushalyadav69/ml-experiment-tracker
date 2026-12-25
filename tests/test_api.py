import io
import json
import os
import time
import unittest
import urllib.error
from unittest import mock

from mltrack import gemini, keys, service

SECRET = "s" * 40
GEMINI = "test-gemini-key-1234567890"
ENV = {"API_KEY_SECRET": SECRET, "GEMINI_MODEL": "", "REVOKED_KEY_IDS": ""}
DATA = {"experiment": "demo", "runs": [
    {"name": "a", "params": {"lr": 0.1}, "metrics": {"loss": [0.9, 0.5], "accuracy": 0.8}},
    {"name": "b", "params": {"lr": 1}, "metrics": {"loss": [0.8, 0.3], "accuracy": 0.9}}]}


class ApiTests(unittest.TestCase):
    def setUp(self):
        service._recent.clear()
        env = mock.patch.dict(os.environ, ENV)
        env.start()
        self.addCleanup(env.stop)
        self.key, self.details = keys.create("tester", ["rank", "document"], SECRET)

    def call(self, route, data=DATA, key=None, method="POST", gemini_key=GEMINI):
        body = data if isinstance(data, bytes) else json.dumps(data).encode()
        return service.handle(method, route, f"Bearer {self.key if key is None else key}", body, "-", gemini_key)

    def code(self, *a, **k):
        status, data = self.call(*a, **k)
        return status, data["error"]["code"]

    def test_create_key_then_use_it(self):
        status, made = self.call("keys", {"name": "my app", "scopes": ["rank"]}, key="")
        self.assertEqual(status, 201)
        self.assertEqual(self.call("rank", key=made["key"])[0], 200)
        self.assertEqual(self.code("document", key=made["key"]), (403, "missing_scope"))

    def test_bad_keys_are_refused(self):
        body, _, signature = self.key.partition(".")
        forged, _ = keys.create("x", ["rank"], "another secret" * 4)
        old, _ = keys.create("x", ["rank"], SECRET, now=time.time() - keys.LIFETIME - 1)
        for bad in ("", "nonsense", body, body[:-2] + "AA." + signature, forged, old, "mlt_é.é"):
            self.assertEqual(self.code("rank", key=bad), (401, "invalid_key"), bad)
        os.environ["REVOKED_KEY_IDS"] = "abc, " + self.details["id"]
        self.assertEqual(self.code("rank"), (401, "invalid_key"))

    def test_rank(self):
        _, data = self.call("rank")
        self.assertEqual((data["best"], data["metric"], data["goal"]), ("b", "accuracy", "max"))
        _, data = self.call("rank", {**DATA, "metric": "loss"})
        self.assertEqual((data["best"], data["goal"]), ("b", "min"))

    def test_bad_input_gets_clear_errors(self):
        self.assertEqual(self.code("rank", b"{"), (400, "invalid_json"))
        self.assertEqual(self.code("rank", b"x" * 200_001), (413, "too_large"))
        for bad in ([], {}, {"experiment": "x", "runs": []}, {"experiment": "x", "runs": [3]},
                    {**DATA, "metric": "nope"}, {**DATA, "metric": ["a"]}, {**DATA, "experiment": 5},
                    {"experiment": "x", "runs": [{"metrics": {"loss": "low"}}]},
                    {"experiment": "x", "runs": [{"metrics": {}}]}):
            self.assertEqual(self.code("rank", bad), (422, "invalid_input"), bad)
        self.assertEqual(self.code("rank", b'{"experiment":"x","runs":[{"metrics":{"a":NaN}}]}'), (422, "invalid_input"))
        self.assertEqual(self.code("rank", method="GET"), (405, "method_not_allowed"))
        self.assertEqual(self.code("other"), (404, "not_found"))

    def test_rate_limit(self):
        for _ in range(service.LIMITS["rank"]):
            self.assertEqual(self.call("rank")[0], 200)
        self.assertEqual(self.code("rank"), (429, "rate_limited"))

    def test_document_sends_facts_to_gemini_and_adds_our_own_table(self):
        reply = io.BytesIO(json.dumps({"candidates": [{"content": {"parts": [{"text": "## What was tested\nTwo."}]}}]}).encode())
        with mock.patch("urllib.request.urlopen", return_value=reply) as sent:
            status, data = self.call("document")
        self.assertEqual(status, 200)
        request = sent.call_args.args[0]
        self.assertIn(gemini.DEFAULT_MODEL, request.full_url)
        self.assertNotIn(GEMINI, request.full_url)
        self.assertEqual(request.get_header("X-goog-api-key"), GEMINI)
        self.assertIn("What was tested", data["markdown"])
        self.assertIn("| 1 | b | finished | 1 | 0.3 | 0.9 |", data["markdown"])

    def test_gemini_problems_are_explained_without_leaking_the_key(self):
        def http(code):
            return urllib.error.HTTPError("u", code, "", {}, None)
        for effect, wanted in ((http(400), (400, "gemini_key_rejected")), (http(403), (400, "gemini_key_rejected")),
                               (http(429), (429, "gemini_limit")), (http(500), (503, "ai_unavailable")),
                               (TimeoutError(), (503, "ai_unavailable")), ([io.BytesIO(b"{}")], (503, "ai_unavailable"))):
            service._recent.clear()
            with mock.patch("urllib.request.urlopen", side_effect=effect):
                status, data = self.call("document")
            self.assertEqual((status, data["error"]["code"]), wanted)
            self.assertNotIn(GEMINI, json.dumps(data))

    def test_caller_must_bring_a_gemini_key(self):
        for bad in ("", "short", "x" * 30 + "\n", "é" * 30):
            self.assertEqual(self.code("document", gemini_key=bad), (400, "gemini_key_needed"))

    def test_missing_setup_is_reported(self):
        os.environ["API_KEY_SECRET"] = ""
        patch = mock.patch.dict("sys.modules", {"mltrack._secret": None})
        patch.start()
        self.addCleanup(patch.stop)
        self.assertEqual(self.code("rank"), (503, "not_configured"))
        self.assertEqual(self.call("health", method="GET")[1]["keys_ready"], False)


if __name__ == "__main__":
    unittest.main()
