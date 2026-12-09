# Ganga Seva Sangat Trust Website — Release Snapshot Manifest

Snapshot date: 2026-12-09 (IST)

## Verified source baseline

- Repository: `sgangaseva-cell/ganga-seva-sangat`
- Source branch: `website-redesign-2026-11-23`
- Exact tested source commit: `3aaf5286d971533f91577f520a75554f0899962b`
- Staging validation run: [48279042640](https://github.com/sgangaseva-cell/ganga-seva-sangat/actions/runs/48279042640)
- Release workspace branch: `release-snapshot-2026-12-09`

## Verified checks on the source commit

The staging workflow completed successfully. It verified the staged Trust website build, Worker/D1 configuration, route and API smoke checks, Admin authentication, synthetic enquiry lifecycle and cleanup, synthetic Trustee lifecycle and cleanup, D1/API published identity parity, dynamic sitemap/profile routes, and mobile/desktop Chromium checks for the Trust pages.

The read-only published identity parity check compared IDs, slugs and categories only. It did not export profile names, biographies, photographs, or production D1 data.

The media-upload E2E workflow step was skipped in this run; this manifest does not claim that particular step passed.

## Production-readiness limitation

This is a verified staging/source snapshot, not authorization to deploy the complete dynamic website to production. Production Trust backend isolation remains unresolved: the public Trust hosts still need a dedicated non-staging Worker, D1, R2 and production secrets/bindings, followed by backup/restore, parity and rollback verification. The production deployment guard is expected to block cutover until these conditions are met.

## Data and deployment boundaries

- No production Worker, route, D1, R2 or secret was changed by this packaging branch.
- No Trustee or Seva Parivar record was edited, deleted, hidden, archived, unpublished or exported by this packaging work.
- No live D1/R2 data, secrets, user credentials or production database dump is included.
- The workspace branch is isolated from the existing staging and production deployment branch filters.
