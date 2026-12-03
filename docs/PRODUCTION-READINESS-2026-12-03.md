# GSS Production readiness — 3 December 2026

## Current verified release state

- The static Trust homepage was already deployed successfully by Production workflow run [47058227023](https://github.com/sgangaseva-cell/ganga-seva-sangat/actions/runs/47058227023).
- The latest Staging source is `189e3d31caf4c1671def13bef325f80bf5af86c3`; the isolated Staging Worker deployment and browser QA passed in run [47069343220](https://github.com/sgangaseva-cell/ganga-seva-sangat/actions/runs/47069343220).
- The Staging SEO/internal-link audit passed in run [47068828511](https://github.com/sgangaseva-cell/ganga-seva-sangat/actions/runs/47068828511).
- Staging now serves server-rendered Trustee profile metadata at `/trustees/{slug}`, redirects the old query URL, and generates the sitemap from currently published D1 records.
- Live Production sitemap currently contains only five fixed website URLs. It does not yet list the three published Trustee profile URLs.
- Live Production public API currently returns three Trustee records. At least two slug/name/role combinations and the static homepage roster need owner reconciliation before they are treated as final public identity data:
  - `TRT-BABU` / `babu-yadav` currently returns Aman Rai, role “कोषाध्यक्ष प्रभारी / Vise Treasurer”.
  - `TRT-SEVA-TEAM` / `aman-rai-gaurav-keshri` currently returns Gaurav Keshri, role “उपाध्याय / Vise president”.
  - The public static homepage separately lists Babu Yadav as Trustee and Aman Rai/Gaurav Keshri as Seva Volunteers.
  These may reflect historical slugs or old static copy; do not rename, publish, archive, or otherwise mutate Production records without owner confirmation.

## Release architecture gap

The existing Production workflow deploys `gss-homepage` as an Assets-only Worker. Its Wrangler config has no Worker entrypoint, D1 binding, or R2 binding. It does not deploy the updated `worker/index.js` code that implements server-rendered Trustee profiles and the D1-backed dynamic sitemap.

Therefore, the static-only workflow cannot by itself promote the complete Staging release. The exact Production Trust API Worker route owner, script settings, D1 binding, and R2 binding must first be inventoried. A separate guarded Worker release is required if the new server-rendered routes are to go live.

## Non-negotiable Production boundaries

- No Production D1 migration, write, seed change, row edit, or deletion in this readiness pass.
- No Production R2 bucket creation or write.
- No Production Worker deployment or route attachment in this readiness pass.
- No changes to `app.gangasevasangat.com`, `assist.gangasevasangat.com`, or other subdomains.
- Existing `/api/*` and `/pdf/*` handlers must remain intact.
- Keep the currently live static homepage Worker and its root paths until the Trust Worker route owner and precedence are verified.

## Required gates before a complete Production release

1. Complete the read-only Cloudflare inventory workflow and identify the exact Production Trust Worker and its current bindings.
2. Confirm the Production Trust D1 has the required Trust schema and published rows; do not assume Staging database identifiers or bucket names are Production values.
3. Reconcile the public Trustee roster, role labels, and profile slug/name combinations against owner-approved records.
4. Prepare a Worker deployment config that reuses only verified existing Production bindings; no migration is included.
5. Add only the necessary clean profile and sitemap routes after checking for conflicting existing patterns.
6. Run a final Production preflight for API health, Admin authentication, public governance PDFs, static website assets, and separate app subdomains.
7. Deploy only after a separate explicit approval for the Production Trust Worker code and route changes.

The Staging release workflow runs a read-only Production inventory after the Staging validation pass. It identifies current route owners, script bindings, D1 databases, and R2 buckets, then uploads a seven-day report artifact. This inventory uses GET requests only and does not deploy or mutate Production.
