# Project Workspace

This is a separate workspace area for project handover and future projects. It is not referenced by the live website or either deployment workflow.

## Layout

- `projects/gss-trust-website/` — release manifest for the verified Ganga Seva Sangat Trust website snapshot.
- `projects/next-project/` — clean placeholder for a separate project.
- `projects/next-project/data/` — reserved for project-specific, non-sensitive data and documentation.

## Data safety

Do not commit production database exports, trustee/volunteer personal records, donation or financial records, API tokens, passwords, private keys, or environment files here. Keep operational records in the approved access-controlled system and use encrypted, permission-limited backups. The release snapshot intentionally contains source code and QA evidence references, not live D1/R2 data.

The existing website source remains at the repository root. Do not duplicate it under this workspace; use the release manifest to identify the exact source commit.
