#!/usr/bin/env python3
"""SQLite-only preflight for a fresh or shared GSS Trust D1.

This test never connects to Cloudflare. It validates migration ordering and
proves Trust migrations do not modify KSA-owned tables or audit rows.
"""
from pathlib import Path
import sqlite3
import sys

ROOT = Path(__file__).resolve().parents[1]
MIGRATIONS = ROOT / "db" / "trust-migrations"
EXPECTED = [
    "trust_20261129_audit_logs_bootstrap.sql",
    "trust_20261130_core.sql",
    "trust_20261201_trustees.sql",
    "trust_20261202_trustee_profiles_and_photos.sql",
    "trust_20261203_trust_update_media.sql",
    "trust_20261204_assistant_usage_limit.sql",
    "trust_20261204_legacy_babu_profile_retirement.sql",
]
REQUIRED_TABLES = {
    "audit_logs",
    "trust_enquiries",
    "trust_volunteer_applications",
    "trust_seva_requests",
    "trust_messages",
    "trust_updates",
    "trust_trustees",
    "trust_ai_daily_usage",
}
KSA_ONLY_TABLES = {
    "messages",
    "updates",
    "booking_requests",
    "booking_partners",
    "booking_assignments",
    "booking_quotes",
    "pitra_families",
    "pitra_ancestors",
}

def table_names(db: sqlite3.Connection) -> set[str]:
    return {
        row[0]
        for row in db.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
        )
    }

def columns(db: sqlite3.Connection, table: str) -> set[str]:
    return {row[1] for row in db.execute(f'PRAGMA table_info("{table}")')}

def migration_paths() -> list[Path]:
    paths = sorted(MIGRATIONS.glob("*.sql"))
    names = [path.name for path in paths]
    if names != EXPECTED:
        raise AssertionError(f"Unexpected migration set/order: {names!r}")
    return paths

def apply_trust_migrations(db: sqlite3.Connection) -> None:
    for path in migration_paths():
        sql = path.read_text(encoding="utf-8")
        if not sql.strip():
            raise AssertionError(f"Empty migration: {path.name}")
        db.executescript(sql)

def test_fresh_standalone_database() -> None:
    db = sqlite3.connect(":memory:")
    apply_trust_migrations(db)
    tables = table_names(db)
    assert REQUIRED_TABLES <= tables, f"Missing Trust tables: {REQUIRED_TABLES - tables}"
    assert not (KSA_ONLY_TABLES & tables), (
        f"KSA-specific tables leaked into Trust database: {KSA_ONLY_TABLES & tables}"
    )

    assert columns(db, "audit_logs") == {
        "id", "actor", "action", "entity_type", "entity_id", "details_json", "created_at"
    }, "Unexpected audit_logs contract"
    assert {"media_key", "media_type", "media_content_type", "media_size"} <= columns(db, "trust_updates")
    assert {"slug", "profile_type", "photo_data", "photo_content_type", "photo_size"} <= columns(db, "trust_trustees")
    assert {"utc_day", "requests", "reserved_neurons", "updated_at"} <= columns(db, "trust_ai_daily_usage")

    health_count = db.execute(
        "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name IN "
        "('trust_enquiries','trust_volunteer_applications','trust_seva_requests',"
        "'trust_messages','trust_updates','trust_trustees','audit_logs','trust_ai_daily_usage')"
    ).fetchone()[0]
    assert health_count == 8, f"Trust health schema count mismatch: {health_count}"

    retired = db.execute(
        "SELECT COUNT(*) FROM trust_trustees WHERE id='TRT-BABU' "
        "AND slug='babu-yadav' AND full_name_en='Babu Yadav'"
    ).fetchone()[0]
    assert retired == 0, "Legacy Babu Yadav row unexpectedly remains on a fresh install"
    delete_audit = db.execute(
        "SELECT COUNT(*) FROM audit_logs WHERE id='TRUST-AUD-LEGACY-BABU-DELETE-20261204' "
        "AND action='DELETE' AND entity_type='trust_trustee'"
    ).fetchone()[0]
    assert delete_audit == 1, "Expected targeted legacy-retirement audit entry is missing"
    print("PASS: fresh standalone Trust D1 has all eight runtime tables and no KSA-only tables.")
    print("PASS: Trust Update media, Trustee photo and AI quota schema contracts are present.")
    print("PASS: legacy Trustee retirement migration has its expected Trust audit trail.")
    db.close()

def test_all_trust_migrations_preserve_shared_ksa_tables_and_rows() -> None:
    db = sqlite3.connect(":memory:")
    db.executescript(
        "CREATE TABLE audit_logs ("
        "id TEXT PRIMARY KEY, actor TEXT DEFAULT 'ADMIN', action TEXT NOT NULL, "
        "entity_type TEXT NOT NULL, entity_id TEXT DEFAULT '', "
        "details_json TEXT DEFAULT '', created_at TEXT NOT NULL);"
        "CREATE TABLE messages (id TEXT PRIMARY KEY, body TEXT NOT NULL);"
        "CREATE TABLE booking_requests (id TEXT PRIMARY KEY, status TEXT NOT NULL);"
        "INSERT INTO audit_logs VALUES('KSA-KEEP-001','ADMIN','CREATE','booking','B-1','{}','2026-12-10T00:00:00Z');"
        "INSERT INTO messages VALUES('KSA-MSG-001','keep this message');"
        "INSERT INTO booking_requests VALUES('KSA-BOOK-001','NEW_REQUEST');"
    )
    protected_tables = {"audit_logs", "messages", "booking_requests"}
    before_schema = {
        name: db.execute(
            "SELECT sql FROM sqlite_master WHERE type='table' AND name=?", (name,)
        ).fetchone()[0]
        for name in protected_tables
    }
    before_rows = {
        "audit_logs": db.execute(
            "SELECT id,actor,action,entity_type,entity_id,details_json,created_at "
            "FROM audit_logs WHERE id='KSA-KEEP-001'"
        ).fetchone(),
        "messages": db.execute("SELECT id,body FROM messages WHERE id='KSA-MSG-001'").fetchone(),
        "booking_requests": db.execute(
            "SELECT id,status FROM booking_requests WHERE id='KSA-BOOK-001'"
        ).fetchone(),
    }

    apply_trust_migrations(db)

    after_schema = {
        name: db.execute(
            "SELECT sql FROM sqlite_master WHERE type='table' AND name=?", (name,)
        ).fetchone()[0]
        for name in protected_tables
    }
    after_rows = {
        "audit_logs": db.execute(
            "SELECT id,actor,action,entity_type,entity_id,details_json,created_at "
            "FROM audit_logs WHERE id='KSA-KEEP-001'"
        ).fetchone(),
        "messages": db.execute("SELECT id,body FROM messages WHERE id='KSA-MSG-001'").fetchone(),
        "booking_requests": db.execute(
            "SELECT id,status FROM booking_requests WHERE id='KSA-BOOK-001'"
        ).fetchone(),
    }
    assert before_schema == after_schema, "A KSA-owned table definition changed"
    assert before_rows == after_rows, "A KSA-owned row changed or disappeared"
    assert REQUIRED_TABLES <= table_names(db), "Trust runtime tables were not added"
    print("PASS: all seven Trust migrations preserve KSA audit, message and booking schemas.")
    print("PASS: all KSA sample rows remain byte-for-byte identical after Trust migrations.")
    db.close()

if __name__ == "__main__":
    try:
        test_fresh_standalone_database()
        test_all_trust_migrations_preserve_shared_ksa_tables_and_rows()
    except Exception as exc:
        print(f"FAIL: {exc}", file=sys.stderr)
        raise
