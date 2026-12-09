import assert from "node:assert/strict";

const base = (process.env.TRUST_STAGING_BASE_URL || "https://gangasevasangat.com").replace(/\/$/, "");
const request = (path) => fetch(base + path, { redirect: "manual", signal: AbortSignal.timeout(30000) });
const cacheControl = (response) => (response.headers.get("cache-control") || "").toLowerCase();

const home = await request("/");
assert.equal(home.status, 200, "Public homepage must return HTTP 200");
assert.match(cacheControl(home), /public/, "Public homepage must be cacheable");
assert.match(cacheControl(home), /max-age=60/, "Public homepage must use a short 60-second browser TTL");
assert.equal(home.headers.get("x-gss-html-source"), "gss-website-staging", "Homepage must still be served by the existing Trust Worker");

const admin = await request("/trust-admin.html");
assert.equal(admin.status, 200, "Admin login page must remain reachable");
assert.match(cacheControl(admin), /no-store/, "Admin page must never enter a shared/browser cache");

const css = await request("/assets/css/style.css");
assert.equal(css.status, 200, "Primary stylesheet must remain reachable");
assert.match(cacheControl(css), /public/, "Static CSS must be cacheable");
assert.match(cacheControl(css), /max-age=300/, "CSS/JS must use the short cache policy");

const image = await request("/assets/img/hero-kashi.jpg");
assert.equal(image.status, 200, "Hero image must remain reachable");
assert.match(cacheControl(image), /public/, "Public image must be cacheable");
assert.match(cacheControl(image), /max-age=86400/, "Public images may use the one-day cache policy");

const api = await request("/api/trust/health");
assert.match(cacheControl(api), /no-store/, "Trust API must remain uncached");

const probePath = "/?gss_perf_probe=" + Date.now();
const first = await request(probePath);
assert.equal(first.status, 200, "Cache probe first request must succeed");
let second = await request(probePath);
for (let attempt = 0; attempt < 5 && second.headers.get("x-gss-edge-cache") !== "HIT"; attempt += 1) {
  await new Promise((resolve) => setTimeout(resolve, 150));
  second = await request(probePath);
}
assert.equal(second.headers.get("x-gss-edge-cache"), "HIT", "Repeated public homepage request must hit the existing Worker edge cache");

console.log("PASS: public HTML has a short TTL; repeated homepage requests use the existing Worker edge cache.");
console.log("PASS: CSS and public images are cacheable; Admin and Trust API remain no-store.");
