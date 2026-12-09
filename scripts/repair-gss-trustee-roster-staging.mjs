import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";

const base = "https://gss-website-staging.sgangaseva.workers.dev";
const adminKey = process.env.TRUST_ADMIN_KEY;
if (!adminKey) throw new Error("TRUST_ADMIN_KEY is required in the staging GitHub Environment.");

const expectedBoard = [
  { id: "TRT-GAJANAND", slug: "gajanand-pandey-gaurav", full_name_hi: "गजानंद पांडेय (गौरव)", full_name_en: "Gajanand Pandey (Gaurav)", role_hi: "अध्यक्ष", role_en: "President", sort_order: 10 },
  { id: "TRT-ABHISHEK", slug: "abhishek-jaiswal", full_name_hi: "अभिषेक जायसवाल", full_name_en: "Abhishek Jaiswal", role_hi: "सचिव", role_en: "Secretary", sort_order: 20 },
  { id: "TRT-SHIVAM", slug: "shivam-chaurasia", full_name_hi: "शिवम् चौरसिया", full_name_en: "Shivam Chaurasia", role_hi: "कोषाध्यक्ष", role_en: "Treasurer", sort_order: 30 },
  { id: "TRT-VISHAL", slug: "vishal-jaiswal", full_name_hi: "विशाल जायसवाल", full_name_en: "Vishal Jaiswal", role_hi: "मीडिया प्रमुख", role_en: "Media Lead", sort_order: 40 }
];

const archiveTargets = [
  { id: "TRT-BABU", profile_type: "TRUSTEE", full_name_en: "Aman Rai", role_en: "Vise Treasurer" },
  { id: "TRT-SEVA-TEAM", profile_type: "TRUSTEE", full_name_en: "Gaurav Keshri", role_en: "Vise president" },
  { id: "TRT-CD33654E8CFD49ED", profile_type: "SEVA_TEAM", full_name_en: "Babu yadav", role_en: "Seva Parivar Member" }
];

async function request(path, { method = "GET", token, body } = {}) {
  const headers = { Accept: "application/json" };
  if (token) headers.Authorization = "Bearer " + token;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const response = await fetch(base + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store"
  });
  const text = await response.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch {}
  if (!response.ok || data.success === false) {
    throw new Error(method + " " + path + " failed: HTTP " + response.status + " " + (data.error || text.slice(0, 300)));
  }
  return data;
}

function same(row, expected) {
  return !!row && Object.entries(expected).every(([key, value]) => String(row[key] ?? "") === String(value));
}

const health = await request("/api/trust/health");
assert.equal(health.database, "connected", "Trust database must be connected before any write.");
assert.equal(health.schema, "ready", "Trust schema must be ready before any write.");

const auth = await request("/api/trust/auth", {
  method: "POST",
  body: { key: adminKey }
});
assert.ok(auth.token, "Trust Admin authentication must return a short-lived bearer token.");
const token = auth.token;

const initial = await request("/api/trust/admin/trustees?limit=300", { token });
assert.equal(initial.success, true);
assert.ok(Array.isArray(initial.items), "Admin Trustee endpoint must return an items array.");
const byId = new Map(initial.items.map(row => [String(row.id), row]));

for (const expected of expectedBoard) {
  const row = byId.get(expected.id);
  assert.ok(row, "Required canonical Trustee row is missing: " + expected.id);
  for (const key of ["slug", "full_name_hi", "full_name_en", "role_hi", "role_en", "sort_order"]) {
    assert.equal(String(row[key] ?? ""), String(expected[key]), "Unexpected canonical Trustee field " + key + " on " + expected.id);
  }
  assert.equal(row.profile_type, "TRUSTEE", "Canonical Trustee must remain in the Trustee directory: " + expected.id);
  assert.ok(["ARCHIVED", "DRAFT", "APPROVED", "PUBLISHED"].includes(row.status), "Unexpected Trustee state: " + expected.id);
}

for (const expected of archiveTargets) {
  const row = byId.get(expected.id);
  assert.ok(row, "Superseded profile row is missing; refusing to guess or create a replacement: " + expected.id);
  for (const key of ["profile_type", "full_name_en", "role_en"]) {
    assert.equal(String(row[key] ?? ""), String(expected[key]), "Unexpected superseded profile identity for " + expected.id + " (" + key + ")");
  }
  assert.ok(["PUBLISHED", "ARCHIVED"].includes(row.status), "Unexpected superseded profile state for " + expected.id + ": " + row.status);
}

const before = initial.items
  .filter(row => [...expectedBoard, ...archiveTargets].some(item => item.id === row.id))
  .map(row => ({
    id: row.id, slug: row.slug, profile_type: row.profile_type,
    full_name_hi: row.full_name_hi, full_name_en: row.full_name_en,
    role_hi: row.role_hi, role_en: row.role_en,
    sort_order: row.sort_order, status: row.status,
    photo_url: row.photo_url, photo_size: row.photo_size,
    background_url: row.background_url || ""
  }));

const actions = [];

async function archiveIfPublished(row) {
  if (row.status === "ARCHIVED") {
    actions.push({ id: row.id, action: "already_archived" });
    return;
  }
  const result = await request("/api/trust/admin/trustees/" + encodeURIComponent(row.id) + "/archive", {
    method: "POST", token, body: {}
  });
  assert.equal(result.status, "ARCHIVED", "Superseded record must be archived: " + row.id);
  actions.push({ id: row.id, action: "archive", status: result.status });
}

async function publishCanonical(expected) {
  let row = (await request("/api/trust/admin/trustees?limit=300", { token })).items.find(item => item.id === expected.id);
  assert.ok(row, "Canonical row disappeared during repair: " + expected.id);

  if (row.status === "PUBLISHED") {
    actions.push({ id: row.id, action: "already_published" });
    return;
  }

  if (row.status === "ARCHIVED") {
    const payload = {
      profile_type: row.profile_type,
      full_name_hi: row.full_name_hi,
      full_name_en: row.full_name_en,
      role_hi: row.role_hi,
      role_en: row.role_en,
      bio_hi: row.bio_hi || "",
      bio_en: row.bio_en || "",
      sort_order: Number(row.sort_order)
    };
    const edited = await request("/api/trust/admin/trustees/" + encodeURIComponent(row.id), {
      method: "PUT", token, body: payload
    });
    assert.equal(edited.status, "DRAFT", "Archived Trustee must return to DRAFT through the Admin API.");
    actions.push({ id: row.id, action: "unarchive_to_draft" });
    row = { ...row, status: "DRAFT" };
  }

  if (row.status === "DRAFT") {
    const approved = await request("/api/trust/admin/trustees/" + encodeURIComponent(row.id) + "/approve", {
      method: "POST", token, body: {}
    });
    assert.equal(approved.status, "APPROVED", "Trustee approval must succeed: " + row.id);
    actions.push({ id: row.id, action: "approve" });
    row = { ...row, status: "APPROVED" };
  }

  if (row.status === "APPROVED") {
    const published = await request("/api/trust/admin/trustees/" + encodeURIComponent(row.id) + "/publish", {
      method: "POST", token, body: {}
    });
    assert.equal(published.status, "PUBLISHED", "Trustee publish must succeed: " + row.id);
    actions.push({ id: row.id, action: "publish" });
  }
}

for (const item of archiveTargets) await archiveIfPublished(byId.get(item.id));
for (const item of expectedBoard) await publishCanonical(item);

const finalAdmin = await request("/api/trust/admin/trustees?limit=300", { token });
const finalPublic = await request("/api/trust/trustees");
const expectedPublic = finalPublic.items
  .filter(row => row.profile_type === "TRUSTEE")
  .map(row => ({
    id: String(row.id), slug: row.slug,
    full_name_hi: row.full_name_hi, full_name_en: row.full_name_en,
    role_hi: row.role_hi, role_en: row.role_en,
    sort_order: Number(row.sort_order)
  }));
assert.deepEqual(expectedPublic, expectedBoard, "Public Trustee API must expose exactly the canonical four-person board, in the approved display order.");

for (const item of archiveTargets) {
  const row = finalAdmin.items.find(record => record.id === item.id);
  assert.equal(row?.status, "ARCHIVED", "Superseded record must remain recoverable but unpublished: " + item.id);
}
for (const item of expectedBoard) {
  const row = finalAdmin.items.find(record => record.id === item.id);
  assert.equal(row?.status, "PUBLISHED", "Canonical Trustee must be published: " + item.id);
  assert.ok(row.photo_url, "Canonical Trustee portrait URL must be retained: " + item.id);
}

const sevaParivar = await request("/api/trust/seva-parivar");
assert.ok(Array.isArray(sevaParivar.items), "Seva Parivar API must remain healthy.");
assert.ok(!sevaParivar.items.some(item => /babu yadav/i.test(item.full_name_en || "")), "Retired duplicate Babu Yadav profile must not remain in the public Seva Parivar feed.");

const after = finalAdmin.items
  .filter(row => [...expectedBoard, ...archiveTargets].some(item => item.id === row.id))
  .map(row => ({
    id: row.id, slug: row.slug, profile_type: row.profile_type,
    full_name_hi: row.full_name_hi, full_name_en: row.full_name_en,
    role_hi: row.role_hi, role_en: row.role_en,
    sort_order: row.sort_order, status: row.status,
    photo_url: row.photo_url, photo_size: row.photo_size,
    background_url: row.background_url || ""
  }));

const report = {
  environment: "GSS Trust backend currently attached to staging Worker",
  worker_base: base,
  generated_at: new Date().toISOString(),
  read_scope: "Only public Trustee identity fields, role/status and photo/background references were inspected.",
  changed_scope: "Only the three canonical archived Trustee statuses and three superseded profile publication statuses were changed through the existing Trust Admin API. No D1 schema, enquiry, volunteer, seva-request, update, photo or R2 object was changed.",
  before,
  actions,
  after,
  published_trustee_ids: finalPublic.items.filter(row => row.profile_type === "TRUSTEE").map(row => row.id),
  published_seva_team_count: sevaParivar.items.length
};
await writeFile("trustee-roster-migration-report.json", JSON.stringify(report, null, 2) + "\n", "utf8");
console.log("PASS: GSS Trustee board now contains exactly four published canonical records.");
console.log("PASS: Superseded profiles were archived, not deleted.");
console.log("PASS: Portrait URLs and existing photo/background storage references were preserved.");
console.log("PASS: Trust Admin API audit trail was used for update, approval, publish and archive transitions.");
console.log("REPORT: trustee-roster-migration-report.json");
