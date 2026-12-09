# Standalone Trust D1 and dual-host isolation preparation — 10 December 2026

Status: IMPLEMENTED ON AN ISOLATED FEATURE BRANCH · TESTS WRITTEN BUT NOT YET EXECUTED IN CI · NO LIVE RESOURCES CHANGED

## What changed

### Standalone Trust schema

A new first-in-order migration creates the generic `audit_logs` table with the exact seven-column contract currently used by both Workers:

- `id`
- `actor`
- `action`
- `entity_type`
- `entity_id`
- `details_json`
- `created_at`

The Trust Worker keeps its existing API and SQL names. In a dedicated Trust D1, `audit_logs` contains Trust events only. KSA will keep its own `audit_logs` table in the existing Assistance D1. No KSA code or historical rows need to be renamed.

The migration uses `CREATE TABLE IF NOT EXISTS`. On the current shared staging D1, where `audit_logs` already exists, it is a no-op. On a fresh Trust D1, it creates the table required by the existing legacy Trust migration and Trust Worker health check.

### Same-Worker, host-specific binding selection

To preserve the instruction not to create another Worker or staging environment, a feature-branch prototype now selects Trust bindings using the actual request hostname:

- `gangasevasangat.com`, `www.gangasevasangat.com`, and `site.gangasevasangat.com` select `PRODUCTION_DB`, `PRODUCTION_TRUST_MEDIA_BUCKET`, and `PRODUCTION_TRUST_ADMIN_KEY`.
- `staging.gangasevasangat.com`, `workers.dev` previews, and all non-allowlisted hosts continue to use the existing `DB`, `TRUST_MEDIA_BUCKET`, and `TRUST_ADMIN_KEY` staging bindings.
- Missing production bindings remain undefined; the production host never falls back to the staging D1, media bucket, or Admin secret.
- The Trust health endpoint now reports whether the selected runtime is `production` or `staging`.

This preserves the existing Worker script and custom-domain mapping while separating data and media by host. It is a prototype only; it has not been deployed.

## Validation

Run locally or in CI:

```bash
python3 scripts/test-trust-standalone-d1.py
node scripts/test-trust-host-env.mjs
```

The SQLite test script is committed but has not yet been executed by a runner in this session. It is designed to apply the full seven-file Trust migration sequence against in-memory fresh and shared-database simulations and verify:

- All eight Trust runtime tables exist.
- KSA-only tables are absent.
- Trustee photo, Trust Update media and AI quota columns exist.
- The existing Trust health endpoint's eight-table schema check passes.
- The exact legacy Trustee retirement audit entry is created.
- All seven Trust migrations leave simulated KSA audit, messages and booking table definitions and sample rows unchanged.

The host-selector Node test script is committed but has not yet been executed by a runner. It is designed to verify:

- All three public Trust aliases select the production D1/R2/Admin-secret binding names.
- The staging hostname, workers.dev preview, and non-allowlisted hosts remain on staging bindings.
- Missing production bindings fail closed and never fall back to staging.

The committed Node test also contains static integration assertions for the full Worker fetch handler. Full Worker build/syntax QA and live host verification remain pending.

## Candidate target — not yet authorized for writes

The 9 December Cloudflare inventory listed `gss_live` (`b9953dfc-436b-41fb-a2c9-974d78f26bfc`) as empty and not bound to any of the five inventoried Workers. Its name makes it a possible Trust production D1 candidate, but its intended ownership/purpose has not been independently confirmed. Do not write to it until a fresh read-only Cloudflare inventory confirms it remains empty/unbound and the user-approved target ID is explicitly recorded.

## Still required before cutover

1. Confirm the D1 target's intended ownership and isolation; do not reuse `gss_ksa_rc_isolated` for Trust.
2. Create/verify a dedicated non-staging Trust media bucket or confirm an existing approved target bucket.
3. Prepare and verify `PRODUCTION_DB`, `PRODUCTION_TRUST_MEDIA_BUCKET`, and `PRODUCTION_TRUST_ADMIN_KEY` bindings on the existing Worker. Keep the staging bindings unchanged.
4. Build and verify a data transfer for Trust enquiries, volunteer applications, seva requests, messages, updates, trustees (including photo BLOBs), AI quota counters, and only Trust-scoped `audit_logs` rows.
5. Verify row counts, primary keys, media object keys, BLOB byte sizes, and hashes before any binding change. Leave the source data intact for rollback.
6. Update the production release gate to assert the exact host-to-binding split and health responses for both production and staging hostnames.
7. Do not merge this branch into the deployment branch until a dual-host Wrangler configuration and the matching release gate are ready. The existing staging-only deployment config would not provide the production bindings.

## Hard stop

The public Trust hostnames and `staging.gangasevasangat.com` currently share `gss-website-staging`. The host-aware binding prototype is designed to isolate them within that existing Worker without creating a new Worker or staging environment. However, the production D1, production R2, and production Admin secret bindings have not been installed; the production target has not been freshly re-audited; and the release workflow gate has not yet been adapted to verify the dual-host arrangement.

The repository's static-only `gss-homepage` config does not provide Trust APIs, D1, R2 media, Admin secret, or AI binding, so it is not a substitute for the Trust Worker.

No Cloudflare Worker, route, custom domain, D1 binding, database, D1 row, R2 bucket/object, secret, or DNS record was changed by this feature-branch work.
