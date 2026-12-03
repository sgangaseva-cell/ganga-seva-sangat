import { randomUUID } from "node:crypto";

const BASE = process.env.TRUST_STAGING_BASE_URL || "https://gss-website-staging.sgangaseva.workers.dev";
const ADMIN_KEY = process.env.TRUST_ADMIN_KEY || "";
const CF_TOKEN = process.env.CLOUDFLARE_API_TOKEN || "";
const ACCOUNT_ID = process.env.CLOUDFLARE_ACCOUNT_ID || "bbc6849ddd983e1ba61747f0a5984b02";
const DATABASE_ID = process.env.TRUST_D1_DATABASE_ID || "d7703aea-4a65-418f-bb58-754235485ad3";
const DATABASE_NAME = "gss_ksa_phase2_staging";
const MARKER = "GSS STAGING QA - AUTO DELETE";
const RUN_TAG = randomUUID().toUpperCase();
const FULL_NAME = MARKER + " " + RUN_TAG.slice(0, 8);
const MOBILE = "0000000000";
const EMAIL = "gss-staging-qa@example.invalid";
const MESSAGE = "SYNTHETIC STAGING QA ONLY; DO NOT CONTACT. Run " + RUN_TAG;
const BASE_URL = new URL(BASE);

if (BASE_URL.protocol !== "https:" || BASE_URL.hostname !== "gss-website-staging.sgangaseva.workers.dev") {
  throw new Error("Refusing to create test data outside the exact GSS staging Worker.");
}
if (!ADMIN_KEY || !CF_TOKEN || !ACCOUNT_ID || !DATABASE_ID) {
  throw new Error("Missing staging QA credentials or exact D1 target.");
}
if (DATABASE_NAME !== "gss_ksa_phase2_staging" || DATABASE_ID !== "d7703aea-4a65-418f-bb58-754235485ad3") {
  throw new Error("Refusing to run against an unexpected D1 database.");
}

async function readJson(response) {
  const raw = await response.text();
  let payload;
  try {
    payload = JSON.parse(raw || "{}");
  } catch {
    throw new Error("Invalid JSON from " + response.url + " (HTTP " + response.status + ").");
  }
  return payload;
}

async function workerRequest(path, options = {}, token = "") {
  const headers = {
    Accept: "application/json",
    ...(options.body ? { "Content-Type": "application/json" } : {}),
    ...(token ? { Authorization: "Bearer " + token } : {}),
    ...(options.headers || {})
  };
  const response = await fetch(new URL(path, BASE_URL), {
    method: options.method || "GET",
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
    cache: "no-store",
    redirect: "error"
  });
  return { status: response.status, payload: await readJson(response) };
}

async function d1Query(sql, params = []) {
  const url = "https://api.cloudflare.com/client/v4/accounts/" + ACCOUNT_ID +
    "/d1/database/" + DATABASE_ID + "/query";
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + CF_TOKEN,
      "Content-Type": "application/json",
      Accept: "application/json"
    },
    body: JSON.stringify({ sql, params }),
    cache: "no-store"
  });
  const payload = await readJson(response);
  if (!response.ok || payload.success !== true) {
    throw new Error("Staging D1 query failed (HTTP " + response.status + "): " +
      JSON.stringify(payload.errors || payload));
  }
  const statement = Array.isArray(payload.result) ? payload.result[0] : payload.result;
  if (!statement || statement.success === false) {
    throw new Error("Staging D1 statement did not succeed: " + JSON.stringify(statement));
  }
  return statement;
}

function rows(statement) {
  return Array.isArray(statement?.results) ? statement.results : [];
}

async function adminEnquiries(token) {
  const result = await workerRequest("/api/trust/admin/enquiries?limit=300", {}, token);
  if (result.status !== 200 || result.payload.success !== true || !Array.isArray(result.payload.items)) {
    throw new Error("Could not read Trust Admin Enquiries: HTTP " + result.status + " " +
      JSON.stringify(result.payload));
  }
  return result.payload.items;
}

async function findSyntheticRecordIds(token) {
  if (!token) return [];
  try {
    const items = await adminEnquiries(token);
    return items
      .filter(item => item.full_name === FULL_NAME &&
        item.mobile === MOBILE &&
        item.email === EMAIL &&
        item.message === MESSAGE &&
        item.source === "TRUST_WEBSITE")
      .map(item => item.id)
      .filter(id => /^TRQ-[A-F0-9]{16}$/.test(String(id)));
  } catch {
    return [];
  }
}

async function cleanupRecord(id) {
  // Delete only the exact synthetic QA record and its two record-linked log streams.
  await d1Query(
    "DELETE FROM trust_messages WHERE record_id = ? AND record_type = 'ENQUIRY' AND channel = 'WEB_FORM' AND created_by = 'TRUST_PUBLIC' AND body = ?",
    [id, MESSAGE]
  );
  await d1Query(
    "DELETE FROM trust_enquiries WHERE id = ? AND full_name = ? AND mobile = ? AND email = ? AND message = ? AND source = 'TRUST_WEBSITE'",
    [id, FULL_NAME, MOBILE, EMAIL, MESSAGE]
  );
  await d1Query(
    "DELETE FROM audit_logs WHERE entity_id = ? AND entity_type = 'trust_enquiry' AND actor IN ('TRUST_PUBLIC','TRUST_ADMIN')",
    [id]
  );
  const verification = await d1Query(
    "SELECT " +
      "(SELECT COUNT(*) FROM trust_enquiries WHERE id = ?) AS enquiries, " +
      "(SELECT COUNT(*) FROM trust_messages WHERE record_id = ? AND record_type = 'ENQUIRY') AS messages, " +
      "(SELECT COUNT(*) FROM audit_logs WHERE entity_id = ? AND entity_type = 'trust_enquiry') AS audit_rows",
    [id, id, id]
  );
  const remaining = rows(verification)[0];
  if (!remaining || Number(remaining.enquiries) !== 0 ||
      Number(remaining.messages) !== 0 || Number(remaining.audit_rows) !== 0) {
    throw new Error("Synthetic record cleanup could not be verified for " + id +
      ": " + JSON.stringify(remaining));
  }
  console.log("PASS: deleted QA record " + id + " and verified zero linked enquiry/message/audit rows.");
}

async function cleanupSyntheticTrustee(id, fullNameHi, fullNameEn) {
  await d1Query(
    "DELETE FROM trust_trustees WHERE id = ? AND profile_type = 'SEVA_TEAM' AND full_name_hi = ? AND full_name_en = ? AND created_by = 'TRUST_ADMIN'",
    [id, fullNameHi, fullNameEn]
  );
  await d1Query(
    "DELETE FROM audit_logs WHERE entity_id = ? AND entity_type = 'trust_trustee' AND actor = 'TRUST_ADMIN'",
    [id]
  );
  const verify = await d1Query(
    "SELECT (SELECT COUNT(*) FROM trust_trustees WHERE id = ? AND profile_type = 'SEVA_TEAM' AND full_name_hi = ? AND full_name_en = ?) AS profile_rows, (SELECT COUNT(*) FROM audit_logs WHERE entity_id = ? AND entity_type = 'trust_trustee' AND actor = 'TRUST_ADMIN') AS audit_rows",
    [id, fullNameHi, fullNameEn, id]
  );
  const remaining = rows(verify)[0];
  if (!remaining || Number(remaining.profile_rows) !== 0 || Number(remaining.audit_rows) !== 0) {
    throw new Error("Synthetic Seva Parivaar cleanup could not be verified: " + JSON.stringify(remaining));
  }
  console.log("PASS: synthetic Seva Parivaar profile and its audit rows fully removed: " + id);
}

let adminToken = "";
let testId = "";
let trusteeTestId = "";
let operationError = null;

try {
  const health = await workerRequest("/api/trust/health");
  if (health.status !== 200 || health.payload.success !== true ||
      health.payload.database !== "connected" || health.payload.schema !== "ready") {
    throw new Error("Staging Trust D1 health check failed: " + JSON.stringify(health));
  }
  console.log("PASS: exact staging Worker and Trust D1 health.");

  const login = await workerRequest("/api/trust/auth", {
    method: "POST",
    body: { key: ADMIN_KEY }
  });
  if (login.status !== 200 || login.payload.success !== true || !login.payload.token) {
    throw new Error("Trust Admin authentication failed: HTTP " + login.status + " " +
      JSON.stringify(login.payload));
  }
  adminToken = login.payload.token;

  const anonymousAdmin = await workerRequest("/api/trust/admin/enquiries?limit=1");
  if (anonymousAdmin.status !== 401) {
    throw new Error("Admin Enquiries must reject anonymous access; got HTTP " + anonymousAdmin.status);
  }
  console.log("PASS: Trust Admin authentication and anonymous-access guard.");

  // Confirm the D1 API token can run a read query before any test record is created.
  const d1Ready = await d1Query(
    "SELECT COUNT(*) AS count FROM sqlite_master WHERE type = 'table' AND name = 'trust_enquiries'"
  );
  if (Number(rows(d1Ready)[0]?.count) !== 1) {
    throw new Error("The exact staging D1 database does not contain trust_enquiries.");
  }

  // One real public form POST. Every field is synthetic and visibly marked QA-only.
  const submission = await workerRequest("/api/trust/enquiries", {
    method: "POST",
    body: {
      full_name: FULL_NAME,
      mobile: MOBILE,
      email: EMAIL,
      topic: "GENERAL",
      message: MESSAGE,
      consent: true
    }
  });
  if (submission.status !== 201 || submission.payload.success !== true ||
      submission.payload.status !== "NEW" ||
      !/^TRQ-[A-F0-9]{16}$/.test(String(submission.payload.id || ""))) {
    throw new Error("Public Trust Enquiry form did not create the expected QA record: HTTP " +
      submission.status + " " + JSON.stringify(submission.payload));
  }
  testId = submission.payload.id;
  console.log("CREATED_QA_RECORD=" + testId);
  console.log("PASS: public form POST created a synthetic NEW enquiry.");

  let enquiries = await adminEnquiries(adminToken);
  let entry = enquiries.find(item => item.id === testId);
  if (!entry || entry.full_name !== FULL_NAME || entry.mobile !== MOBILE ||
      entry.email !== EMAIL || entry.message !== MESSAGE || entry.status !== "NEW") {
    throw new Error("Admin Desk did not read the exact newly submitted enquiry.");
  }
  console.log("PASS: Admin Desk can view the submitted enquiry with matching fields.");

  const messages = await workerRequest("/api/trust/admin/messages?limit=500", {}, adminToken);
  if (messages.status !== 200 || messages.payload.success !== true ||
      !messages.payload.items?.some(item => item.record_id === testId &&
        item.record_type === "ENQUIRY" && item.body === MESSAGE &&
        item.created_by === "TRUST_PUBLIC")) {
    throw new Error("The inbound WEB_FORM message was not recorded for the QA enquiry.");
  }
  const audit = await workerRequest("/api/trust/admin/audit?limit=500", {}, adminToken);
  if (audit.status !== 200 || audit.payload.success !== true ||
      !audit.payload.items?.some(item => item.entity_id === testId &&
        item.entity_type === "trust_enquiry" && item.action === "CREATE")) {
    throw new Error("The enquiry CREATE action was not present in the Trust audit trail.");
  }
  console.log("PASS: inbound message log and CREATE audit entry.");

  const firstUpdate = await workerRequest(
    "/api/trust/admin/enquiries/" + encodeURIComponent(testId),
    { method: "PUT", body: { status: "IN_REVIEW" } },
    adminToken
  );
  if (firstUpdate.status !== 200 || firstUpdate.payload.success !== true ||
      firstUpdate.payload.status !== "IN_REVIEW") {
    throw new Error("Admin status update to IN_REVIEW failed: " + JSON.stringify(firstUpdate.payload));
  }
  enquiries = await adminEnquiries(adminToken);
  entry = enquiries.find(item => item.id === testId);
  if (!entry || entry.status !== "IN_REVIEW") {
    throw new Error("Admin Desk did not persist IN_REVIEW status.");
  }
  console.log("PASS: NEW -> IN_REVIEW status update.");

  const closeUpdate = await workerRequest(
    "/api/trust/admin/enquiries/" + encodeURIComponent(testId),
    { method: "PUT", body: { status: "CLOSED" } },
    adminToken
  );
  if (closeUpdate.status !== 200 || closeUpdate.payload.success !== true ||
      closeUpdate.payload.status !== "CLOSED") {
    throw new Error("Admin status update to CLOSED failed: " + JSON.stringify(closeUpdate.payload));
  }
  enquiries = await adminEnquiries(adminToken);
  entry = enquiries.find(item => item.id === testId);
  if (!entry || entry.status !== "CLOSED") {
    throw new Error("Admin Desk did not persist CLOSED status.");
  }
  console.log("PASS: IN_REVIEW -> CLOSED status update.");

  // Full Admin Desk Seva Parivaar lifecycle using an isolated synthetic row.
  const TEAM_FULL_NAME = "GSS STAGING QA - AUTO DELETE SEVA PARIVAR " + RUN_TAG.slice(0, 8);
  const TEAM_FULL_NAME_HI = "GSS STAGING QA - AUTO DELETE सेवा परिवार " + RUN_TAG.slice(0, 8);
  const TEAM_PROFILE = {
    profile_type: "SEVA_TEAM",
    full_name_hi: TEAM_FULL_NAME_HI,
    full_name_en: TEAM_FULL_NAME,
    role_hi: "सेवा परिवार QA परीक्षण",
    role_en: "Seva Parivaar QA Test",
    bio_hi: "केवल स्वचालित staging परीक्षण; परीक्षण के बाद हटाया जाएगा।",
    bio_en: "Synthetic staging-only QA profile; deleted after the test.",
    sort_order: 9999
  };
  const publicBefore = await workerRequest("/api/trust/seva-parivar");
  if (publicBefore.status !== 200 || publicBefore.payload.success !== true ||
      publicBefore.payload.items?.some(item => item.full_name_en === TEAM_FULL_NAME)) {
    throw new Error("Public Seva Parivaar endpoint failed its pre-test isolation check.");
  }
  const createdTeam = await workerRequest("/api/trust/admin/trustees", {
    method: "POST", body: TEAM_PROFILE
  }, adminToken);
  if (createdTeam.status !== 201 || createdTeam.payload.success !== true ||
      createdTeam.payload.status !== "DRAFT" || !/^TRT-[A-F0-9]{16}$/.test(String(createdTeam.payload.id || ""))) {
    throw new Error("Admin Desk could not create the synthetic Seva Parivaar draft: " + JSON.stringify(createdTeam));
  }
  trusteeTestId = createdTeam.payload.id;
  console.log("CREATED_QA_SEVA_TEAM=" + trusteeTestId);

  const listTeam = async () => {
    const result = await workerRequest("/api/trust/admin/trustees?limit=300", {}, adminToken);
    if (result.status !== 200 || result.payload.success !== true || !Array.isArray(result.payload.items)) {
      throw new Error("Admin Trustee Directory read failed: " + JSON.stringify(result.payload));
    }
    return result.payload.items.find(item => item.id === trusteeTestId);
  };
  let teamEntry = await listTeam();
  if (!teamEntry || teamEntry.status !== "DRAFT" || teamEntry.profile_type !== "SEVA_TEAM") {
    throw new Error("New Seva Parivaar member was not stored as an unpublished DRAFT.");
  }

  const editedTeam = { ...TEAM_PROFILE, bio_en: "Updated synthetic QA profile; still requires approval." };
  const edited = await workerRequest("/api/trust/admin/trustees/" + encodeURIComponent(trusteeTestId), {
    method: "PUT", body: editedTeam
  }, adminToken);
  if (edited.status !== 200 || edited.payload.status !== "DRAFT" || edited.payload.reapproval_required !== true) {
    throw new Error("Editing an entry must reset it to DRAFT and require approval: " + JSON.stringify(edited));
  }
  teamEntry = await listTeam();
  if (!teamEntry || teamEntry.status !== "DRAFT" || teamEntry.bio_en !== editedTeam.bio_en) {
    throw new Error("Seva Parivaar edit was not persisted as a DRAFT.");
  }

  const approved = await workerRequest("/api/trust/admin/trustees/" + encodeURIComponent(trusteeTestId) + "/approve", {
    method: "POST", body: {}
  }, adminToken);
  if (approved.status !== 200 || approved.payload.status !== "APPROVED") {
    throw new Error("Seva Parivaar approval transition failed: " + JSON.stringify(approved));
  }
  teamEntry = await listTeam();
  if (!teamEntry || teamEntry.status !== "APPROVED") throw new Error("Approved state did not persist.");

  const publicBeforePublish = await workerRequest("/api/trust/seva-parivar");
  if (publicBeforePublish.status !== 200 ||
      publicBeforePublish.payload.items?.some(item => item.id === trusteeTestId)) {
    throw new Error("Draft/approved Seva Parivaar entry leaked into the public directory.");
  }
  const draftHistory = await workerRequest("/api/trust/trustees/" + encodeURIComponent(teamEntry.slug) + "/history");
  if (draftHistory.status !== 404) {
    throw new Error("A non-published profile's edit history must remain private: HTTP " + draftHistory.status);
  }

  const published = await workerRequest("/api/trust/admin/trustees/" + encodeURIComponent(trusteeTestId) + "/publish", {
    method: "POST", body: {}
  }, adminToken);
  if (published.status !== 200 || published.payload.status !== "PUBLISHED") {
    throw new Error("Seva Parivaar publish transition failed: " + JSON.stringify(published));
  }
  const publicAfterPublish = await workerRequest("/api/trust/seva-parivar");
  if (publicAfterPublish.status !== 200 ||
      !publicAfterPublish.payload.items?.some(item => item.id === trusteeTestId &&
        item.full_name_en === TEAM_FULL_NAME && item.full_name_hi === TEAM_FULL_NAME_HI)) {
    throw new Error("Published Seva Parivaar member did not appear in the public API.");
  }
  const trusteeDirectory = await workerRequest("/api/trust/trustees");
  const publishedProfile = (trusteeDirectory.payload.items || []).find(item => item.id === trusteeTestId);
  if (trusteeDirectory.status !== 200 || !publishedProfile ||
      publishedProfile.bio_hi !== TEAM_PROFILE.bio_hi ||
      publishedProfile.bio_en !== editedTeam.bio_en ||
      publishedProfile.role_hi !== TEAM_PROFILE.role_hi ||
      publishedProfile.role_en !== TEAM_PROFILE.role_en) {
    throw new Error("The public D1 profile must contain every current edited name, role and bilingual bio.");
  }
  const publicHistory = await workerRequest("/api/trust/trustees/" + encodeURIComponent(publishedProfile.slug) + "/history");
  if (publicHistory.status !== 404) {
    throw new Error("Public Trustee edit-history endpoint must remain private: HTTP " + publicHistory.status);
  }
  const adminHistory = await workerRequest("/api/trust/trustees/" + encodeURIComponent(publishedProfile.slug) + "/history", {}, adminToken);
  const updateEvent = (adminHistory.payload.items || []).find(event => event.action === "UPDATE");
  const bioChange = updateEvent?.changes?.find(change => change.field === "bio_en");
  if (adminHistory.status !== 200 || adminHistory.payload.success !== true ||
      !bioChange || bioChange.before !== TEAM_PROFILE.bio_en || bioChange.after !== editedTeam.bio_en) {
    throw new Error("Authenticated Admin history must retain exact old and new values: " + JSON.stringify(adminHistory.payload));
  }
  console.log("PASS: public edit-history route is closed; authenticated Admin retains exact audit values.");
  console.log("PASS: Create -> Edit -> Approve -> Publish; public visibility starts only after publish.");

  const archived = await workerRequest("/api/trust/admin/trustees/" + encodeURIComponent(trusteeTestId) + "/archive", {
    method: "POST", body: {}
  }, adminToken);
  if (archived.status !== 200 || archived.payload.status !== "ARCHIVED") {
    throw new Error("Seva Parivaar archive transition failed: " + JSON.stringify(archived));
  }
  teamEntry = await listTeam();
  if (!teamEntry || teamEntry.status !== "ARCHIVED") throw new Error("Archived state did not persist.");
  const publicAfterArchive = await workerRequest("/api/trust/seva-parivar");
  if (publicAfterArchive.status !== 200 ||
      publicAfterArchive.payload.items?.some(item => item.id === trusteeTestId)) {
    throw new Error("Archived Seva Parivaar entry remained publicly visible.");
  }

  const auditCheck = await d1Query(
    "SELECT action FROM audit_logs WHERE entity_id = ? AND entity_type = 'trust_trustee' AND actor = 'TRUST_ADMIN' AND action IN ('CREATE','UPDATE','APPROVE','PUBLISH','ARCHIVE')",
    [trusteeTestId]
  );
  const recordedActions = new Set(rows(auditCheck).map(item => item.action));
  for (const action of ["CREATE","UPDATE","APPROVE","PUBLISH","ARCHIVE"]) {
    if (!recordedActions.has(action)) throw new Error("Missing Seva Parivaar audit action: " + action);
  }
  console.log("PASS: Archive hides the public member; all five lifecycle actions exist in the audit trail.");
} catch (error) {
  operationError = error;
} finally {
  const ids = new Set(testId ? [testId] : []);
  for (const candidate of await findSyntheticRecordIds(adminToken)) ids.add(candidate);
  for (const id of ids) {
    try {
      await cleanupRecord(id);
    } catch (error) {
      const cleanupError = new Error("CRITICAL: QA cleanup failed for " + id + ": " + error.message);
      if (operationError) cleanupError.cause = operationError;
      operationError = cleanupError;
    }
  }
  if (CF_TOKEN) {
    try {
      const matching = await d1Query(
        "SELECT id FROM trust_trustees WHERE profile_type = 'SEVA_TEAM' AND full_name_hi = ? AND full_name_en = ? AND created_by = 'TRUST_ADMIN'",
        ["GSS STAGING QA - AUTO DELETE सेवा परिवार " + RUN_TAG.slice(0, 8), "GSS STAGING QA - AUTO DELETE SEVA PARIVAR " + RUN_TAG.slice(0, 8)]
      );
      const idsToClean = new Set(trusteeTestId ? [trusteeTestId] : []);
      for (const item of rows(matching)) if (item.id) idsToClean.add(item.id);
      for (const id of idsToClean) {
        try {
          await cleanupSyntheticTrustee(id,
            "GSS STAGING QA - AUTO DELETE सेवा परिवार " + RUN_TAG.slice(0, 8),
            "GSS STAGING QA - AUTO DELETE SEVA PARIVAR " + RUN_TAG.slice(0, 8));
        } catch (error) {
          const cleanupError = new Error("CRITICAL: synthetic Seva Parivaar cleanup failed for " + id + ": " + error.message);
          if (operationError) cleanupError.cause = operationError;
          operationError = cleanupError;
        }
      }
    } catch (error) {
      const cleanupError = new Error("CRITICAL: could not search/clean synthetic Seva Parivaar rows: " + error.message);
      if (operationError) cleanupError.cause = operationError;
      operationError = cleanupError;
    }
  }
}

if (operationError) throw operationError;
if (!testId) throw new Error("QA did not create a temporary enquiry record.");
console.log("PASS: full enquiry and Seva Parivaar lifecycles completed; all synthetic D1 rows and test audit rows were removed.");
console.log("QA_REFERENCE=" + testId);
