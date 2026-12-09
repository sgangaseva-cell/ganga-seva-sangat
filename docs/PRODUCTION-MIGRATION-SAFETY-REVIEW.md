# Production Trust Migration Safety Review

Review date: 9 December 2026
Latest read-only audit and schema test run: [48309470353](https://github.com/sgangaseva-cell/ganga-seva-sangat/actions/runs/48309470353) — success. The SQLite-memory migration safety step, Worker/binding inventory and eight-table D1 audit all passed.
Working branch: `production-backend-separation-2026-12-09`
Read-only audit run: [48308938285](https://github.com/sgangaseva-cell/ganga-seva-sangat/actions/runs/48308938285)
Evidence artifact: `gss-production-backend-readonly-audit` (7-day retention)

## Why a separate Production migration is required

The Trust Worker uses exactly these eight runtime tables:

1. `audit_logs`
2. `trust_enquiries`
3. `trust_volunteer_applications`
4. `trust_seva_requests`
5. `trust_messages`
6. `trust_updates`
7. `trust_trustees`
8. `trust_ai_daily_usage`

The additional `audit_logs` and `trust_ai_daily_usage` tables are required by Worker code: audit operations insert/read `audit_logs`; the public Seva Sahayak quota guard reads/writes `trust_ai_daily_usage`. A schema audit that checks only the six `trust_*` tables would incorrectly report readiness.

The fresh 9 December 2026 13:08 UTC read-only audit confirmed all eight runtime tables exist in `gss_ksa_phase2_staging`. It also exposed the exact `audit_logs` schema. It found no other D1 with the complete eight-table runtime schema:
- `gss_live` exists but currently has no tables.
- `gss_kashi_seva_db` and `gss_core_circle_alerts` have an `audit_logs` table only; their audit schemas/data belong to other services and they are not valid Trust targets.
- The full Trust runtime schema currently lives in the staging D1 shared by `gss-website-staging` and `ksa-staging-rc`.

The same audit listed only `gss-trust-media-staging` and `ksa-trust-media-staging`; no dedicated Production Trust R2 bucket is present.

## Existing staging migrations that must not be copied blindly

- `trust_20261130_core.sql`: additive Trust table/index creation.
- `trust_20261201_trustees.sql`: additive Trustee table/index creation.
- `trust_20261202_trustee_profiles_and_photos.sql`: **not safe to run wholesale in Production**. It contains schema alterations, but also updates existing Trustee approval metadata and `INSERT OR IGNORE` seed statements for six hard-coded profile records. Production records must be managed manually by the owner, not seeded from an old roster.
- `trust_20261203_trust_update_media.sql`: additive media metadata columns.
- `trust_20261204_assistant_usage_limit.sql`: creates the aggregate AI quota table.
- `trust_20261204_legacy_babu_profile_retirement.sql`: **must not run in Production**. It can change a Trustee slug or conditionally delete the exact legacy profile row.

No production migration may alter, insert, delete, archive, unpublish, rename, or otherwise change an owner-managed Trustee or Seva Parivar record as a side effect.

## New isolated schema-only migration

`db/production-trust-migrations/0001_gss_trust_runtime_schema.sql` defines the current eight-table runtime schema and indexes directly. It contains only `CREATE TABLE` and `CREATE INDEX` statements. It has no row seeds, updates, deletes, profile names, or fixed roster.

`scripts/test-production-trust-migration-safety.py`:
- parses the statements and rejects anything other than schema-only CREATE TABLE/INDEX;
- executes the migration against an in-memory SQLite database;
- checks the eight runtime tables and required columns;
- verifies the unique Trustee slug index;
- verifies every new table remains empty.

This is a local schema test only; it is not a live D1 migration or a claim that Production D1 is provisioned.

## Preconditions before applying this file

1. Owner confirms whether the currently empty `gss_live` D1 is the intended Trust Production target. Do not assume from its name. If it is not, provision a dedicated D1 under explicit approval.
2. Confirm target D1 is empty or its schema has been separately reconciled; do not use CREATE IF NOT EXISTS to conceal a conflicting schema.
3. Take a verified, restorable source D1 backup and a separate Trust media backup.
4. Rehearse restore and the migration in a disposable D1 first.
5. Re-read the live published directory immediately before migration/copy; do not use historical counts as the row manifest.
6. Preserve all existing published/unpublished/archived statuses, slugs, photos, media and audit history during any later approved data copy.
7. Apply only this isolated schema-only file, never the full staging migration directory.
8. Verify all eight tables, indexes, migrations ledger and read-only API/D1 parity before any public routing change.

This review makes no Production resource changes and does not authorize D1 writes, R2 creation, Worker deployment or hostname cutover.
