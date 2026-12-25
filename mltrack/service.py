"""The web API: checks each request, ranks runs, and asks Gemini to document them.

handle() takes plain values and returns (status, data), so it can be tested without a server.
"""
import json
import math
import os
import time
from collections import defaultdict, deque

from . import gemini, keys
from .report import _md, _md_table, final, goal_for, metric_names, num, pick_metric, rank

MAX_BYTES = 200_000
MAX_RUNS, MAX_FIELDS, MAX_STEPS = 50, 30, 1000
LIMITS = {"keys": 5, "rank": 60, "document": 6}  # requests per minute
_recent = defaultdict(deque)


class ApiError(Exception):
    def __init__(self, status, code, message):
        super().__init__(message)
        self.status, self.code, self.message = status, code, message


def _limit(action, who):
    """Counts per server instance, so on Vercel this slows abuse but is not an exact limit."""
    now, seen = time.monotonic(), _recent[action, who]
    while seen and now - seen[0] > 60:
        seen.popleft()
    if len(seen) >= LIMITS[action]:
        raise ApiError(429, "rate_limited", f"Limit is {LIMITS[action]} requests a minute. Wait and try again.")
    seen.append(now)


def _bad(message):
    return ApiError(422, "invalid_input", message)


def _text(value, name, limit, default=None):
    if value is None and default is not None:
        return default
    if not isinstance(value, str) or not value.strip() or len(value) > limit:
        raise _bad(f"{name} must be text of 1 to {limit} characters.")
    return value.strip()


def _number(value, name):
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        raise _bad(f"{name} must contain only numbers.")
    return float(value)


def read_runs(data):
    """Turn the request's runs into the same shape the local tracker uses."""
    runs = data.get("runs")
    if not isinstance(runs, list) or not 1 <= len(runs) <= MAX_RUNS:
        raise _bad(f"runs must be a list of 1 to {MAX_RUNS} runs.")
    result = []
    for i, run in enumerate(runs, 1):
        if not isinstance(run, dict):
            raise _bad(f"runs[{i}] must be an object.")
        params, metrics = run.get("params", {}), run.get("metrics", {})
        for name, group in (("params", params), ("metrics", metrics)):
            if not isinstance(group, dict) or len(group) > MAX_FIELDS or any(len(k) > 60 for k in group):
                raise _bad(f"runs[{i}].{name} must be an object with up to {MAX_FIELDS} short names.")
        for k, v in params.items():
            if not isinstance(v, (str, int, float, bool, type(None))) or len(str(v)) > 200:
                raise _bad(f"runs[{i}].params.{k} must be one short value.")
        points = {}
        for k, v in metrics.items():
            values = v if isinstance(v, list) else [v]
            if not 1 <= len(values) <= MAX_STEPS:
                raise _bad(f"runs[{i}].metrics.{k} needs 1 to {MAX_STEPS} numbers.")
            points[k] = [(s, _number(x, f"runs[{i}].metrics.{k}")) for s, x in enumerate(values, 1)]
        status = run.get("status", "finished")
        if status not in ("finished", "failed", "running"):
            raise _bad(f"runs[{i}].status must be finished, failed or running.")
        result.append({"id": i, "name": _text(run.get("name"), f"runs[{i}].name", 80, f"run-{i}"),
                       "status": status, "params": params, "metrics": points,
                       "notes": _text(run.get("notes"), f"runs[{i}].notes", 500, "-")})
    return result


def rank_runs(data):
    runs = read_runs(data)
    names = metric_names(runs)
    if not names:
        raise _bad("At least one run needs a metric.")
    metric = data.get("metric") or pick_metric(runs)
    if metric not in names:
        raise _bad(f"metric must be one of: {', '.join(names)}.")
    goal = data.get("goal") or goal_for(metric)
    if goal not in ("min", "max"):
        raise _bad("goal must be min or max.")
    ranked = rank(runs, metric, goal)
    order = ranked + [r for r in runs if r not in ranked]
    return {
        "experiment": _text(data.get("experiment"), "experiment", 80),
        "metric": metric, "goal": goal, "best": ranked[0]["name"] if ranked else None,
        "ranking": [{"rank": n if r in ranked else None, "name": r["name"], "status": r["status"],
                     "params": r["params"], "final": {k: final(r, k) for k in r["metrics"]},
                     "first": {k: v[0][1] for k, v in r["metrics"].items()},
                     "steps": max((len(v) for v in r["metrics"].values()), default=0),
                     "notes": r["notes"]} for n, r in enumerate(order, 1)],
    }


def document(data, gemini_key=""):
    result = rank_runs(data)
    try:
        text, model = gemini.explain(result, gemini_key)
    except gemini.GeminiError as e:
        raise ApiError(e.status, e.code, str(e)) from None
    rows, params, metrics = result["ranking"], {}, {}
    for r in rows:
        params.update(dict.fromkeys(r["params"]))
        metrics.update(dict.fromkeys(r["final"]))
    table = _md_table(["Rank", "Run", "Status", *params, *metrics],
                      [[str(r["rank"] or "-"), r["name"], r["status"],
                        *(num(r["params"].get(p)) for p in params),
                        *(num(r["final"].get(m)) for m in metrics)] for r in rows])
    result.update(explanation=text, model=model, markdown="\n\n".join([
        f"# {_md(result['experiment'])}", text, "## Results", table,
        f"The explanation was written by {model}. The results table was calculated by code."]) + "\n")
    return result


def create_key(data, address, secret):
    _limit("keys", address)
    scopes = data.get("scopes", list(keys.SCOPES))
    if not isinstance(scopes, list) or not scopes or any(s not in keys.SCOPES for s in scopes):
        raise _bad(f"scopes must be a list using: {', '.join(keys.SCOPES)}.")
    key, details = keys.create(_text(data.get("name"), "name", 60), dict.fromkeys(scopes), secret)
    return {"key": key, **details}


ROUTES = ("rank", "document")


def signing_secret():
    """The secret made while building the site (make_secret.py), unless API_KEY_SECRET replaces it."""
    if os.environ.get("API_KEY_SECRET"):
        return os.environ["API_KEY_SECRET"]
    try:
        from ._secret import SECRET
        return SECRET
    except ImportError:
        return ""


def handle(method, route, authorization="", body=b"", address="-", gemini_key=""):
    """Answer one request. Returns (HTTP status, JSON-ready data)."""
    try:
        if route == "health":
            if method != "GET":
                raise ApiError(405, "method_not_allowed", "Use GET.")
            return 200, {"status": "ok", "keys_ready": len(signing_secret()) >= 32}
        if route != "keys" and route not in ROUTES:
            raise ApiError(404, "not_found", "No such endpoint. See /api.html for the list.")
        if method != "POST":
            raise ApiError(405, "method_not_allowed", "Use POST.")
        secret = signing_secret()
        if len(secret) < 32:
            raise ApiError(503, "not_configured", "The site was built without its signing secret. Run make_secret.py, then deploy again.")
        if route != "keys":  # check who is asking before reading what they sent
            try:
                owner = keys.verify(authorization.removeprefix("Bearer ").strip(), secret,
                                    os.environ.get("REVOKED_KEY_IDS", "").replace(" ", "").split(","))
            except keys.InvalidKey as e:
                raise ApiError(401, "invalid_key", str(e)) from None
            if route not in owner["scopes"]:
                raise ApiError(403, "missing_scope", f"This key does not have the '{route}' scope.")
            _limit(route, owner["id"])
        if len(body) > MAX_BYTES:
            raise ApiError(413, "too_large", f"The request can be at most {MAX_BYTES:,} bytes.")
        try:
            data = json.loads(body)
        except (ValueError, RecursionError):
            raise ApiError(400, "invalid_json", "The body must be valid JSON.") from None
        if not isinstance(data, dict):
            raise _bad("The body must be a JSON object.")
        if route == "keys":
            return 201, create_key(data, address, secret)
        return 200, rank_runs(data) if route == "rank" else document(data, gemini_key)
    except ApiError as e:
        return e.status, {"error": {"code": e.code, "message": e.message}}
