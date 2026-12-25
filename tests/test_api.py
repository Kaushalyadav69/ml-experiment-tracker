import io
import json
import os
import tempfile
import unittest
import urllib.error
from unittest import mock

from mltrack import db, gemini, service

GEMINI = "test-gemini-key-1234567890"
RUNS = [{"name": "a", "params": {"lr": 0.1}, "metrics": {"loss": [0.9, 0.5], "accuracy": 0.8}},
        {"name": "b", "params": {"lr": 1}, "metrics": {"loss": [0.8, 0.3], "accuracy": 0.9}}]
DATA = {"experiment": "demo", "runs": RUNS}
# Set TEST_DATABASE_URL to run every test against PostgreSQL instead of SQLite.
POSTGRES = os.environ.get("TEST_DATABASE_URL", "")


def gemini_says(text):
    reply = {"candidates": [{"content": {"parts": [{"text": text}]}}]}
    return mock.patch("urllib.request.urlopen", side_effect=lambda *a, **k: io.BytesIO(json.dumps(reply).encode()))


class Case(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        env = mock.patch.dict(os.environ, {"DATABASE_URL": POSTGRES, "POSTGRES_URL": "", "VERCEL": "", "GEMINI_MODEL": "",
                                           "MLTRACK_SITE_DB": os.path.join(folder.name, "site.db")})
        env.start()
        self.addCleanup(env.stop)
        with db.connect() as d:
            for table in ("hits", "users"):
                d.run(f"DELETE FROM {table}")
        self.session = ""

    def call(self, method, route, data=None, **extra):
        body = data if isinstance(data, bytes) else json.dumps(data or {}).encode()
        reply = service.handle(service.Request(method, route, body, **{"session": self.session, "same_site": True, **extra}))
        if reply.session is not None:
            self.session = reply.session
        return reply

    def code(self, *a, **k):
        reply = self.call(*a, **k)
        return reply.status, reply.data["error"]["code"]

    def join(self, email="kim@example.com"):
        self.session = ""
        self.assertEqual(self.call("POST", "auth/signup", {"name": "Kim", "email": email, "password": "correct horse"}).status, 201)

    def new(self, name="first", runs=RUNS):
        return self.call("POST", "experiments", {"name": name, "runs": runs}).data["id"]

    def key(self, *scopes):
        return "Bearer " + self.call("POST", "keys", {"name": "app", "scopes": list(scopes)}).data["key"]


class AccountTests(Case):
    def test_sign_up_log_out_and_log_in(self):
        self.join()
        self.assertEqual(self.call("GET", "auth/me").data["user"], {"name": "Kim", "email": "kim@example.com"})
        old = self.session
        self.call("POST", "auth/logout")
        self.assertIsNone(self.call("GET", "auth/me", session=old).data["user"])
        self.assertEqual(self.call("POST", "auth/login", {"email": " KIM@example.com", "password": "correct horse"}).status, 200)
        self.assertEqual(self.call("GET", "auth/me").data["user"]["name"], "Kim")

    def test_wrong_details_are_refused(self):
        self.join()
        self.assertEqual(self.code("POST", "auth/signup", {"name": "K", "email": "KIM@example.com", "password": "12345678"}), (409, "email_taken"))
        for bad in ({}, {"name": "K", "email": "nope", "password": "12345678"}, {"name": "K", "email": "a@b.co", "password": "short"},
                    {"name": "a\0b", "email": "a@b.co", "password": "12345678"}):
            self.assertEqual(self.code("POST", "auth/signup", bad), (422, "invalid_input"), bad)
        for bad in ({}, {"email": "kim@example.com", "password": "wrong"}, {"email": "no@example.com", "password": "correct horse"},
                    {"email": ["x"], "password": 5}):
            self.assertEqual(self.code("POST", "auth/login", bad), (401, "wrong_login"), bad)

    def test_guessing_passwords_is_slowed_down(self):
        self.join()
        for _ in range(service.LIMITS["login"][0]):
            self.code("POST", "auth/login", {"email": "kim@example.com", "password": "guess"})
        self.assertEqual(self.code("POST", "auth/login", {"email": "kim@example.com", "password": "correct horse"}), (429, "rate_limited"))

    def test_nothing_secret_is_stored_as_it_is(self):
        self.join()
        key = self.key("rank").removeprefix("Bearer ")
        with db.connect() as d:
            stored = json.dumps([d.run(f"SELECT * FROM {t}") for t in ("users", "sessions", "api_keys")])
        for secret in ("correct horse", self.session, key):
            self.assertNotIn(secret, stored)

    def test_changing_the_password_logs_out_other_devices(self):
        self.join()
        other = self.session
        self.assertEqual(self.code("POST", "auth/password", {"password": "nope", "new_password": "a new password"}), (403, "wrong_password"))
        self.assertEqual(self.call("POST", "auth/password", {"password": "correct horse", "new_password": "a new password"}).status, 200)
        self.assertIsNone(self.call("GET", "auth/me", session=other).data["user"])
        self.assertIsNotNone(self.call("GET", "auth/me").data["user"])

    def test_deleting_an_account_removes_everything(self):
        self.join()
        self.new()
        self.key("rank")
        self.assertEqual(self.call("DELETE", "auth/account", {"password": "correct horse"}).status, 200)
        with db.connect() as d:
            for table in ("users", "sessions", "experiments", "runs", "api_keys"):
                self.assertEqual(d.run(f"SELECT * FROM {table}"), [], table)

    def test_other_websites_cannot_use_the_session(self):
        self.join()
        self.assertEqual(self.code("POST", "experiments", {"name": "x"}, same_site=False), (403, "wrong_site"))


class ExperimentTests(Case):
    def setUp(self):
        super().setUp()
        self.join()

    def test_save_rank_and_delete(self):
        made = self.new()
        listed = self.call("GET", "experiments").data["experiments"][0]
        self.assertEqual(listed["summary"], {"runs": 2, "best": "b", "metric": "accuracy", "value": 0.9})
        shown = self.call("PATCH", f"experiments/{made}", {"metric": "loss"}).data
        self.assertEqual((shown["result"]["metric"], shown["result"]["goal"], shown["result"]["best"]), ("loss", "min", "b"))
        best = next(r["id"] for r in shown["runs"] if r["name"] == "b")
        self.assertEqual(self.call("DELETE", f"experiments/{made}/runs/{best}").data["result"]["best"], "a")
        self.assertEqual(self.call("DELETE", f"experiments/{made}").status, 200)
        self.assertEqual(self.code("GET", f"experiments/{made}"), (404, "not_found"))

    def test_people_only_see_their_own_work(self):
        made = self.new()
        run = self.call("GET", f"experiments/{made}").data["runs"][0]["id"]
        self.call("POST", "keys", {"name": "app"})
        key = self.call("GET", "keys").data["keys"][0]["id"]
        first = self.session
        self.join("lee@example.com")
        for method, route, data in (("GET", "", {}), ("PATCH", "", {"metric": "loss"}), ("DELETE", "", {}), ("POST", "/runs", {"runs": RUNS}),
                                    ("DELETE", f"/runs/{run}", {}), ("POST", "/explain", {})):
            self.assertEqual(self.code(method, f"experiments/{made}{route}", data), (404, "not_found"), (method, route))
        self.call("DELETE", f"keys/{key}")
        self.assertEqual(self.call("GET", "experiments").data["experiments"], [])
        self.session = first
        self.assertEqual(len(self.call("GET", f"experiments/{made}").data["runs"]), 2)
        self.assertEqual(len(self.call("GET", "keys").data["keys"]), 1)

    def test_login_is_needed(self):
        for method, route in (("GET", "experiments"), ("GET", "keys"), ("POST", "keys"), ("DELETE", "auth/account")):
            self.assertEqual(self.code(method, route, session=""), (401, "login_needed"))

    def test_limits_and_bad_input(self):
        made = self.new()
        self.assertEqual(self.code("POST", "experiments", {"name": "first"}), (409, "name_taken"))
        self.assertEqual(self.code("POST", f"experiments/{made}/runs", {"runs": RUNS * 25}), (409, "full"))
        self.assertEqual(self.code("POST", f"experiments/{made}/runs", {"runs": [{"name": "x"}]}), (422, "invalid_input"))
        self.assertEqual(self.code("POST", "experiments", {"name": "half", "runs": [{"name": "x"}]}), (422, "invalid_input"))
        self.assertEqual(len(self.call("GET", "experiments").data["experiments"]), 1)  # nothing half saved
        self.assertEqual(self.code("PUT", "experiments"), (405, "method_not_allowed"))
        self.assertEqual(self.code("GET", "nothing"), (404, "not_found"))

    def test_explanation_is_saved_and_marked_old_after_a_change(self):
        made = self.new()
        with gemini_says("## What was tested\nTwo."):
            shown = self.call("POST", f"experiments/{made}/explain", gemini_key=GEMINI).data
        self.assertIn("Two.", shown["explanation"])
        self.assertFalse(shown["explanation_old"])
        self.assertTrue(self.call("POST", f"experiments/{made}/runs", {"runs": RUNS[:1]}).data["explanation_old"])


class ApiTests(Case):
    def setUp(self):
        super().setUp()
        self.join()
        self.auth = self.key("rank", "document", "save")
        self.session = ""

    def app(self, route, data=DATA, auth=None, **k):  # another app: a key, no cookie, not our site
        return self.call("POST", route, data, authorization=self.auth if auth is None else auth, same_site=False, **k)

    def refused(self, *a, **k):
        reply = self.app(*a, **k)
        return reply.status, reply.data["error"]["code"]

    def test_keys(self):
        self.assertEqual(self.app("rank").data["best"], "b")
        for bad in ("", "Bearer nonsense", self.auth + "x", "Bearer mlt_é"):
            self.assertEqual(self.refused("rank", auth=bad), (401, "invalid_key"))
        self.call("POST", "auth/login", {"email": "kim@example.com", "password": "correct horse"})
        small = self.key("rank")
        self.assertEqual(self.refused("runs", auth=small), (403, "missing_scope"))
        for k in self.call("GET", "keys").data["keys"]:
            self.call("DELETE", f"keys/{k['id']}")
        self.assertEqual(self.refused("rank"), (401, "invalid_key"))

    def test_runs_are_saved_to_the_account(self):
        self.assertEqual(self.app("runs").data["saved"], 2)
        self.app("runs")
        self.call("POST", "auth/login", {"email": "kim@example.com", "password": "correct horse"})
        self.assertEqual(self.call("GET", "experiments").data["experiments"][0]["summary"]["runs"], 4)

    def test_bad_input_gets_clear_errors(self):
        self.assertEqual(self.refused("rank", b"{"), (400, "invalid_json"))
        self.assertEqual(self.refused("rank", b"x" * 200_001), (413, "too_large"))
        for bad in ({}, {"experiment": "x", "runs": []}, {"experiment": "x", "runs": [3]},
                    {**DATA, "metric": "nope"}, {**DATA, "metric": ["a"]}, {**DATA, "experiment": 5},
                    {"experiment": "x", "runs": [{"metrics": {"loss": "low"}}]}, {"experiment": "x", "runs": [{"metrics": {}}]}):
            self.assertEqual(self.refused("rank", bad), (422, "invalid_input"), bad)
        self.assertEqual(self.refused("rank", b'{"experiment":"x","runs":[{"metrics":{"a":NaN}}]}'), (422, "invalid_input"))
        self.assertEqual(self.refused("rank", b"[]"), (422, "invalid_input"))

    def test_rate_limit(self):
        with mock.patch.dict(service.LIMITS, {"rank": (2, 60)}):
            self.app("rank"), self.app("rank")
            self.assertEqual(self.refused("rank"), (429, "rate_limited"))

    def test_document_sends_facts_to_gemini_and_adds_our_own_table(self):
        with gemini_says("## What was tested\nTwo.") as sent:
            data = self.app("document", gemini_key=GEMINI).data
        request = sent.call_args.args[0]
        self.assertIn(gemini.DEFAULT_MODEL, request.full_url)
        self.assertNotIn(GEMINI, request.full_url)
        self.assertEqual(request.get_header("X-goog-api-key"), GEMINI)
        self.assertIn("| 1 | b | finished | 1 | 0.3 | 0.9 |", data["markdown"])

    def test_gemini_problems_are_explained_without_leaking_the_key(self):
        def http(code):
            return urllib.error.HTTPError("u", code, "", {}, None)
        with mock.patch.dict(service.LIMITS, {"document": (99, 60)}):
            for effect, wanted in ((http(400), (400, "gemini_key_rejected")), (http(403), (400, "gemini_key_rejected")),
                                   (http(429), (429, "gemini_limit")), (http(500), (503, "ai_unavailable")),
                                   (TimeoutError(), (503, "ai_unavailable")), ([io.BytesIO(b"{}")], (503, "ai_unavailable"))):
                with mock.patch("urllib.request.urlopen", side_effect=effect):
                    reply = self.app("document", gemini_key=GEMINI)
                self.assertEqual((reply.status, reply.data["error"]["code"]), wanted)
                self.assertNotIn(GEMINI, json.dumps(reply.data))
            for bad in ("", "short", "x" * 30 + "\n", "é" * 30):
                self.assertEqual(self.refused("document", gemini_key=bad), (400, "gemini_key_needed"))

    def test_missing_database_is_reported(self):
        with mock.patch.dict(os.environ, {"DATABASE_URL": "", "VERCEL": "1"}):
            self.assertEqual(self.code("GET", "auth/me"), (503, "no_database"))


if __name__ == "__main__":
    unittest.main()
