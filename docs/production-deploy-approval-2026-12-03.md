# Production homepage deployment approval — 2026-12-03

The user explicitly requested: “Shuru krein or mujhe deploy kr k live dikhaayein.”

## Approved scope

Deploy the current, fully validated Ganga Seva Sangat Trust static website to the approved root website paths on `gangasevasangat.com`, using the static-only `gss-homepage` Worker.

The approved static bundle includes eight HTML pages, the 16 root Gallery photographs, four existing service-document PDFs, the website assets, sitemap, robots file and existing redirects.

## Production boundaries

- Do not deploy or modify any Worker API implementation.
- Do not create, migrate, bind, or write to any Production D1 database.
- Do not change Production secrets, R2 buckets, DNS, or unrelated Worker routes.
- Do not attach the new homepage Worker to `/api/*` or `/pdf/*`; those paths must remain on their existing handlers.
- Do not alter `app.gangasevasangat.com` or `assist.gangasevasangat.com`.
- Do not copy governance PDFs into the static bundle; preserve their existing approved Production routes.

## Mandatory preflight

Before deployment, verify that the existing Production Trust API and database are healthy, the public Trustee API returns records, anonymous Admin reads are rejected, the Admin auth endpoint is configured, and both existing public governance PDF routes still serve PDF documents.

If any preflight fails, stop before deploying the static Worker or attaching any Production route. Do not bypass or weaken these checks.

## Post-deployment verification

Verify the live homepage, all eight HTML pages, all 16 root Gallery photographs, four service-document PDFs, redirects, current Dashashwamedh Ghat and accurate 80G status. Recheck the unchanged Production Trust API, Admin authentication guard, governance PDF routes, and both separate app subdomains.

## Workflow activation record

The guarded Production workflow is now present on the protected default branch. This document-only update activates the one-time `push` trigger. The workflow will build the approved staging branch and must pass its live Production API/PDF preflight before any Worker deployment or route attachment.
