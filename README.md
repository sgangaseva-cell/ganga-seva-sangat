# Ganga Seva Sangat Trust — Website

This branch contains the Trust website redesign and its release workflow.

## Canonical public-site inventory

The static website consists of six HTML pages:

- `index.html` — homepage
- `seva-vistar.html` — seva initiatives
- `sangat-seva.html` — joining the Seva Sangat
- `sahyog-kendra.html` — support and collaboration
- `seva-abhilekh.html` — completed seva archive
- `sahyog.html` — legacy support page retained for compatibility

Shared files are served from `assets/` (CSS, JavaScript, images, video and PDFs). The static build also includes `sitemap.xml` and `robots.txt`.

## Visual system

The approved visual direction is the existing premium Glassmorphism theme, with the shared alignment layer at:

- `assets/css/redesign-2026.css`
- `assets/css/gss-glass-alignment.css`

The shared alignment layer is additive and intended to preserve page content and existing page functionality.

## Build and validation

```bash
npm run build:staging
node --check assets/js/main.js
npx wrangler deploy --dry-run --config wrangler.staging.toml
```

The build requires all six HTML pages, both theme stylesheets, all assets and all four service PDFs.

## Staging

The isolated static Worker is `gss-website-staging`:

```bash
npx wrangler deploy --config wrangler.staging.toml
```

Staging is hosted on its `workers.dev` address. The GitHub Actions workflow builds the full static bundle, syntax-checks the scripts, dry-runs Wrangler, deploys to isolated staging, smoke-tests the site, and runs Playwright on mobile and desktop viewports.

## Production release boundary

The production static Worker is `gss-homepage`, configured by `wrangler.gss-homepage.toml`. It has static assets only and no D1 binding. The production workflow routes only these explicit website paths to that Worker on the canonical host and its configured aliases:

- Homepage and the six HTML documents
- `/assets/*`
- `/sitemap.xml`
- `/robots.txt`

Unrelated paths, legacy endpoints, API paths, other subdomains, the Kashi Seva Assistance app, and D1 databases are outside this release's route allowlist and must remain on their existing services.

A manual workflow dispatch with `confirm_production_root_routes=yes` is the preferred release path. The automated push gate is restricted to the exact commit message `Deploy GSS Trust website to production`; ordinary commits do not deploy production.

## Production safety

- Never deploy with the root `wrangler.toml`; it is a separate Worker config with a D1 binding.
- Use only `wrangler.gss-homepage.toml` for the static public website Worker.
- Never attach D1, KV, R2, production vars or application secrets to `gss-homepage`.
- Never use a catch-all production route such as `gangasevasangat.com/*` for this static Worker.
- Do not delete or rewrite routes outside the explicit website path allowlist.
