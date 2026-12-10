# Production homepage deployment approval update — 11 December 2026

The Trust owner explicitly requested on 11 December 2026 that the main Ganga Seva Sangat website be made publish-ready and that the guarded Production release be attempted immediately.

This update authorizes only the limited static homepage deployment to the approved root website paths on `gangasevasangat.com`, using the static-only `gss-homepage` Worker. The release is conditional on every existing Production preflight, backend-isolation check, route guard, and post-deployment smoke test in `.github/workflows/deploy-gss-homepage.yml` passing. Any failed check must stop the release; do not bypass a guard.

## Approved current scope

Deploy the current `website-redesign-2026-11-23` branch static bundle, including nine HTML pages:
- `index.html`
- `seva-vistar.html`
- `sangat-seva.html`
- `sahyog-kendra.html`
- `seva-abhilekh.html`
- `sahyog.html`
- `trust-admin.html`
- `trustee-profile.html`
- `kashi-seva-assistance.html`

Also include the 16 approved root Gallery photographs, four existing service-document PDFs under the static assets package, required website assets, sitemap, robots file, and the approved root-site routes.

The current staging source includes the deferred Gallery video change. The latest staging build and source/package checks passed, but the staging smoke probe returned HTTP 302 at the staging root URL. That staging result is not represented as a successful full browser QA. Production deployment must still pass its own independent mandatory live preflight and post-deployment checks; no staging redirect or failed check may be ignored.

## Explicit Production boundaries

- Do not deploy or modify any Worker API implementation.
- Do not create, migrate, bind, or write to any Production D1 database.
- Do not change Production secrets, R2 buckets, DNS, or unrelated Worker routes.
- Do not attach the homepage Worker to `/api/*` or `/pdf/*`; those paths must remain on their existing handlers.
- Do not alter `app.gangasevasangat.com` or `assist.gangasevasangat.com` in this release. Their production app Worker, D1 database and media storage require a separate verified release path.
- Do not copy governance PDFs into the static bundle; preserve their existing approved Production routes.
- Do not bypass, weaken, or disable Cloudflare security or Access controls to make a deployment check pass.

## Mandatory stop conditions

Before deployment, verify the existing Production Trust API/database, public Trustee API, anonymous Admin authentication protection, existing public governance PDF routes, the canonical root Worker, and its dedicated non-staging D1/R2 bindings. If any preflight fails, stop before deploying or attaching any Production route.

After deployment, verify all nine live Trust pages, Gallery images, service documents, redirects, Trust API, Admin authentication, governance PDF routes, and confirm both app subdomains remain available and unchanged.

This approval-marker update activates the guarded Production workflow. It does not override any technical safety gate and does not authorize a subdomain or backend migration.

## 11 December 2026 — guarded diagnostic retry

The first guarded production attempt built and validated the nine-page static package and passed the Wrangler dry-run, but stopped at the existing live Trust API health preflight because the endpoint returned an empty/non-JSON body. No Production Worker or route was changed.

A read-only Cloudflare route/Worker/D1/R2 inventory and an HTTP diagnostic have now been added before the preflight. The next attempt must record the exact status, Location, Content-Type and Cloudflare Ray ID for the existing Trust API health URL. Do not deploy or attach routes unless the existing Trust backend is verified healthy and its dedicated non-staging D1/R2 bindings pass. A failed or redirected health endpoint remains a hard stop.

## 11 December 2026 — public-host routing and Access diagnostics

The latest read-only production preflight confirmed that `gangasevasangat.com/api/trust/health` returns HTTP 302 with `Content-Type: text/html` and redirects to the Cloudflare Access login host. No production homepage Worker or route was deployed.

The next guarded attempt will print the existing read-only Worker route/D1/R2 inventory and probe the public root and API paths on both `gangasevasangat.com` and `assist.gangasevasangat.com`. It will also inspect the Cloudflare Access application list using the deployment token. This is diagnostic only. Do not weaken authentication, create a public bypass, or change any route until the owning Access application and the exact intended public/admin path boundaries are known.

## 11 December 2026 — retry after diagnostic workflow correction

The route/Access diagnostic step was corrected so it runs as a separate read-only workflow step. This approval continues to authorize only the same guarded static Trust homepage scope. It does not authorize removing Cloudflare Access globally or weakening Admin protection. Public-host probes and the Access application inventory must be inspected before any policy change.

## 11 December 2026 — Access policy inspection only

The latest live inventory shows both public hostnames are intercepted by the Cloudflare Access application named `All Workers`. The production deployment token can list the app, but the saved SentinelX Access-policy reader does not have sufficient Access scopes. The next guarded run will attempt a read-only detail/policy inspection using the repository's deployment token. No Access rule, Worker custom domain, D1, R2, DNS record, or route may be changed until the exact policy scope and production backend plan are verified.

## 11 December 2026 — final read-only production database inventory

The read-only Cloudflare production inventory is being extended to print the names and IDs of the existing D1 databases and names of existing R2 buckets. This is to identify an already-provisioned dedicated production backend before creating any new resource or moving data. No Access rule or Worker custom domain is changed by this diagnostic.

## 11 December 2026 — read-only D1 schema inspection

The inventory shows existing non-staging databases named `gss_live` and `gss_kashi_seva_db`. A read-only query of `sqlite_master` will identify the table names in those two databases only. No customer rows, PII, or booking records are read or changed.
