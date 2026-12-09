#!/usr/bin/env python3
"""Validate the Production Trust D1 migration is schema-only and executable in memory."""
from pathlib import Path
import re
import sqlite3
import sys

SQL_PATH = Path(__file__).resolve().parents[1] / "db/production-trust-migrations/0001_gss_trust_runtime_schema.sql"
sql = SQL_PATH.read_text(encoding="utf-8")

# Strip SQL line comments before checking each statement's operation class.
without_comments = re.sub(r"(?m)^\s*--.*$", "", sql)
statements = [part.strip() for part in without_comments.split(";") if part.strip()]
if not statements:
    raise SystemExit("FAIL: migration file contains no SQL statements.")

allowed = re.compile(r"^CREATE\s+(?:TABLE|(?:UNIQUE\s+)?INDEX)\b", re.IGNORECASE)
for number, statement in enumerate(statements, 1):
    if not allowed.match(statement):
        raise SystemExit(f"FAIL: statement {number} is not schema-only CREATE TABLE/INDEX.")

conn = sqlite3.connect(":memory:")
try:
    conn.executescript(sql)
    expected = {
        "audit_logs",
        "trust_enquiries",
        "trust_volunteer_applications",
        "trust_seva_requests",
        "trust_messages",
        "trust_updates",
        "trust_trustees",
        "trust_ai_daily_usage",
    }
    actual = {
        row[0]
        for row in conn.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
        )
    }
    missing = sorted(expected - actual)
    if missing:
        raise SystemExit("FAIL: missing runtime tables: " + ", ".join(missing))
    unexpected = sorted(actual - expected)
    if unexpected:
        raise SystemExit("FAIL: unexpected tables created: " + ", ".join(unexpected))

    required_columns = {
        "audit_logs": {"id", "actor", "action", "entity_type", "entity_id", "details_json", "created_at"},
        "trust_trustees": {
            "id", "full_name_hi", "full_name_en", "role_hi", "role_en",
            "bio_hi", "bio_en", "photo_url", "sort_order", "status",
            "approved_by", "approved_at", "published_at", "created_by",
            "updated_by", "created_at", "updated_at", "slug", "profile_type",
            "photo_data", "photo_content_type", "photo_size",
        },
        "trust_updates": {
            "id", "title", "body", "event_date", "event_time", "location",
            "poster_url", "external_url", "status", "created_by", "created_at",
            "updated_at", "published_at", "media_key", "media_type",
            "media_content_type", "media_size",
        },
        "trust_ai_daily_usage": {"utc_day", "requests", "reserved_neurons", "updated_at"},
    }
    for table, required in required_columns.items():
        columns = {row[1] for row in conn.execute(f"PRAGMA table_info({table})")}
        missing_columns = sorted(required - columns)
        if missing_columns:
            raise SystemExit(f"FAIL: {table} missing columns: {', '.join(missing_columns)}")

    unique_slug = conn.execute(
        "SELECT 1 FROM sqlite_master WHERE type='index' AND name='idx_trust_trustees_slug' AND sql LIKE 'CREATE UNIQUE INDEX%'"
    ).fetchone()
    if not unique_slug:
        raise SystemExit("FAIL: unique Trustee slug index is missing.")

    for table in sorted(expected):
        count = conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]
        if count != 0:
            raise SystemExit(f"FAIL: migration unexpectedly inserted rows into {table}.")

    print("PASS: schema-only migration executes on SQLite memory.")
    print("PASS: all 8 Worker runtime tables and required columns are present.")
    print("PASS: unique Trustee slug index is present.")
    print("PASS: no rows were inserted or changed.")
finally:
    conn.close()
