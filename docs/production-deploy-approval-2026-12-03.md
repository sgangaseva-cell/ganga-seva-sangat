# Production homepage deployment approval — 3 December 2026

The Trust owner explicitly approved the limited Production website deployment after successful staging verification.

## Approved scope

Deploy the current validated Ganga Seva Sangat Trust static website to the approved root website paths on `gangasevasangat.com`, using the static-only `gss-homepage` Worker. The approved static bundle includes eight HTML pages, 16 root Gallery photographs, four existing service-document PDFs, website assets, sitemap, robots file and approved website routes.

Staging verification completed successfully in workflow run `47057637679` on branch `website-redesign-2026-11-23`, commit `c165c6a677cfd5bc0c0fa4388b36d92f2bcd19a1`. The Trust media upload, private/public delivery, replacement, video byte-range and deletion lifecycle test passed. Mobile and desktop browser QA passed.

## Production boundaries

- Do not deploy or modify any Worker API implementation.
- Do not create, migrate, bind, or write to any Production D1 database.
- Do not change Production secrets, R2 buckets, DNS, or unrelated Worker routes.
- Do not attach the new homepage Worker to `/api/*` or `/pdf/*`; those paths must remain on their existing handlers.
- Do not alter `app.gangasevasangat.com` or `assist.gangasevasangat.com`.
- Do not copy governance PDFs into the static bundle; preserve their existing approved Production routes.

## Mandatory preflight and post-deployment verification

Before deployment, verify the existing Production Trust API/database, public Trustee API, anonymous Admin auth protection and existing public governance PDF routes. If any preflight fails, stop before deploying or attaching any Production route.

After deployment, verify all live Trust pages, gallery images, service documents, redirects, Trust API, Admin authentication, governance PDF routes, and both separate app subdomains.

This approval-marker update activates the guarded Production workflow. Deployment is conditional on all mandatory preflight checks passing.
