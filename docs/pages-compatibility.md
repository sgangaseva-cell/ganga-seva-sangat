# GitHub Pages compatibility alias

The public GitHub Pages URL `https://sgangaseva-cell.github.io/ganga-seva-sangat/` is a legacy access URL, not the canonical Trust website.

## Canonical destination

All page requests from the legacy Pages host redirect to `https://gangasevasangat.com`. The old URL remains live as a compatibility alias.

- Preserve the requested path, query string and fragment when the canonical site has an equivalent route.
- `#donate` maps to `#contact`; `#about` and `#main-content` map to `#seva`.
- `/sahyog.html` maps to `/sahyog-kendra.html`; `/seva.html` maps to `/seva-vistar.html`.
- Legacy query-form Trustee profiles map to clean profile URLs. Retired Aman Rai / Gaurav Keshari profile URLs map to the current Trustee directory. The legacy Babu Yadav path maps to the separate published Seva Parivar profile.
- Direct legacy asset URLs are retained where the asset is part of the existing `assets/` tree.

The Pages deployment publishes only a redirect document, a 404 compatibility redirect, crawler exclusion and the existing public asset tree. It must not upload the full repository, Worker code, migrations, CI scripts or internal documentation.

This alias must not change Cloudflare DNS, custom domains, Workers, routes or production D1/R2 resources.
