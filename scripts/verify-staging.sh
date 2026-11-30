#!/usr/bin/env bash
set -euo pipefail

echo "[1/7] Check Wrangler version"
npx --yes wrangler@4.160.1 --version

echo "[2/7] Reject deprecated preview command"
if grep -RIn --exclude-dir=.git --exclude='verify-staging.sh' 'wrangler preview' .; then
  echo "FAIL: deprecated 'wrangler preview' command found."
  exit 1
fi
echo "PASS: no wrangler preview command."

echo "[3/7] Verify isolated staging config"
grep -q '^name = "gss-website-staging"$' wrangler.staging.toml
grep -q '^workers_dev = true$' wrangler.staging.toml
grep -q '^directory = "./dist"$' wrangler.staging.toml
if grep -Eq '(^main\s*=|\[\[?d1_databases|^routes\s*=|^route\s*=|^workers_dev\s*=\s*false)' wrangler.staging.toml; then
  echo "FAIL: staging config contains a Worker entrypoint, D1, or route binding."
  exit 1
fi
echo "PASS: isolated workers.dev-only config."

echo "[4/7] Verify six-page Trust source inventory"
for page in index.html seva-vistar.html sangat-seva.html sahyog-kendra.html seva-abhilekh.html sahyog.html; do
  test -s "$page" || { echo "FAIL: missing $page"; exit 1; }
done
test -s assets/css/redesign-2026.css
test -s assets/css/gss-glass-alignment.css
test -d assets
for pdf in \
  assets/docs/SKILL-DEVELOPMENT-EMPLOYMENT-COLLABORATION-PROGRAM.pdf \
  assets/docs/ACCOMMODATION-HOSPITALITY.pdf \
  assets/docs/CLOUD-KITCHEN.pdf \
  assets/docs/ADHYATMIK-SWADESHI-PRODUCTS.pdf; do
  test -s "$pdf" || { echo "FAIL: missing $pdf"; exit 1; }
done
echo "PASS: all six HTML pages, both shared CSS files and four PDFs exist."

echo "[5/7] Build static staging output"
npm run build:staging

echo "[6/7] Wrangler dry-run only"
npx --yes wrangler@4.160.1 deploy --dry-run --config wrangler.staging.toml

echo "[7/7] Confirm production safety boundary"
if grep -Eq 'gangasevasangat\.com|api\.gangasevasangat\.com|assist\.gangasevasangat\.com|d1_databases|\[vars\]|\[secrets\]' wrangler.staging.toml; then
  echo "FAIL: production hostname or binding found in staging config."
  exit 1
fi
echo "PASS: validation complete. No deployment was performed."
