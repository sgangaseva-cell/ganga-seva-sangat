import assert from "node:assert/strict";

const base = (process.env.TRUST_STAGING_BASE_URL || "https://gangasevasangat.com").replace(/\/$/, "");
const request = (path) => fetch(base + path, { redirect: "manual", signal: AbortSignal.timeout(30000) });
const cacheControl = (response) => (response.headers.get("cache-control") || "").toLowerCase();

const home = await request("/");
assert.equal(home.status, 200, "Public homepage must return HTTP 200");
assert.match(cacheControl(home), /public/, "Public homepage must be browser-cacheable");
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
assert.match(cacheControl(image), /max-age=86400/, "Public images may use the one-day browser TTL");

const api = await request("/api/trust/health");
assert.match(cacheControl(api), /no-store/, "Trust API must remain uncached");

console.log("PASS: public HTML has a short browser TTL; CSS and public images are cacheable.");
console.log("PASS: Admin and Trust API remain no-store; existing Trust Worker header is present.");
