"""The website's backend: accounts, saved experiments and the API for other apps.

handle() takes a plain Request and returns a Reply, so it can be tested without a web server.
"""
import hashlib
import json
import math
import re
import time
from dataclasses import dataclass, field

from . import accounts, db as database, gemini
from .report import _md, _md_table, final, goal_for, metric_names, num, pick_metric, rank

MAX_BYTES = 200_000
MAX_RUNS, MAX_FIELDS, MAX_STEPS = 50, 30, 1000
MAX_EXPERIMENTS, MAX_KEYS = 50, 10
COOKIE = "mlt_session"
# action: (how many, in how many seconds). A whole class can share one address, so those are higher.
LIMITS = {"signup": (60, 3600), "login": (10, 900), "login_address": (150, 900), "password": (10, 900),
          "rank": (60, 60), "document": (6, 60), "save": (60, 60)}


@dataclass
class Request:
    method: str
    route: str
    body: bytes = b""
    authorization: str = ""
    gemini_key: str = ""
    session: str = ""
    address: str = "-"
    same_site: bool = False  # did our own pages send this?


@dataclass
class Reply:
    status: int
    data: dict = field(default_factory=dict)
    session: str | None = None  # a new session token; "" means log out


class ApiError(Exception):
    def __init__(self, status, code, message):
        super().__init__(message)
        self.status, self.code, self.message = status, code, message


def limit(db, action, who):
    """Count this request. The count lives in the database, so every copy of the server shares it."""
    most, seconds = LIMITS[action]
    now = int(time.time())
    bucket = action + ":" + hashlib.sha256(who.encode()).hexdigest()[:32]
    row = db.one("INSERT INTO hits (bucket, count, resets) VALUES (?, 1, ?) ON CONFLICT (bucket) DO UPDATE SET "
                 "count = CASE WHEN hits.resets <= ? THEN 1 ELSE hits.count + 1 END, "
                 "resets = CASE WHEN hits.resets <= ? THEN excluded.resets ELSE hits.resets END "
                 "RETURNING count, resets", bucket, now + seconds, now, now)
    if row["count"] > most:
        minutes = max(1, math.ceil((row["resets"] - now) / 60))
        raise ApiError(429, "rate_limited", f"Too many tries. Wait {minutes} minute{'s' if minutes > 1 else ''} and try again.")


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


# ---------- accounts ----------

def _password(value, name="password"):
    if not isinstance(value, str) or not 8 <= len(value) <= 128:
        raise _bad(f"The {name} must be 8 to 128 characters long.")
    return value


def _person(user):
    return {"user": {"name": user["name"], "email": user["email"]}}


def signup(db, req, data):
    limit(db, "signup", req.address)
    name, email = _text(data.get("name"), "name", 60), accounts.clean_email(data.get("email"))
    if not email:
        raise _bad("Enter a valid email address.")
    hashed, user_id = accounts.hash_password(_password(data.get("password"))), accounts.new_id()
    made = db.run("INSERT INTO users (id, email, name, password, created) VALUES (?, ?, ?, ?, ?) "
                  "ON CONFLICT (email) DO NOTHING RETURNING id", user_id, email, name, hashed, int(time.time()))
    if not made:
        raise ApiError(409, "email_taken", "There is already an account with this email. Log in instead.")
    return Reply(201, _person({"name": name, "email": email}), accounts.start_session(db, user_id))


def login(db, req, data):
    email, password = accounts.clean_email(data.get("email")), data.get("password")
    limit(db, "login_address", req.address)
    limit(db, "login", f"{req.address} {email}")
    user = db.one("SELECT * FROM users WHERE email = ?", email) if email else None
    if not isinstance(password, str) or len(password) > 128 or \
            not accounts.password_matches(password, user and user["password"]):
        raise ApiError(401, "wrong_login", "The email or password is wrong.")
    return Reply(200, _person(user), accounts.start_session(db, user["id"]))


def logout(db, req, data):
    db.run("DELETE FROM sessions WHERE token_hash = ?", accounts.token_hash(req.session))
    return Reply(200, {}, "")


def _confirm(db, user, data):
    limit(db, "password", user["id"])
    given = data.get("password")
    if not isinstance(given, str) or len(given) > 128 or not accounts.password_matches(given, user["password"]):
        raise ApiError(403, "wrong_password", "That is not your current password.")


def change_password(db, user, data):
    _confirm(db, user, data)
    hashed = accounts.hash_password(_password(data.get("new_password"), "new password"))
    with db.together():  # changing the password logs out every other device
        db.run("UPDATE users SET password = ? WHERE id = ?", hashed, user["id"])
        db.run("DELETE FROM sessions WHERE user_id = ?", user["id"])
        token = accounts.start_session(db, user["id"])
    return Reply(200, {}, token)


def delete_account(db, user, data):
    _confirm(db, user, data)
    db.run("DELETE FROM users WHERE id = ?", user["id"])
    return Reply(200, {}, "")


# ---------- saved experiments ----------

def _experiment(db, user_id, experiment_id):
    row = db.one("SELECT * FROM experiments WHERE id = ? AND user_id = ?", experiment_id, user_id)
    if not row:
        raise ApiError(404, "not_found", "That experiment does not exist.")
    return row


def _load(db, experiment):
    rows = db.run("SELECT id, data, created FROM runs WHERE experiment_id = ? ORDER BY position", experiment["id"])
    return [{**json.loads(r["data"]), "id": r["id"], "created": r["created"]} for r in rows]


def _ranked(experiment, runs):
    """Rank saved runs with the same code the API uses."""
    if not any(r["metrics"] for r in runs):
        return None
    names = metric_names([{"metrics": r["metrics"]} for r in runs])
    metric = experiment["metric"] if experiment["metric"] in names else None
    return rank_runs({"experiment": experiment["name"], "metric": metric,
                      "runs": [{k: r[k] for k in ("name", "status", "params", "metrics", "notes")} for r in runs]})


def _changed(db, experiment):
    """Update the short summary shown on the dashboard, and mark the old explanation as out of date."""
    runs = _load(db, experiment)
    result, summary = _ranked(experiment, runs), {"runs": len(runs)}
    if result and result["best"]:
        top = result["ranking"][0]
        summary.update(best=top["name"], metric=result["metric"], value=top["final"][result["metric"]])
    db.run("UPDATE experiments SET summary = ?, explanation_old = 1, updated = ? WHERE id = ?",
           json.dumps(summary), int(time.time()), experiment["id"])


def _add_runs(db, experiment, data):
    runs = read_runs(data)
    if not all(r["metrics"] for r in runs):
        raise _bad("Every run needs at least one metric, such as accuracy.")
    row = db.one("SELECT COUNT(*) AS n, COALESCE(MAX(position), 0) AS last FROM runs WHERE experiment_id = ?",
                 experiment["id"])
    if row["n"] + len(runs) > MAX_RUNS:
        raise ApiError(409, "full", f"An experiment can hold {MAX_RUNS} runs. Delete some first.")
    for i, r in enumerate(runs, 1):
        r["metrics"] = {k: [v for _, v in points] for k, points in r["metrics"].items()}
        db.run("INSERT INTO runs (id, experiment_id, position, data, created) VALUES (?, ?, ?, ?, ?)",
               accounts.new_id(), experiment["id"], row["last"] + i,
               json.dumps({k: r[k] for k in ("name", "status", "params", "metrics", "notes")}), int(time.time()))
    _changed(db, experiment)


def _new_experiment(db, user_id, name):
    if db.one("SELECT COUNT(*) AS n FROM experiments WHERE user_id = ?", user_id)["n"] >= MAX_EXPERIMENTS:
        raise ApiError(409, "full", f"You can keep {MAX_EXPERIMENTS} experiments. Delete one first.")
    now, new = int(time.time()), accounts.new_id()
    made = db.run("INSERT INTO experiments (id, user_id, name, summary, created, updated) VALUES (?, ?, ?, ?, ?, ?) "
                  "ON CONFLICT (user_id, name) DO NOTHING RETURNING *", new, user_id, name, '{"runs": 0}', now, now)
    if not made:
        raise ApiError(409, "name_taken", "You already have an experiment with this name.")
    return made[0]


def list_experiments(db, user, data):
    rows = db.run("SELECT id, name, summary, updated FROM experiments WHERE user_id = ? ORDER BY updated DESC", user["id"])
    return Reply(200, {"experiments": [{**r, "summary": json.loads(r["summary"])} for r in rows]})


def create_experiment(db, user, data):
    name = _text(data.get("name"), "name", 80)
    with db.together():
        made = _new_experiment(db, user["id"], name)
        if data.get("runs"):
            _add_runs(db, made, data)
    return Reply(201, {"id": made["id"]})


def show_experiment(db, user, data, experiment_id):
    row = _experiment(db, user["id"], experiment_id)
    runs = _load(db, row)
    return Reply(200, {"id": row["id"], "name": row["name"], "updated": row["updated"], "runs": runs,
                       "result": _ranked(row, runs), "metrics": metric_names([{"metrics": r["metrics"]} for r in runs]),
                       "explanation": row["explanation"], "explained_by": row["explained_by"],
                       "explanation_old": bool(row["explanation_old"])})


def edit_experiment(db, user, data, experiment_id):
    row = _experiment(db, user["id"], experiment_id)
    names = metric_names([{"metrics": r["metrics"]} for r in _load(db, row)])
    if data.get("metric") not in names:
        raise _bad(f"metric must be one of: {', '.join(names) or 'none yet'}.")
    with db.together():
        db.run("UPDATE experiments SET metric = ? WHERE id = ?", data["metric"], row["id"])
        _changed(db, {**row, "metric": data["metric"]})
    return show_experiment(db, user, data, experiment_id)


def delete_experiment(db, user, data, experiment_id):
    _experiment(db, user["id"], experiment_id)
    db.run("DELETE FROM experiments WHERE id = ?", experiment_id)
    return Reply(200)


def add_runs(db, user, data, experiment_id):
    with db.together():
        _add_runs(db, _experiment(db, user["id"], experiment_id), data)
    return show_experiment(db, user, data, experiment_id)


def delete_run(db, user, data, experiment_id, run_id):
    row = _experiment(db, user["id"], experiment_id)
    with db.together():
        db.run("DELETE FROM runs WHERE id = ? AND experiment_id = ?", run_id, row["id"])
        _changed(db, row)
    return show_experiment(db, user, data, experiment_id)


def explain_experiment(db, user, data, experiment_id, gemini_key=""):
    row = _experiment(db, user["id"], experiment_id)
    runs = _load(db, row)
    if not _ranked(row, runs):
        raise _bad("Add a run first, so there is something to explain.")
    limit(db, "document", user["id"])
    result = document({"experiment": row["name"], "metric": _ranked(row, runs)["metric"],
                       "runs": [{k: r[k] for k in ("name", "status", "params", "metrics", "notes")} for r in runs]},
                      gemini_key)
    db.run("UPDATE experiments SET explanation = ?, explained_by = ?, explanation_old = 0 WHERE id = ?",
           result["explanation"], result["model"], row["id"])
    return show_experiment(db, user, data, experiment_id)


# ---------- API keys ----------

def list_keys(db, user, data):
    rows = db.run("SELECT id, name, hint, scopes, created, expires, last_used FROM api_keys "
                  "WHERE user_id = ? ORDER BY created DESC, id", user["id"])
    return Reply(200, {"keys": [{**r, "scopes": r["scopes"].split()} for r in rows]})


def create_key(db, user, data):
    name, scopes = _text(data.get("name"), "name", 60), data.get("scopes", list(accounts.SCOPES))
    if not isinstance(scopes, list) or not scopes or any(s not in accounts.SCOPES for s in scopes):
        raise _bad(f"scopes must be a list using: {', '.join(accounts.SCOPES)}.")
    if db.one("SELECT COUNT(*) AS n FROM api_keys WHERE user_id = ?", user["id"])["n"] >= MAX_KEYS:
        raise ApiError(409, "full", f"You can have {MAX_KEYS} keys. Delete one first.")
    return Reply(201, accounts.create_key(db, user["id"], name, list(dict.fromkeys(scopes))))


def delete_key(db, user, data, key_id):
    db.run("DELETE FROM api_keys WHERE id = ? AND user_id = ?", key_id, user["id"])
    return Reply(200)


# ---------- the API for other apps ----------

def save_runs(db, owner, data):
    """Add runs to the experiment with this name, creating it the first time."""
    name = _text(data.get("experiment"), "experiment", 80)
    with db.together():
        row = db.one("SELECT * FROM experiments WHERE user_id = ? AND name = ?", owner["user_id"], name) \
            or _new_experiment(db, owner["user_id"], name)
        _add_runs(db, row, data)
    return Reply(201, {"experiment": name, "id": row["id"], "saved": len(data["runs"])})


KEY_ROUTES = ("rank", "document", "runs")
ID = r"([0-9a-f]{16})"
PAGES = [  # what our own pages can ask for, once someone has logged in
    ("GET", "experiments", list_experiments), ("POST", "experiments", create_experiment),
    ("GET", f"experiments/{ID}", show_experiment), ("PATCH", f"experiments/{ID}", edit_experiment),
    ("DELETE", f"experiments/{ID}", delete_experiment), ("POST", f"experiments/{ID}/runs", add_runs),
    ("DELETE", f"experiments/{ID}/runs/{ID}", delete_run), ("POST", f"experiments/{ID}/explain", explain_experiment),
    ("GET", "keys", list_keys), ("POST", "keys", create_key), ("DELETE", f"keys/{ID}", delete_key),
    ("POST", "auth/password", change_password), ("DELETE", "auth/account", delete_account)]


def _read(body):
    if len(body) > MAX_BYTES:
        raise ApiError(413, "too_large", f"The request can be at most {MAX_BYTES:,} bytes.")
    try:
        data = json.loads(body or b"{}")
    except (ValueError, RecursionError):
        raise ApiError(400, "invalid_json", "The body must be valid JSON.") from None
    if not isinstance(data, dict):
        raise _bad("The body must be a JSON object.")
    if "\\u0000" in json.dumps(data):  # PostgreSQL cannot store this character
        raise _bad("Text cannot contain the null character.")
    return data


def _for_apps(db, req):
    if req.method != "POST":
        raise ApiError(405, "method_not_allowed", "Use POST.")
    owner = accounts.owner_of(db, req.authorization.removeprefix("Bearer ").strip())
    if not owner:
        raise ApiError(401, "invalid_key", "Send a working API key as: Authorization: Bearer mlt_...")
    action = "save" if req.route == "runs" else req.route
    if action not in owner["scopes"].split():
        raise ApiError(403, "missing_scope", f"This key does not have the '{action}' scope.")
    limit(db, action, owner["user_id"])
    data = _read(req.body)
    if action == "save":
        return save_runs(db, owner, data)
    return Reply(200, rank_runs(data) if action == "rank" else document(data, req.gemini_key))


def _for_pages(db, req):
    # Cookies are sent by the browser on its own, so make sure our own page asked for this.
    if req.method != "GET" and not req.same_site:
        raise ApiError(403, "wrong_site", "This can only be used from the website.")
    if req.route in ("auth/signup", "auth/login", "auth/logout") and req.method == "POST":
        return {"signup": signup, "login": login, "logout": logout}[req.route[5:]](db, req, _read(req.body))
    user = accounts.user_for(db, req.session)
    if req.route == "auth/me" and req.method == "GET":
        return Reply(200, _person(user) if user else {"user": None})
    methods = []
    for method, pattern, action in PAGES:
        match = re.fullmatch(pattern, req.route, re.ASCII)
        if not match:
            continue
        methods.append(method)
        if method == req.method:
            if not user:
                raise ApiError(401, "login_needed", "Log in first.")
            extra = {"gemini_key": req.gemini_key} if action is explain_experiment else {}
            return action(db, user, _read(req.body), *match.groups(), **extra)
    if methods:
        raise ApiError(405, "method_not_allowed", f"Use {' or '.join(methods)}.")
    raise ApiError(404, "not_found", "No such endpoint. See the API page for the list.")


def handle(req):
    """Answer one request."""
    try:
        with database.connect() as db:
            if req.route == "health":
                return Reply(200, {"status": "ok", "database": "postgresql" if db.postgres else "sqlite"})
            return (_for_apps if req.route in KEY_ROUTES else _for_pages)(db, req)
    except database.NoDatabase:
        return Reply(503, {"error": {"code": "no_database", "message": "The database is not connected yet."}})
    except ApiError as e:
        return Reply(e.status, {"error": {"code": e.code, "message": e.message}})
