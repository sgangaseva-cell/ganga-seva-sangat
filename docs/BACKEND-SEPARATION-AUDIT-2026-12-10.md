# Backend separation audit — 10 December 2026

Status: READ-ONLY AUDIT COMPLETE · NO LIVE CHANGES

## Purpose

Separate the Ganga Seva Sangat Trust backend from Kashi Seva Assistance without redesigning either interface, changing public routes prematurely, or risking existing records and notifications.

## Verified deployment facts

- The GSS Trust Worker configuration in `wrangler.staging.toml` names `gss-website-staging` and binds D1 `gss_ksa_phase2_staging` (`d7703aea-4a65-418f-bb58-754235485ad3`) plus R2 `gss-trust-media-staging`.
- The KSA release-candidate configuration `wrangler.rc.toml` names `ksa-staging-rc` and binds the same D1 ID `d7703aea-4a65-418f-bb58-754235485ad3`, plus its separate R2 bucket `ksa-trust-media-staging`.
- The 9 December 2026 read-only Cloudflare inventory showed the root GSS host and aliases attached to `gss-website-staging`; `staging.gangasevasangat.com` is also attached to that same Worker. `assist.gangasevasangat.com` is attached to `ksa-staging-rc`.
- The same inventory listed existing Workers `ganga-seva-rasoi`, `gss-main-joining-api`, `gss-member-api`, `gss-website-staging`, and `ksa-staging-rc`. It did not list `gss-homepage`.
- The repository's `wrangler.gss-homepage.toml` is static-only: it has an assets binding, but no Worker entry point, D1, R2, Trust API code, or Trust Admin secret. It is not a replacement for the Trust API backend.
- The 9 December inventory listed only the two stage-named R2 buckets above. No dedicated non-staging Trust media bucket was verified.
- A prior read-only D1 audit reported no non-staging D1 database with the complete Trust schema. `gss_live` was reported empty at that audit; its intended ownership/purpose has not been established. Do not assume it is safe to repurpose.

## Code-level dependency findings

- GSS Worker SQL uses Trust-specific tables: `trust_enquiries`, `trust_volunteer_applications`, `trust_seva_requests`, `trust_messages`, `trust_updates`, `trust_trustees`, and `trust_ai_daily_usage`.
- GSS Worker also reads/writes the generic `audit_logs` table for Trust audit history. The current Trust migrations assume that generic table already exists; it is not created by the Trust core migration.
- KSA Worker uses its own KSA tables (including `messages`, `updates`, and booking/partner tables) and also reads/writes generic `audit_logs`. It does not directly query the GSS `trust_*` tables in the reviewed Worker source.
- Therefore, changing only the GSS D1 binding would leave a schema dependency: the Trust Worker must first move its audit activity to a Trust-owned audit table (for example, `trust_audit_logs`) and the Trust audit history must be copied with a deterministic filter. KSA's generic `audit_logs` must remain untouched.
- Previous Trust D1 audit counts (from the earlier read-only audit) included 5 Trust updates, 3 published and 3 archived Trustee rows, and 162 audit-log rows. Enquiry, volunteer, seva-request, and Trust message counts were zero at that audit. Recheck counts and data before any cutover; they may have changed since.

## Safe cutover sequence

1. Select and verify a dedicated production Trust D1. Do not repurpose `gss_live` until its purpose, ownership, and complete inventory are confirmed.
2. Add a Trust-owned audit table and change only GSS Worker audit queries/writes to use it. Preserve KSA's `audit_logs` contract.
3. Apply Trust-only schema to the target database and verify every column, index, constraint, and required runtime table before copying records.
4. Copy Trust-owned rows from the current shared database with stable primary keys and row-count/hash checks. Include Trustee photo BLOBs, Trust update media metadata, Trust audit history, and the Trust AI quota ledger. Keep source records unchanged.
5. Create/verify a dedicated production Trust R2 bucket and copy only GSS Trust objects from `gss-trust-media-staging`; compare object keys, byte sizes, and content types. Keep the source bucket intact for rollback.
6. Deploy the Trust API only to a verified production-capable Worker with the dedicated D1, Trust R2, Trust Admin secret, AI binding, and assets binding. Preserve KSA and staging bindings/routes.
7. Run read-only health, Trustee list/profile, updates/media, Admin authentication, enquiries, audit, and route tests. Then perform a controlled cutover with a tested rollback path.

## Hard blockers before production cutover

- No dedicated non-staging Trust D1 with the complete Trust schema has been verified.
- No dedicated non-staging Trust media R2 bucket has been verified.
- The current Trust API Worker is named `gss-website-staging` and is also used by the staging hostname. The current inventory did not show an already-existing production Trust API Worker that can safely replace it.
- The known `gss-homepage` config is static-only and cannot serve the Trust API or media/admin functions.
- The explicit project constraint to avoid creating a new Worker conflicts with the current production release gate, which requires a non-staging Trust backend Worker. Do not bypass that gate or redirect an unrelated existing Worker to Trust APIs.

## Stop conditions

- Do not change Cloudflare Worker bindings, custom domains, routes, D1 data, D1 schema, R2 objects, secrets, or DNS until the target backend and rollback plan are verified.
- Do not run staging Trust migrations against a production database without an explicit target/database-ID guard and a reviewed data transfer plan.
- Do not alter the KSA repository or KSA database as part of the Trust split.
- Do not start paid promotion at scale while public Trust APIs still depend on the shared staging D1.

## Audit evidence

- GSS Trust worker: `worker/index.js` on `website-redesign-2026-11-23`.
- GSS staging config: `wrangler.staging.toml`.
- GSS static homepage config and release guard: `wrangler.gss-homepage.toml`, `.github/workflows/deploy-gss-homepage.yml`.
- KSA Worker and RC config: `worker/index.js`, `wrangler.rc.toml` on `staging/premium-glass-stability-2026-11-16`.
- Cloudflare inventory artifact: GSS workflow run 707, artifact `gss-production-readiness-inventory`, audited 9 December 2026.
- Both UI/release baselines remain preserved in their `backup/public-launch-baseline-2026-12-10` branches.

This report records findings and a guarded sequence only. It does not authorize or perform a deployment or data migration.


## Follow-up implementation preparation — 10 December 2026

A separate feature branch, `feature/trust-d1-bootstrap-2026-12-10`, now contains a standalone Trust D1 bootstrap migration. It creates the existing seven-column `audit_logs` contract only when absent. Trust Worker SQL/API names remain unchanged; in an isolated Trust database, the table will contain only Trust events. KSA continues to use its own `audit_logs` table in its own database after cutover.

The SQLite preflight passed on 10 December 2026 against fresh and shared-database simulations. It verified that all seven Trust migrations preserve KSA `audit_logs`, `messages`, and `booking_requests` table definitions and sample rows. It also verified all eight Trust runtime tables and absence of KSA-only tables in a fresh Trust database.

Feature branch head: `26561f98e38c36eab25c50c1b2ffefdc219600ac`.

Previous detail:
- Fresh standalone schema: all eight Trust runtime tables present.
- KSA-only tables: absent.
- Trust Update media, Trustee photo and AI quota columns: present.
- Legacy Trustee retirement: expected Trust audit row present.
- Existing shared database simulation: the bootstrap leaves the current audit_logs schema and a KSA audit row unchanged.

Files prepared:
- `db/trust-migrations/trust_20261129_audit_logs_bootstrap.sql`
- `scripts/test-trust-standalone-d1.py`
- `docs/TRUST-D1-STANDALONE-BOOTSTRAP-2026-12-10.md`

This feature branch is not deployed or merged. No remote database, Worker, binding, route, R2 bucket/object, secret, custom domain or DNS record has been changed.

The next safe action remains blocked on two verified facts: (1) a fresh read-only inventory must confirm the intended purpose and current emptiness/unbound state of `gss_live` before selecting it as the Trust D1 target; and (2) production and staging must not share one Worker when they use different Trust databases. Because the user previously prohibited creating another Worker, no new Worker has been created and no staging-named Worker has been rebound to production data.


## No-new-Worker isolation route identified — 10 December 2026

A host-specific binding strategy can preserve the existing Worker constraint; a second Worker is not necessarily required.

A prototype on `feature/trust-d1-bootstrap-2026-12-10` adds `trustEnvForRequest()`:
- The three public Trust aliases select `PRODUCTION_DB`, `PRODUCTION_TRUST_MEDIA_BUCKET`, and `PRODUCTION_TRUST_ADMIN_KEY`.
- `staging.gangasevasangat.com`, workers.dev previews, and all non-allowlisted hosts select the existing staging bindings.
- A missing production binding remains undefined; it never falls back to the staging resource.
- The health endpoint returns the selected runtime role (`production` / `staging`).

The helper selection tests passed locally. A stronger Node test has been committed to assert the entire Worker fetch handler uses the selected environment. Full Worker build/QA and live hostname health tests remain pending.

This is still only a feature-branch prototype. Before any deployment:
1. Confirm the approved production D1 target; `gss_live` remains only a candidate from the 9 December inventory.
2. Create/verify the dedicated production Trust R2 bucket and configure the production Admin secret.
3. Install production bindings on the existing Worker while leaving the staging bindings intact.
4. Update the production release gate to require the exact host-to-binding split and verify the health role on both root and staging hosts.
5. Verify the Trust-only data/media transfer and rollback before moving public traffic.

The existing production gate currently rejects any root Worker whose script name contains `staging` or `rc`; it must be updated to allow this specific dual-host Worker only when all binding and host-selection checks pass. Do not weaken or remove the gate. Do not merge the feature branch or run the staging-only deployment workflow against this code until the dual-host config and matching gate are ready.

No Cloudflare resource, binding, route, secret or data was changed by this prototype.
