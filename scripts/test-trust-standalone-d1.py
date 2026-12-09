#!/usr/bin/env python3
"""SQLite-only preflight for a fresh, standalone GSS Trust D1.

This test never connects to Cloudflare. It validates migration ordering and the
Trust-only schema contract before any remote D1 is selected or modified.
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

def apply_all(db: sqlite3.Connection) -> None:
    paths = sorted(MIGRATIONS.glob("*.sql"))
    names = [path.name for path in paths]
    if names != EXPECTED:
        raise AssertionError(f"Unexpected migration set/order: {names!r}")
    for path in paths:
        sql = path.read_text(encoding="utf-8")
        if not sql.strip():
            raise AssertionError(f"Empty migration: {path.name}")
        db.executescript(sql)

def test_fresh_standalone_database() -> None:
    db = sqlite3.connect(":memory:")
    apply_all(db)
    tables = table_names(db)
    assert REQUIRED_TABLES <= tables, f"Missing Trust tables: {REQUIRED_TABLES - tables}"
    assert not (KSA_ONLY_TABLES & tables), (
        f"KSA-specific tables leaked into Trust database: {KSA_ONLY_TABLES & tables}"
    )

    audit_columns = columns(db, "audit_logs")
    assert audit_columns == {
        "id", "actor", "action", "entity_type", "entity_id", "details_json", "created_at"
    }, f"Unexpected audit_logs contract: {audit_columns!r}"

    update_columns = columns(db, "trust_updates")
    assert {"media_key", "media_type", "media_content_type", "media_size"} <= update_columns

    trustee_columns = columns(db, "trust_trustees")
    assert {"slug", "profile_type", "photo_data", "photo_content_type", "photo_size"} <= trustee_columns

    usage_columns = columns(db, "trust_ai_daily_usage")
    assert {"utc_day", "requests", "reserved_neurons", "updated_at"} <= usage_columns

    # This is the exact table-count contract used by /api/trust/health.
    health_count = db.execute(
        "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name IN "
        "('trust_enquiries','trust_volunteer_applications','trust_seva_requests',"
        "'trust_messages','trust_updates','trust_trustees','audit_logs','trust_ai_daily_usage')"
    ).fetchone()[0]
    assert health_count == 8, f"Trust health schema count mismatch: {health_count}"

    # Fresh installation should record only the deliberately retired legacy seed.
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
    print("PASS: fresh standalone Trust D1 has all eight runtime tables and no KSA tables.")
    print("PASS: Trust media, Trustee photo and AI quota schema contracts are present.")
    print("PASS: legacy Trustee retirement migration has its required Trust audit trail.")
    db.close()

def test_existing_shared_audit_table_is_preserved() -> None:
    db = sqlite3.connect(":memory:")
    db.executescript(
        "CREATE TABLE audit_logs ("
        "id TEXT PRIMARY KEY, actor TEXT DEFAULT 'ADMIN', action TEXT NOT NULL, "
        "entity_type TEXT NOT NULL, entity_id TEXT DEFAULT '', "
        "details_json TEXT DEFAULT '', created_at TEXT NOT NULL);"
        "INSERT INTO audit_logs(id,actor,action,entity_type,entity_id,details_json,created_at) "
        "VALUES('KSA-KEEP-001','ADMIN','CREATE','booking','B-1','{}','2026-12-10T00:00:00Z');"
    )
    before_schema = db.execute(
        "SELECT sql FROM sqlite_master WHERE type='table' AND name='audit_logs'"
    ).fetchone()[0]
    bootstrap = (MIGRATIONS / EXPECTED[0]).read_text(encoding="utf-8")
    db.executescript(bootstrap)
    after_schema = db.execute(
        "SELECT sql FROM sqlite_master WHERE type='table' AND name='audit_logs'"
    ).fetchone()[0]
    record = db.execute(
        "SELECT id,actor,action,entity_type,entity_id FROM audit_logs WHERE id='KSA-KEEP-001'"
    ).fetchone()
    assert before_schema == after_schema, "Existing audit_logs table definition changed"
    assert record == ("KSA-KEEP-001", "ADMIN", "CREATE", "booking", "B-1"), (
        "Existing KSA audit record was changed or removed"
    )
    print("PASS: bootstrap is a no-op on an existing shared audit_logs table and preserves KSA rows.")
    db.close()

if __name__ == "__main__":
    try:
        test_fresh_standalone_database()
        test_existing_shared_audit_table_is_preserved()
    except Exception as exc:
        print(f"FAIL: {exc}", file=sys.stderr)
        raise
