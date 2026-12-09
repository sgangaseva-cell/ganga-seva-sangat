# Standalone Trust D1 bootstrap — 10 December 2026

Status: IMPLEMENTED ON AN ISOLATED FEATURE BRANCH · SQLITE PREFLIGHT PASSED 10 DECEMBER 2026 · NO REMOTE D1 OR WORKER CHANGES

## What changed

A new first-in-order migration creates the generic `audit_logs` table with the exact seven-column contract currently used by both Workers:

- `id`
- `actor`
- `action`
- `entity_type`
- `entity_id`
- `details_json`
- `created_at`

The Trust Worker code and all existing API/SQL names remain unchanged. In a dedicated Trust database, this table contains Trust audit events only. The KSA database keeps its own `audit_logs` table for Assistance records. This avoids renaming the current API contract and avoids changing KSA code.

The migration uses `CREATE TABLE IF NOT EXISTS`. On the current shared staging D1, where `audit_logs` already exists, it is a no-op. On a new empty Trust D1, it creates the table required by the existing legacy Trust migration and Trust Worker health check.

## Validation

Run locally or in CI:

```bash
python3 scripts/test-trust-standalone-d1.py
```

The SQLite preflight was executed successfully against in-memory fresh and shared-database simulations on 10 December 2026. It applies the full seven-file Trust migration sequence and verifies:

- All eight Trust runtime tables exist.
- KSA-only tables are absent.
- Trustee photo, Trust Update media and AI quota columns exist.
- The existing Trust health endpoint's eight-table schema check passes.
- The exact legacy Trustee retirement audit entry is created.
- Applying the bootstrap to a simulated shared D1 does not alter the existing audit table definition or a KSA audit row.

## Candidate target — not yet authorized for writes

The 9 December Cloudflare inventory listed `gss_live` (`b9953dfc-436b-41fb-a2c9-974d78f26bfc`) as empty and not bound to any of the five inventoried Workers. Its name makes it a possible Trust production D1 candidate, but its intended ownership/purpose has not been independently confirmed. Do not write to it until a fresh read-only Cloudflare inventory confirms it remains empty/unbound and the user-approved target ID is explicitly recorded.

## Still required before cutover

1. Confirm the D1 target's intended ownership and isolation; do not reuse `gss_ksa_rc_isolated` for Trust.
2. Create/verify a dedicated non-staging Trust media bucket or confirm an existing approved target bucket.
3. Build and verify a data transfer for Trust enquiries, volunteer applications, seva requests, messages, updates, trustees (including photo BLOBs), AI quota counters, and only Trust-scoped `audit_logs` rows.
4. Verify row counts, primary keys, media object keys, BLOB byte sizes, and hashes before any binding change. Leave the source data intact for rollback.
5. Keep the current live Worker and routes unchanged until a distinct production Worker/backend can be attached without exposing the production D1 to the staging hostname.

## Hard stop

The current public Trust hostname and `staging.gangasevasangat.com` share `gss-website-staging`. Its current custom-domain inventory marks both hostnames on the same Worker environment. Moving that Worker to a production Trust D1 would also expose the staging hostname to production data. A separate non-staging Trust Worker or a separately verified routing architecture is therefore required to complete production isolation. The repository's static-only `gss-homepage` config does not provide the Trust APIs, database, R2 media binding, Admin secret or AI binding.

No Cloudflare Worker, route, custom domain, D1 binding, database, D1 row, R2 bucket/object, secret or DNS record was changed by this feature-branch change.

## Test result

- PASS: fresh standalone Trust D1 has all eight runtime tables and no KSA-only tables.
- PASS: Trust Update media, Trustee photo and AI quota schema contracts are present.
- PASS: the legacy Trustee retirement migration writes its expected Trust audit trail.
- PASS: all seven Trust migrations on a simulated shared D1 leave the KSA audit, messages and booking table definitions unchanged.
- PASS: all KSA sample rows remain byte-for-byte identical after the Trust migrations.
