"""Records runs in one local SQLite file."""
import hashlib
import json
import os
import platform
import sqlite3
import subprocess
import sys
import time
from contextlib import closing
from pathlib import Path

DEFAULT_DB = "mltrack.db"

SCHEMA = """
CREATE TABLE IF NOT EXISTS runs (
    id INTEGER PRIMARY KEY,
    experiment TEXT NOT NULL,
    name TEXT NOT NULL,
    status TEXT NOT NULL,
    started REAL NOT NULL,
    ended REAL,
    params TEXT NOT NULL,
    notes TEXT NOT NULL,
    env TEXT NOT NULL,
    error TEXT
);
CREATE TABLE IF NOT EXISTS metrics (
    run_id INTEGER NOT NULL REFERENCES runs(id),
    step INTEGER NOT NULL,
    key TEXT NOT NULL,
    value REAL,              -- NULL means NaN
    PRIMARY KEY (run_id, key, step)
);
CREATE TABLE IF NOT EXISTS artifacts (
    run_id INTEGER NOT NULL REFERENCES runs(id),
    path TEXT NOT NULL,
    size INTEGER NOT NULL,
    sha256 TEXT NOT NULL
);
"""


def _git(*args):
    try:
        out = subprocess.run(["git", *args], capture_output=True, text=True, timeout=5)
    except (OSError, subprocess.TimeoutExpired):
        return None
    return out.stdout.strip() if out.returncode == 0 else None


def _environment():
    commit = _git("rev-parse", "--short", "HEAD")
    return {
        "command": " ".join([Path(sys.executable).name, *sys.argv]),
        "python": platform.python_version(),
        "system": f"{platform.system()} {platform.machine()}",
        "git_commit": commit,
        "git_dirty": bool(_git("status", "--porcelain", "-uno")) if commit else None,
    }


class Store:
    def __init__(self, path=None):
        self.path = str(path or os.environ.get("MLTRACK_DB") or DEFAULT_DB)
        with closing(self._connect()) as db:
            db.executescript(SCHEMA)

    def _connect(self):
        db = sqlite3.connect(self.path, timeout=30)
        db.row_factory = sqlite3.Row
        return db

    def write(self, sql, rows):
        with closing(self._connect()) as db, db:
            db.executemany(sql, rows)

    def create_run(self, experiment, name, params, notes):
        with closing(self._connect()) as db, db:
            cur = db.execute(
                "INSERT INTO runs (experiment, name, status, started, params, notes, env)"
                " VALUES (?, ?, 'running', ?, ?, ?, ?)",
                (experiment, name or "", time.time(), json.dumps(params, default=str),
                 notes, json.dumps(_environment())),
            )
            if not name:
                db.execute("UPDATE runs SET name = ? WHERE id = ?",
                           (f"run-{cur.lastrowid}", cur.lastrowid))
            return cur.lastrowid

    def runs(self, experiment=None, run_id=None):
        """Runs as dicts, oldest first, with their metrics and artifacts."""
        where, args = [], []
        if experiment is not None:
            where.append("experiment = ?")
            args.append(experiment)
        if run_id is not None:
            where.append("id = ?")
            args.append(run_id)
        sql = "SELECT * FROM runs" + (" WHERE " + " AND ".join(where) if where else "")
        with closing(self._connect()) as db:
            result = []
            for row in db.execute(sql + " ORDER BY id", args).fetchall():
                r = dict(row)
                r["params"] = json.loads(r["params"])
                r["env"] = json.loads(r["env"])
                r["metrics"] = {}
                for m in db.execute("SELECT key, step, value FROM metrics"
                                    " WHERE run_id = ? ORDER BY step, rowid", (r["id"],)):
                    value = float("nan") if m["value"] is None else m["value"]
                    r["metrics"].setdefault(m["key"], []).append((m["step"], value))
                r["artifacts"] = [dict(a) for a in db.execute(
                    "SELECT path, size, sha256 FROM artifacts WHERE run_id = ?", (r["id"],))]
                result.append(r)
            return result


class Run:
    """One training run. Use as a context manager so failures are recorded."""

    def __init__(self, experiment, name=None, params=None, notes="", db=None):
        self.store = Store(db)
        self.id = self.store.create_run(experiment, name, params or {}, notes)
        self._step = 0

    def log(self, step=None, **metrics):
        """Log numbers for a step. Without a step, it counts 1, 2, 3..."""
        step = self._step + 1 if step is None else int(step)
        self._step = max(self._step, step)
        self.store.write("INSERT OR REPLACE INTO metrics VALUES (?, ?, ?, ?)",
                         [(self.id, step, k, float(v)) for k, v in metrics.items()])

    def artifact(self, path):
        """Record a file's path, size and SHA-256. The file itself is not copied."""
        path = Path(path)
        with open(path, "rb") as f:
            digest = hashlib.file_digest(f, "sha256").hexdigest()
        self.store.write("INSERT INTO artifacts VALUES (?, ?, ?, ?)",
                         [(self.id, str(path), path.stat().st_size, digest)])

    def finish(self, status="finished", error=None):
        self.store.write("UPDATE runs SET status = ?, ended = ?, error = ? WHERE id = ?",
                         [(status, time.time(), error, self.id)])

    def __enter__(self):
        return self

    def __exit__(self, kind, error, _tb):
        if kind is None:
            self.finish()
        else:
            self.finish("failed", f"{kind.__name__}: {error}")
        return False


run = Run
