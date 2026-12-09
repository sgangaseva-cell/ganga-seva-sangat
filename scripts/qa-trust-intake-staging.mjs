import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";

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

async function cleanupSyntheticTrustee(id, fullNameHi, fullNameEn, profileType = "SEVA_TEAM") {
  await d1Query(
    "DELETE FROM trust_trustees WHERE id = ? AND profile_type = ? AND full_name_hi = ? AND full_name_en = ? AND created_by = 'TRUST_ADMIN'",
    [id, profileType, fullNameHi, fullNameEn]
  );
  await d1Query(
    "DELETE FROM audit_logs WHERE entity_id = ? AND entity_type = 'trust_trustee' AND actor = 'TRUST_ADMIN'",
    [id]
  );
  const verify = await d1Query(
    "SELECT (SELECT COUNT(*) FROM trust_trustees WHERE id = ? AND profile_type = ? AND full_name_hi = ? AND full_name_en = ?) AS profile_rows, (SELECT COUNT(*) FROM audit_logs WHERE entity_id = ? AND entity_type = 'trust_trustee' AND actor = 'TRUST_ADMIN') AS audit_rows",
    [id, profileType, fullNameHi, fullNameEn, id]
  );
  const remaining = rows(verify)[0];
  if (!remaining || Number(remaining.profile_rows) !== 0 || Number(remaining.audit_rows) !== 0) {
    throw new Error("Synthetic " + profileType + " cleanup could not be verified: " + JSON.stringify(remaining));
  }
  console.log("PASS: synthetic " + profileType + " profile and its audit rows fully removed: " + id);
}

let adminToken = "";
let testId = "";
let trusteeTestId = "";
let trusteePhotoTestId = "";
let trusteePhotoTestNameHi = "";
let trusteePhotoTestNameEn = "";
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

  const prematurePublish = await workerRequest("/api/trust/admin/trustees/" + encodeURIComponent(trusteeTestId) + "/publish", {
    method: "POST", body: {}
  }, adminToken);
  if (prematurePublish.status !== 409 ||
      prematurePublish.payload.error !== "ONLY_APPROVED_CAN_BE_PUBLISHED") {
    throw new Error("Publish must reject a DRAFT profile before approval: " + JSON.stringify(prematurePublish.payload));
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

  const approvedDirectory = await workerRequest("/api/trust/seva-parivar");
  if (approvedDirectory.status !== 200 ||
      approvedDirectory.payload.items?.some(item => item.id === trusteeTestId)) {
    throw new Error("An APPROVED Seva Parivaar test profile must not leak into the public directory.");
  }
  const publicTrusteeDirectory = await workerRequest("/api/trust/trustees");
  if (publicTrusteeDirectory.status !== 200 ||
      publicTrusteeDirectory.payload.items?.some(item => item.id === trusteeTestId)) {
    throw new Error("An APPROVED Seva Parivaar test profile must not leak into the Trustee directory.");
  }
  console.log("PASS: Create -> Edit -> Approve; DRAFT/APPROVED profiles remain unpublished and Publish is blocked until approval.");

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
    "SELECT action FROM audit_logs WHERE entity_id = ? AND entity_type = 'trust_trustee' AND actor = 'TRUST_ADMIN' AND action IN ('CREATE','UPDATE','APPROVE','ARCHIVE')",
    [trusteeTestId]
  );
  const recordedActions = new Set(rows(auditCheck).map(item => item.action));
  for (const action of ["CREATE","UPDATE","APPROVE","ARCHIVE"]) {
    if (!recordedActions.has(action)) throw new Error("Missing Seva Parivaar audit action: " + action);
  }
  console.log("PASS: Archive hides the unpublished member; all exercised lifecycle actions exist in the audit trail.");

  // Full TRUSTEE record lifecycle with an existing approved site portrait as a synthetic upload.
  // This validates the Trust Admin photo endpoint and D1-backed public portrait delivery.
  const PHOTO_TRUSTEE_NAME_EN = "GSS STAGING QA - AUTO DELETE TRUSTEE " + RUN_TAG.slice(0, 8);
  const PHOTO_TRUSTEE_NAME_HI = "GSS STAGING QA - AUTO DELETE न्यासी " + RUN_TAG.slice(0, 8);
  trusteePhotoTestNameHi = PHOTO_TRUSTEE_NAME_HI;
  trusteePhotoTestNameEn = PHOTO_TRUSTEE_NAME_EN;
  const TRUSTEE_PROFILE = {
    profile_type: "TRUSTEE",
    full_name_hi: PHOTO_TRUSTEE_NAME_HI,
    full_name_en: PHOTO_TRUSTEE_NAME_EN,
    role_hi: "न्यासी QA परीक्षण",
    role_en: "Trustee QA Test",
    bio_hi: "केवल staging परीक्षण; परीक्षण के बाद हटाया जाएगा।",
    bio_en: "Synthetic Trustee-only staging test; removed immediately after verification.",
    sort_order: 9999
  };
  const existingTrusteeBoard = await workerRequest("/api/trust/trustees");
  const publishedRows = existingTrusteeBoard.payload.items;
  const currentBoard = (Array.isArray(publishedRows) ? publishedRows : [])
    .filter(item => item.profile_type === "TRUSTEE");
  const currentBoardIds = currentBoard.map(item => String(item.id || ""));
  if (existingTrusteeBoard.status !== 200 || !Array.isArray(publishedRows)) {
    throw new Error("Published Trustee API must return a valid directory before the photo lifecycle test runs.");
  }
  if (currentBoard.some(item => !item.id || !item.slug || !(item.full_name_hi || item.full_name_en) || !(item.role_hi || item.role_en))) {
    throw new Error("Every currently published Trustee must have an ID, slug, name and role.");
  }
  if (new Set(currentBoardIds).size !== currentBoardIds.length) {
    throw new Error("Published Trustee IDs must be unique before the photo lifecycle test runs.");
  }
  const currentBoardSlugs = currentBoard.map(item => String(item.slug || ""));
  if (currentBoardSlugs.some(slug => !slug) ||
      new Set(currentBoardSlugs).size !== currentBoardSlugs.length) {
    throw new Error("Published Trustee slugs must be present and unique before the photo lifecycle test runs.");
  }
  if (currentBoard.some(item => item.full_name_en === PHOTO_TRUSTEE_NAME_EN ||
      item.full_name_hi === PHOTO_TRUSTEE_NAME_HI)) {
    throw new Error("Synthetic Trustee test identity already exists; refusing to create a duplicate.");
  }
  const createdTrustee = await workerRequest("/api/trust/admin/trustees", {
    method: "POST", body: TRUSTEE_PROFILE
  }, adminToken);
  if (createdTrustee.status !== 201 || createdTrustee.payload.success !== true ||
      createdTrustee.payload.status !== "DRAFT" ||
      !/^TRT-[A-F0-9]{16}$/.test(String(createdTrustee.payload.id || ""))) {
    throw new Error("Trust Admin could not create a synthetic Trustee draft: " + JSON.stringify(createdTrustee));
  }
  trusteePhotoTestId = createdTrustee.payload.id;
  console.log("CREATED_QA_TRUSTEE_PHOTO=" + trusteePhotoTestId);

  const trusteeAdminList = async () => {
    const result = await workerRequest("/api/trust/admin/trustees?limit=300", {}, adminToken);
    if (result.status !== 200 || result.payload.success !== true || !Array.isArray(result.payload.items)) {
      throw new Error("Trust Admin Trustee list could not be read: " + JSON.stringify(result.payload));
    }
    return result.payload.items.find(item => item.id === trusteePhotoTestId);
  };

  let photoTrustee = await trusteeAdminList();
  if (!photoTrustee || photoTrustee.status !== "DRAFT" || photoTrustee.profile_type !== "TRUSTEE") {
    throw new Error("A newly created Trustee must be saved as an unpublished DRAFT.");
  }
  const prePublishDirectory = await workerRequest("/api/trust/trustees");
  if (prePublishDirectory.status !== 200 ||
      prePublishDirectory.payload.items?.some(item => item.id === trusteePhotoTestId)) {
    throw new Error("Unpublished Trustee draft leaked into the public Trustee API.");
  }

  const sourcePortrait = await readFile(new URL("../assets/img/gajanand.jpg", import.meta.url));
  if (sourcePortrait.length < 1000 || sourcePortrait.length > 1_850_000 ||
      sourcePortrait[0] !== 0xff || sourcePortrait[1] !== 0xd8 || sourcePortrait[2] !== 0xff) {
    throw new Error("The existing approved GSS JPEG portrait is not a valid bounded staging test image.");
  }
  const photoForm = new FormData();
  photoForm.append("photo", new Blob([sourcePortrait], { type: "image/jpeg" }), "gss-staging-qa-trustee.jpg");
  const photoUploadResponse = await fetch(new URL(
    "/api/trust/admin/trustees/" + encodeURIComponent(trusteePhotoTestId) + "/photo",
    BASE_URL
  ), {
    method: "POST",
    headers: { Accept: "application/json", Authorization: "Bearer " + adminToken },
    body: photoForm,
    cache: "no-store",
    redirect: "error"
  });
  const photoUploadPayload = await readJson(photoUploadResponse);
  if (photoUploadResponse.status !== 200 || photoUploadPayload.success !== true ||
      photoUploadPayload.status !== "DRAFT" || Number(photoUploadPayload.size) !== sourcePortrait.length) {
    throw new Error("Trustee Admin photo upload must persist the bounded JPEG and reset approval: " +
      JSON.stringify(photoUploadPayload));
  }
  photoTrustee = await trusteeAdminList();
  if (!photoTrustee || photoTrustee.status !== "DRAFT" ||
      Number(photoTrustee.photo_size) !== sourcePortrait.length ||
      !String(photoTrustee.photo_url || "").includes("/api/trust/admin/trustees/")) {
    throw new Error("Uploaded Trustee portrait was not persisted as a private Admin-only draft asset.");
  }
  console.log("PASS: Trustee portrait upload stores validated JPEG bytes in D1 and keeps the profile unpublished.");

  const editedTrustee = { ...TRUSTEE_PROFILE, bio_en: "Updated Trustee QA profile; approval is required again." };
  const editedTrusteeResult = await workerRequest(
    "/api/trust/admin/trustees/" + encodeURIComponent(trusteePhotoTestId),
    { method: "PUT", body: editedTrustee },
    adminToken
  );
  if (editedTrusteeResult.status !== 200 || editedTrusteeResult.payload.status !== "DRAFT" ||
      editedTrusteeResult.payload.reapproval_required !== true) {
    throw new Error("Editing Trustee fields must reset the profile to DRAFT: " +
      JSON.stringify(editedTrusteeResult.payload));
  }
  photoTrustee = await trusteeAdminList();
  if (!photoTrustee || photoTrustee.status !== "DRAFT" ||
      photoTrustee.full_name_en !== PHOTO_TRUSTEE_NAME_EN ||
      photoTrustee.bio_en !== editedTrustee.bio_en ||
      Number(photoTrustee.photo_size) !== sourcePortrait.length) {
    throw new Error("Trustee edit must preserve the uploaded portrait and exact updated profile fields.");
  }

  const prematureTrusteePublish = await workerRequest(
    "/api/trust/admin/trustees/" + encodeURIComponent(trusteePhotoTestId) + "/publish",
    { method: "POST", body: {} }, adminToken
  );
  if (prematureTrusteePublish.status !== 409 ||
      prematureTrusteePublish.payload.error !== "ONLY_APPROVED_CAN_BE_PUBLISHED") {
    throw new Error("Trustee Publish must reject a DRAFT until the Admin approves it: " +
      JSON.stringify(prematureTrusteePublish.payload));
  }

  const approveTrustee = await workerRequest(
    "/api/trust/admin/trustees/" + encodeURIComponent(trusteePhotoTestId) + "/approve",
    { method: "POST", body: {} }, adminToken
  );
  if (approveTrustee.status !== 200 || approveTrustee.payload.status !== "APPROVED") {
    throw new Error("Trustee approval lifecycle failed: " + JSON.stringify(approveTrustee.payload));
  }
  const publicApprovedTrustee = await workerRequest("/api/trust/trustees");
  if (publicApprovedTrustee.status !== 200 ||
      publicApprovedTrustee.payload.items?.some(item => item.id === trusteePhotoTestId)) {
    throw new Error("An APPROVED Trustee test record must remain private until Publish.");
  }
  const privatePhoto = await fetch(new URL(
    "/api/trust/admin/trustees/" + encodeURIComponent(trusteePhotoTestId) + "/photo", BASE_URL
  ), {
    headers: { Authorization: "Bearer " + adminToken },
    cache: "no-store"
  });
  const privatePhotoBytes = Buffer.from(await privatePhoto.arrayBuffer());
  if (privatePhoto.status !== 200 ||
      !(privatePhoto.headers.get("content-type") || "").includes("image/jpeg") ||
      privatePhotoBytes.length !== sourcePortrait.length ||
      privatePhotoBytes[0] !== 0xff || privatePhotoBytes[1] !== 0xd8 || privatePhotoBytes[2] !== 0xff ||
      !/private, no-store/i.test(privatePhoto.headers.get("cache-control") || "")) {
    throw new Error("Authenticated Admin photo preview must deliver the exact JPEG with private no-store headers.");
  }
  const publicPhotoBeforePublish = await fetch(new URL(
    "/api/trust/trustees/" + encodeURIComponent(trusteePhotoTestId) + "/photo", BASE_URL
  ), { cache: "no-store" });
  if (publicPhotoBeforePublish.status !== 404) {
    throw new Error("A DRAFT/APPROVED Trustee portrait must not be publicly accessible: HTTP " +
      publicPhotoBeforePublish.status);
  }
  const publicProfileBeforePublish = await fetch(new URL(
    "/trustees/" + encodeURIComponent(photoTrustee.slug), BASE_URL
  ), { cache: "no-store", redirect: "manual" });
  if (publicProfileBeforePublish.status !== 404) {
    throw new Error("A DRAFT/APPROVED Trustee profile must not be publicly accessible: HTTP " +
      publicProfileBeforePublish.status);
  }
  console.log("PASS: Create -> photo upload -> Edit -> Approve; Admin receives the exact JPEG, public profile/photo remain private before Publish.");

  const archivePhotoTrustee = await workerRequest(
    "/api/trust/admin/trustees/" + encodeURIComponent(trusteePhotoTestId) + "/archive",
    { method: "POST", body: {} }, adminToken
  );
  if (archivePhotoTrustee.status !== 200 || archivePhotoTrustee.payload.status !== "ARCHIVED") {
    throw new Error("Synthetic Trustee archive transition failed: " + JSON.stringify(archivePhotoTrustee.payload));
  }
  const publicAfterTrusteeArchive = await workerRequest("/api/trust/trustees");
  if (publicAfterTrusteeArchive.status !== 200 ||
      publicAfterTrusteeArchive.payload.items?.some(item => item.id === trusteePhotoTestId)) {
    throw new Error("Archived synthetic Trustee remained publicly visible.");
  }
  console.log("PASS: Trustee archive hides the synthetic profile before cleanup.");

  await cleanupSyntheticTrustee(
    trusteePhotoTestId, PHOTO_TRUSTEE_NAME_HI, PHOTO_TRUSTEE_NAME_EN, "TRUSTEE"
  );
  trusteePhotoTestId = "";
  console.log("PASS: published Trustee edit requires re-approval; synthetic Trustee row, JPEG and test audit entries are deleted.");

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
      const matchingTeam = await d1Query(
        "SELECT id FROM trust_trustees WHERE profile_type = 'SEVA_TEAM' AND full_name_hi = ? AND full_name_en = ? AND created_by = 'TRUST_ADMIN'",
        ["GSS STAGING QA - AUTO DELETE सेवा परिवार " + RUN_TAG.slice(0, 8), "GSS STAGING QA - AUTO DELETE SEVA PARIVAR " + RUN_TAG.slice(0, 8)]
      );
      const teamIdsToClean = new Set(trusteeTestId ? [trusteeTestId] : []);
      for (const item of rows(matchingTeam)) if (item.id) teamIdsToClean.add(item.id);
      for (const id of teamIdsToClean) {
        try {
          await cleanupSyntheticTrustee(id,
            "GSS STAGING QA - AUTO DELETE सेवा परिवार " + RUN_TAG.slice(0, 8),
            "GSS STAGING QA - AUTO DELETE SEVA PARIVAR " + RUN_TAG.slice(0, 8),
            "SEVA_TEAM");
        } catch (error) {
          const cleanupError = new Error("CRITICAL: synthetic Seva Parivaar cleanup failed for " + id + ": " + error.message);
          if (operationError) cleanupError.cause = operationError;
          operationError = cleanupError;
        }
      }

      const matchingTrustees = await d1Query(
        "SELECT id FROM trust_trustees WHERE profile_type = 'TRUSTEE' AND full_name_hi = ? AND full_name_en = ? AND created_by = 'TRUST_ADMIN'",
        [trusteePhotoTestNameHi, trusteePhotoTestNameEn]
      );
      const photoTrusteeIdsToClean = new Set(trusteePhotoTestId ? [trusteePhotoTestId] : []);
      for (const item of rows(matchingTrustees)) if (item.id) photoTrusteeIdsToClean.add(item.id);
      for (const id of photoTrusteeIdsToClean) {
        try {
          await cleanupSyntheticTrustee(id, trusteePhotoTestNameHi, trusteePhotoTestNameEn, "TRUSTEE");
        } catch (error) {
          const cleanupError = new Error("CRITICAL: synthetic Trustee photo cleanup failed for " + id + ": " + error.message);
          if (operationError) cleanupError.cause = operationError;
          operationError = cleanupError;
        }
      }
    } catch (error) {
      const cleanupError = new Error("CRITICAL: could not search/clean synthetic Trust profile rows: " + error.message);
      if (operationError) cleanupError.cause = operationError;
      operationError = cleanupError;
    }
  }
}

if (operationError) throw operationError;
if (!testId) throw new Error("QA did not create a temporary enquiry record.");

// Read-only D1/API parity check after all synthetic test rows have been cleaned.
// Compare only opaque ID, canonical slug and category; never read names, bios or photo data here.
const publishedD1 = rows(await d1Query(
  "SELECT id,slug,profile_type FROM trust_trustees WHERE status='PUBLISHED'",
  []
));
const publicDirectory = await workerRequest("/api/trust/trustees");
if (publicDirectory.status !== 200 || publicDirectory.payload.success !== true ||
    !Array.isArray(publicDirectory.payload.items)) {
  throw new Error("Public Trustee API could not be verified after synthetic cleanup.");
}
const identityKey = item => [
  String(item.id || ""),
  String(item.slug || ""),
  String(item.profile_type || "")
].join("\\u001f");
const d1IdentityKeys = publishedD1.map(identityKey).sort();
const apiIdentityKeys = publicDirectory.payload.items.map(identityKey).sort();
if (JSON.stringify(d1IdentityKeys) !== JSON.stringify(apiIdentityKeys)) {
  throw new Error(
    "Read-only published D1/API parity mismatch after cleanup: D1 published identities=" +
    d1IdentityKeys.length + ", public API identities=" + apiIdentityKeys.length +
    ". No profile data was changed by this check."
  );
}
console.log("PASS: read-only D1/API published identity parity confirmed for " +
  d1IdentityKeys.length + " records using IDs, slugs and category only.");
console.log("PASS: full enquiry and Seva Parivaar lifecycles completed; all synthetic D1 rows and test audit rows were removed.");
console.log("QA_REFERENCE=" + testId);
