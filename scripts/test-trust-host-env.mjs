#!/usr/bin/env node
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { trustEnvForRequest, isProductionTrustHost } from "../worker/trust-host-env.mjs";

const stageDb = { name: "gss_ksa_phase2_staging" };
const productionDb = { name: "gss_live" };
const stageMedia = { name: "gss-trust-media-staging" };
const productionMedia = { name: "gss-trust-media-production" };
const stageAdmin = "stage-admin-secret";
const productionAdmin = "production-admin-secret";
const ai = { binding: "AI" };
const assets = { binding: "ASSETS" };
const env = {
  DB: stageDb,
  TRUST_MEDIA_BUCKET: stageMedia,
  TRUST_ADMIN_KEY: stageAdmin,
  PRODUCTION_DB: productionDb,
  PRODUCTION_TRUST_MEDIA_BUCKET: productionMedia,
  PRODUCTION_TRUST_ADMIN_KEY: productionAdmin,
  AI: ai,
  ASSETS: assets
};

function select(host) {
  return trustEnvForRequest(new Request(`https://${host}/api/trust/health`), env);
}

for (const host of ["gangasevasangat.com", "www.gangasevasangat.com", "site.gangasevasangat.com"]) {
  const selected = select(host);
  assert.equal(selected.DB, productionDb, `${host} must select PRODUCTION_DB`);
  assert.equal(selected.TRUST_MEDIA_BUCKET, productionMedia, `${host} must select production R2`);
  assert.equal(selected.TRUST_ADMIN_KEY, productionAdmin, `${host} must select production Admin secret`);
  assert.equal(selected.GSS_TRUST_ENVIRONMENT, "production");
  assert.equal(selected.AI, ai, "AI binding remains available");
  assert.equal(selected.ASSETS, assets, "ASSETS binding remains available");
}
assert.equal(isProductionTrustHost("WWW.GANGASEVASANGAT.COM"), true);
assert.equal(isProductionTrustHost("staging.gangasevasangat.com"), false);

for (const host of [
  "staging.gangasevasangat.com",
  "gss-website-staging.sgangaseva.workers.dev",
  "assist.gangasevasangat.com",
  "unknown.example"
]) {
  const selected = select(host);
  assert.equal(selected.DB, stageDb, `${host} must not select production D1`);
  assert.equal(selected.TRUST_MEDIA_BUCKET, stageMedia, `${host} must not select production R2`);
  assert.equal(selected.TRUST_ADMIN_KEY, stageAdmin, `${host} must not select production Admin secret`);
  assert.equal(selected.GSS_TRUST_ENVIRONMENT, "staging");
}

// Critical fail-closed test: a missing production binding never falls back to staging.
const noProductionBinding = trustEnvForRequest(
  new Request("https://gangasevasangat.com/api/trust/health"),
  { DB: stageDb, TRUST_MEDIA_BUCKET: stageMedia, TRUST_ADMIN_KEY: stageAdmin }
);
assert.equal(noProductionBinding.DB, undefined);
assert.equal(noProductionBinding.TRUST_MEDIA_BUCKET, undefined);
assert.equal(noProductionBinding.TRUST_ADMIN_KEY, undefined);

// Static integration checks make sure the Worker actually uses the selector
// for every current binding access inside fetch(), rather than only testing
// the helper in isolation.
const here = dirname(fileURLToPath(import.meta.url));
const workerSource = await readFile(resolve(here, "../worker/index.js"), "utf8");
assert.ok(workerSource.includes('import { trustEnvForRequest } from "./trust-host-env.mjs";'));
const fetchBody = workerSource.slice(workerSource.indexOf("export default {"));
assert.ok(fetchBody.includes("const runtimeEnv = trustEnvForRequest(request, env);"));
assert.doesNotMatch(fetchBody, /\\benv\\.(?:DB|ASSETS|TRUST_ADMIN_KEY|TRUST_MEDIA_BUCKET)\\b/);
assert.doesNotMatch(fetchBody, /handleTrustApi\\(request, env,/);
assert.ok(workerSource.includes('environment: env.GSS_TRUST_ENVIRONMENT || "staging"'));

console.log("PASS: all three public production aliases select the dedicated production D1, R2 and Admin secret.");
console.log("PASS: staging, workers.dev and unknown hosts remain on the existing staging bindings.");
console.log("PASS: missing production bindings fail closed and never fall back to staging.");
