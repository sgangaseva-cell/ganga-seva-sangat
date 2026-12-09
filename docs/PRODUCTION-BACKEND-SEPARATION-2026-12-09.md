# Production Backend Separation — execution baseline

Audit date: 9 December 2026 (Asia/Kolkata)
Working branch: `production-backend-separation-2026-12-09`
Immutable source baseline: `3aaf5286d971533f91577f520a75554f0899962b`
Source QA run: [48279042640](https://github.com/sgangaseva-cell/ganga-seva-sangat/actions/runs/48279042640)

## 1. Objective

Separate the public Ganga Seva Sangat Trust website's production backend from staging without changing the published website design, the manually managed Trustee/Seva Parivar records, the Kashi Seva Assistance app, or its separate staging environment.

This branch is an implementation workspace. It is not a production deployment branch and does not authorize resource creation, data migration, route changes, DNS changes, or a release.

## 2. Confirmed read-only infrastructure inventory

The Cloudflare zone `gangasevasangat.com` is active. The read-only inventory artifact from 9 December 2026 at 10:17:35 UTC (GitHub staging run 48279042640) reported:

| Host / resource | Observed owner or binding |
|---|---|
| `gangasevasangat.com` Worker Custom Domain | `gss-website-staging` |
| `www.gangasevasangat.com` Worker Custom Domain | `gss-website-staging` |
| `site.gangasevasangat.com` Worker Custom Domain | `gss-website-staging` |
| `staging.gangasevasangat.com` Worker Custom Domain | `gss-website-staging` |
| `assist.gangasevasangat.com` Worker Custom Domain and route | `ksa-staging-rc` |
| `gss-website-staging` D1 binding `DB` | `gss_ksa_phase2_staging`, ID `d7703aea-4a65-418f-bb58-754235485ad3` |
| `gss-website-staging` media binding | `TRUST_MEDIA_BUCKET` → `gss-trust-media-staging` |
| `gss-website-staging` secrets/bindings | `TRUST_ADMIN_KEY`, `AI`, `ASSETS` |
| `ksa-staging-rc` D1 binding `DB` | Same D1 ID `d7703aea-4a65-418f-bb58-754235485ad3` |
| `ksa-staging-rc` media binding | `TRUST_MEDIA` → `ksa-trust-media-staging` |
| `ksa-staging-rc` other bindings | KSA Admin, Razorpay, VAPID and WhatsApp secrets/settings; do not copy to the Trust website Worker |

The route inventory explicitly listed `assist.gangasevasangat.com/* → ksa-staging-rc`; the root/www/site hosts above are Worker Custom Domains, not entries in that route list.

The 9 December inventory listed only the two staging media buckets `gss-trust-media-staging` and `ksa-trust-media-staging`. It did not show a dedicated Production Trust media bucket.

The fresh 13:11:28 UTC audit run [48309470353](https://github.com/sgangaseva-cell/ganga-seva-sangat/actions/runs/48309470353) reconfirmed the mapping and counted all eight Worker runtime tables. Only `gss_ksa_phase2_staging` had 8/8; `gss_live` had 0/8; `gss_kashi_seva_db` and `gss_core_circle_alerts` each had only `audit_logs` (1/8). No Production Trust D1 candidate or Production Trust R2 bucket was found. The staging aggregate snapshot at that audit time was 161 audit logs, 5 Trust updates, 3 published Trustee records, 3 archived Trustee records, and 1 archived Seva Team record. These are time-bound counts, not a roster or data-copy instruction.

The read-only D1 schema audit at 9:57 UTC showed the complete six-table Trust schema in `gss_ksa_phase2_staging`. The existing database `gss_live` (ID `b9953dfc-436b-41fb-a2c9-974d78f26bfc`) did not contain the required Trust tables at that time. Therefore `gss_live` is not yet a usable Trust production database. Its purpose/ownership must be confirmed before deciding whether to adopt it and apply migrations or create a dedicated database.

The later staging QA also verified D1/API identity parity at its own run time. Historical aggregate counts from separate audit runs differ; do not use old counts or hard-coded profile identities as the migration manifest. Re-read the exact published state immediately before a backup/copy operation.

DNS is managed in the active Cloudflare zone. No DNS records were changed in this audit.

## 3. Production target — proposed, not provisioned

Target Worker name: `gss-website-production` (proposed only).

Expected Worker entrypoint: `worker/index.js`, with the production static bundle in `./dist`.

Expected bindings after real resources are approved and provisioned:

- `DB`: one confirmed, dedicated non-staging Trust D1 database.
- `TRUST_MEDIA_BUCKET`: one private, dedicated non-staging Trust R2 bucket.
- `TRUST_ADMIN_KEY`: a newly generated Production-only secret; never reuse the staging value.
- `ASSETS`: the built website assets.
- `AI`: include only if the final Trust Worker code path requires it.

Do not add KSA Assistance secrets, Razorpay, VAPID, WhatsApp credentials, or unrelated bindings to this Worker.

Do not write a deployable `wrangler.production.toml` with guessed IDs. The real D1 UUID and R2 bucket must be verified first. Any template must remain clearly non-deployable until populated and validated.

## 4. Required execution gates

### Gate A — Fresh read-only inventory

- Confirm all Worker Custom Domains and route patterns.
- Confirm every binding on the selected candidate Worker.
- Confirm D1 database purpose, table schema, migration ledger and aggregate counts without reading personal row values.
- Inventory object keys, size/type and ownership in the current Trust media bucket without downloading personal media.
- Confirm whether `gss_live` is intended to become the Production Trust D1 or whether a dedicated D1 is required.

### Gate B — Backup and migration design

- Take a verified, restorable backup of the source D1 and Trust media bucket before any migration.
- Validate a restore into an isolated test target first.
- Preserve all row IDs, slugs, statuses, approval/publish timestamps, media references and audit history needed by the site.
- Do not rename, hide, archive, unpublish, delete or rewrite any Trustee/Seva Parivar record. No fixed roster or identity-based QA exclusions.
- Compare source and destination schemas, migrations, aggregate counts and public identity tuples before activation.
- No production D1 write or media copy is allowed until the user has reviewed the exact migration/restore plan.

### Gate C — Isolated Production Worker

- Build from the immutable verified source baseline.
- Bind only the confirmed Production D1 and private Production R2 bucket.
- Install a fresh Production Admin secret out-of-band; never put secret values in Git or workflow logs.
- Deploy to a Worker preview / workers.dev target first. Do not attach a public host.
- Run read-only health, public API, dynamic sitemap/profile, asset, PDF and invalid-Admin-auth checks. Use synthetic test rows only in a disposable QA database; do not write to live Trustee rows.

### Gate D — Controlled cutover and rollback

- Keep `staging.gangasevasangat.com` on `gss-website-staging`.
- Keep `assist.gangasevasangat.com` on `ksa-staging-rc` unless a separate approved KSA production plan says otherwise.
- Keep `app.gangasevasangat.com` and other unrelated subdomains untouched.
- Attach `gangasevasangat.com`, `www` and the `site` alias to the Production Trust Worker only after all checks pass and the user separately approves the cutover.
- Record the previous domain-to-Worker ownership and exact rollback operation before switching anything.
- Verify public HTML, API, Admin authentication, profile pages, sitemap, media, PDFs and unrelated app/assist endpoints after cutover.
- Roll back immediately if any critical endpoint or data parity check fails.

## 5. Migration safety work prepared

A separate schema-only file now exists at `db/production-trust-migrations/0001_gss_trust_runtime_schema.sql`. It creates the eight runtime tables and indexes only. A Python SQLite-memory test validates that the file has no data-changing statements, builds the expected schema, and leaves every table empty. See `docs/PRODUCTION-MIGRATION-SAFETY-REVIEW.md`.

The full staging migration directory must not be applied to Production: the Trustee profile/photo migration includes seed inserts and approval updates; the legacy profile retirement migration can change a slug or delete a specific profile. Those operations are excluded from the new Production schema migration.

## 6. Explicitly not done

This planning/audit branch has not created a Worker, D1 database, R2 bucket, secret or custom domain; has not changed DNS or routes; has not executed migrations; has not copied D1/R2 data; and has not changed any Trustee, Seva Parivar, update, enquiry or volunteer record.

The source snapshot and the `release-snapshot-2026-12-09` branch remain unchanged.

## 7. Completion definition

The Trust website is eligible for full Production release only when the production Worker has isolated, verified bindings; a tested restorable data/media backup and migration; parity with the approved published directory; passing production-preview QA; and an explicit final cutover approval. A successful staging build alone is not Production readiness.
