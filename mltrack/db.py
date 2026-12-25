"""The website's database.

Online it is PostgreSQL (DATABASE_URL). On your own computer it is a SQLite file, so there is
nothing to set up. The SQL below works in both; only the placeholders differ.
"""
import os
import sqlite3
import threading
from contextlib import contextmanager

TABLES = """
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
    password TEXT NOT NULL, created BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS experiments (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL, metric TEXT, summary TEXT NOT NULL DEFAULT '{}',
    explanation TEXT, explained_by TEXT, explanation_old INTEGER NOT NULL DEFAULT 0,
    created BIGINT NOT NULL, updated BIGINT NOT NULL, UNIQUE (user_id, name));
CREATE TABLE IF NOT EXISTS runs (
    id TEXT PRIMARY KEY, experiment_id TEXT NOT NULL REFERENCES experiments(id) ON DELETE CASCADE,
    position INTEGER NOT NULL, data TEXT NOT NULL, created BIGINT NOT NULL);
CREATE INDEX IF NOT EXISTS runs_by_experiment ON runs (experiment_id, position);
CREATE TABLE IF NOT EXISTS api_keys (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL, key_hash TEXT NOT NULL UNIQUE, hint TEXT NOT NULL, scopes TEXT NOT NULL,
    created BIGINT NOT NULL, expires BIGINT NOT NULL, last_used BIGINT);
CREATE TABLE IF NOT EXISTS hits (
    bucket TEXT PRIMARY KEY, count INTEGER NOT NULL, resets BIGINT NOT NULL)
"""
_ready, _lock = set(), threading.Lock()


class NoDatabase(Exception):
    """The site is online but no database has been connected yet."""


def address():
    url = os.environ.get("DATABASE_URL") or os.environ.get("POSTGRES_URL")
    if url:
        return url
    if os.environ.get("VERCEL"):
        raise NoDatabase
    return os.environ.get("MLTRACK_SITE_DB", "site.db")


class Database:
    def __init__(self, url):
        self.postgres = url.startswith(("postgres://", "postgresql://"))
        if self.postgres:
            import psycopg
            from psycopg.rows import dict_row
            # prepare_threshold=None: prepared statements do not work through Neon's connection pool
            self.link = psycopg.connect(url, autocommit=True, row_factory=dict_row,
                                        prepare_threshold=None, connect_timeout=10)
        else:
            self.link = sqlite3.connect(url, timeout=10, isolation_level=None)
            self.link.row_factory = sqlite3.Row
            self.link.execute("PRAGMA foreign_keys = ON")

    def run(self, sql, *values):
        """Run one statement. Values are always sent separately from the SQL, never pasted into it."""
        cursor = self.link.execute(sql.replace("?", "%s") if self.postgres else sql, values)
        return [dict(row) for row in cursor.fetchall()] if cursor.description else []

    def one(self, sql, *values):
        rows = self.run(sql, *values)
        return rows[0] if rows else None

    @contextmanager
    def together(self):
        """Everything inside happens, or none of it does."""
        self.link.execute("BEGIN" if self.postgres else "BEGIN IMMEDIATE")
        try:
            yield
        except BaseException:
            self.link.execute("ROLLBACK")
            raise
        self.link.execute("COMMIT")

    def create_tables(self):
        with self.together():
            if self.postgres:  # two copies of the site may start at the same moment
                self.link.execute("SELECT pg_advisory_xact_lock(712026)")
            for statement in TABLES.split(";"):
                self.link.execute(statement)


@contextmanager
def connect():
    url = address()
    database = Database(url)
    try:
        if url not in _ready:
            with _lock:
                if url not in _ready:
                    database.create_tables()
                    _ready.add(url)
        yield database
    finally:
        database.link.close()
