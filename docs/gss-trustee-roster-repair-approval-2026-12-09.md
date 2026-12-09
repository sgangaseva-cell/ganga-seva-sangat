# GSS Trustee roster repair — approved scope

Date: 9 December 2026

The Trust explicitly requested that the Ganga Seva Sangat Trustee cards and their backend/frontend data be corrected to match the approved board, preserving the supplied mobile card design and validating the result through the live canonical hostname.

## Canonical public Trustee roster

| Sort | Record ID | Hindi name | English name | Hindi role | English role | Slug |
|---:|---|---|---|---|---|---|
| 10 | TRT-GAJANAND | गजानंद पांडेय (गौरव) | Gajanand Pandey (Gaurav) | अध्यक्ष | President | gajanand-pandey-gaurav |
| 20 | TRT-ABHISHEK | अभिषेक जायसवाल | Abhishek Jaiswal | सचिव | Secretary | abhishek-jaiswal |
| 30 | TRT-SHIVAM | शिवम् चौरसिया | Shivam Chaurasia | कोषाध्यक्ष | Treasurer | shivam-chaurasia |
| 40 | TRT-VISHAL | विशाल जायसवाल | Vishal Jaiswal | मीडिया प्रमुख | Media Lead | vishal-jaiswal |

The Vice President post remains vacant and must not be represented by a person card.

## Exact data repair allowed

- Restore the three existing canonical archived Trustee rows (TRT-ABHISHEK, TRT-SHIVAM, TRT-VISHAL) by using the existing Trust Admin API update → approve → publish flow, preserving their exact names, roles, slugs, sort order and existing portrait URLs.
- Keep the already-published President row (TRT-GAJANAND) unchanged.
- Archive only the two superseded Trustee entries TRT-BABU (Aman Rai) and TRT-SEVA-TEAM (Gaurav Keshari) through the existing Trust Admin API. Preserve rows and audit records; do not delete them.
- Keep the separate Babu Yadav SEVA_TEAM record (TRT-CD33654E8CFD49ED) unchanged. It is not a Trustee card and must remain available to the Seva Parivar feed.
- Do not invent bios or replace source portraits. The existing empty bio fields remain empty and the card UI must continue to hide the optional summary slot when no approved bio exists.

## Strict exclusions

No D1 schema migration, record deletion, enquiry/volunteer/seva-request/update change, photo upload, R2 object change, Cloudflare route/custom-domain change, production Worker deployment, or homepage HTML/CSS redesign is authorized by this repair. The current staging Worker is also the live root hostname's Trust API origin; therefore the Trust Admin API data changes will be visible on the canonical hostname. The workflow verifies both the root hostname and staging Worker return identical approved records.

## Final staging verification cycle — 9 December 2026

The isolated GSS Trust staging deployment completed successfully in workflow run `48214297830` on the approved source branch, commit `87e2ef0101f7cc4f82980833bfa2f5d38e6123db`. Its mobile and desktop Chromium QA passed, including the Trustee card glass overlays, service background crop, portrait loading, bio slot visibility, exact four-card carousel count, responsive pagination dots and all canonical Trustee/Seva Parivar profile routes.

The final repair workflow is triggered once more to perform an idempotent Admin API status check and compare the public Trustee and Seva Parivar APIs on both `gangasevasangat.com` and `gss-website-staging.sgangaseva.workers.dev`. Already-correct records are left unchanged. This run is verification only when the canonical roster is already present.

## Required validation

- Exactly four published records of profile_type TRUSTEE, in the canonical order and with exact English and Hindi names/roles.
- All four canonical profile pages return HTTP 200 and server-render the expected names.
- Portrait URLs load and background images load when a custom published background exists; role-specific approved gallery fallback backgrounds remain available.
- Mobile and desktop Chromium QA pass, including portrait/name/role/bio/profile CTA layout, glass overlays, crop, carousel, language toggle and profile dialog.
- Seva Parivar API remains healthy and its separate SEVA_TEAM entry is not changed.
- No production release or Cloudflare routing is part of this workflow.
