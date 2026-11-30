# GSS Trust Website Production Release

Release date: 30 November 2026
Diagnostic rerun: includes direct workers.dev and custom-domain HTTP response inspection before release verification.

Release authorization: User explicitly approved production deployment in the active conversation.

Source branch: `website-redesign-2026-11-23`

Release contents:
- Six Trust website HTML pages
- Shared Glassmorphism stylesheets
- Site JavaScript, images and hero video
- Four service PDFs
- Sitemap and robots.txt

Production target: static Worker `gss-homepage`, using `wrangler.gss-homepage.toml`.

Route allowlist: homepage, the six HTML documents, `/assets/*`, `/sitemap.xml`, and `/robots.txt` on the confirmed canonical host `gangasevasangat.com` only. Unverified `www` and `site` aliases are not added.

Explicit exclusions: root `wrangler.toml`, production D1, Kashi Seva Assistance, alert/assist subdomains, API routes, and unrelated legacy paths.

Post-deployment verification: every allowlisted site page and asset must return HTTP 200; the preserved legacy `/seva.html` path, Kashi staging health endpoint, and assist subdomain must continue responding.

Route matching: static page and metadata routes use suffix wildcards so the paths continue to match when query strings are present. The allowlist remains limited to the named static paths.

Final staging QA: all six Trust pages passed mobile and desktop Chromium checks; mobile header/drawer, language and connect dropdowns, swipeable updates strip, volunteer search/profession filtering, all published trustee and volunteer cards, assets, PDFs, canonical redirects, image loading, horizontal overflow and JavaScript checks passed.

Release target: canonical host `gangasevasangat.com`; the separate Kashi Seva Assistance and assist subdomains are checked for availability and are not routed to the static site Worker.
