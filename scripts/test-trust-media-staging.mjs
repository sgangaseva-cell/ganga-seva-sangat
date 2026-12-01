import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const base = (process.env.TRUST_MEDIA_TEST_BASE || "https://gss-website-staging.sgangaseva.workers.dev").replace(/\/$/, "");
const adminKey = process.env.TRUST_ADMIN_KEY;
assert.ok(adminKey, "TRUST_ADMIN_KEY staging secret is required");

async function request(path, options = {}) {
  const response = await fetch(base + path, {
    ...options,
    headers: { Accept: "application/json", ...(options.headers || {}) },
    redirect: "manual"
  });
  return response;
}

async function json(response, label) {
  const value = await response.json().catch(() => ({}));
  assert.ok(response.ok && value.success !== false, label + ": HTTP " + response.status + " " + String(value.error || ""));
  return value;
}

const login = await json(await request("/api/trust/auth", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ key: adminKey })
}), "Trust Admin authentication");
assert.ok(login.token, "Trust Admin auth response must contain a token");
const auth = { Authorization: "Bearer " + login.token };
const suffix = randomUUID().slice(0, 8);
const title = "[STAGING QA] Trust media pipeline " + suffix;
const body = "Automated staging-only media upload verification. This record is archived and its media removed after the test.";
const updatePath = "/api/trust/admin/updates";
let updateId = "";
let mediaMayExist = false;

async function saveStatus(status) {
  const response = await request(updatePath + "/" + encodeURIComponent(updateId), {
    method: "PUT",
    headers: { ...auth, "Content-Type": "application/json" },
    body: JSON.stringify({
      title, body, event_date: "", event_time: "", location: "Staging QA",
      poster_url: "", external_url: "", status
    })
  });
  await json(response, "Set staging QA update status to " + status);
}

async function upload(bytes, contentType, filename) {
  const form = new FormData();
  form.append("media", new Blob([bytes], { type: contentType }), filename);
  const response = await request(updatePath + "/" + encodeURIComponent(updateId) + "/media", {
    method: "POST",
    headers: auth,
    body: form
  });
  const result = await json(response, "Upload " + contentType);
  mediaMayExist = true;
  assert.equal(result.id, updateId, "Upload must return the matching Trust Update ID");
  assert.equal(result.media_type, contentType.startsWith("video/") ? "VIDEO" : "IMAGE");
  assert.equal(result.media_size, bytes.byteLength);
  return result;
}

async function getAdminMedia() {
  return request(updatePath + "/" + encodeURIComponent(updateId) + "/media", { headers: auth });
}

async function getPublicMedia(headers = {}) {
  return request("/api/trust/updates/" + encodeURIComponent(updateId) + "/media", { headers });
}

try {
  const created = await json(await request(updatePath, {
    method: "POST",
    headers: { ...auth, "Content-Type": "application/json" },
    body: JSON.stringify({
      title, body, event_date: "", event_time: "", location: "Staging QA",
      poster_url: "", external_url: "", status: "DRAFT"
    })
  }), "Create temporary staging QA update");
  updateId = created.id;
  assert.match(updateId, /^TRU-[A-Z0-9-]+$/);

  const pngOne = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/Z5cAAAAASUVORK5CYII=", "base64");
  await upload(pngOne, "image/png", "staging-qa-one.png");

  const privateImage = await getAdminMedia();
  assert.equal(privateImage.status, 200, "Admin must be able to read the uploaded photo");
  assert.match(privateImage.headers.get("content-type") || "", /image\/png/i);
  assert.deepEqual(Buffer.from(await privateImage.arrayBuffer()), pngOne, "Uploaded photo bytes must be preserved in R2");
  assert.equal((await getPublicMedia()).status, 404, "Draft media must not be publicly accessible");

  await saveStatus("PUBLISHED");
  const firstPublic = await getPublicMedia();
  assert.equal(firstPublic.status, 200, "Published photo must be publicly served");
  assert.match(firstPublic.headers.get("content-type") || "", /image\/png/i);
  assert.deepEqual(Buffer.from(await firstPublic.arrayBuffer()), pngOne, "Public photo bytes must match the uploaded file");

  const pngTwo = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADUlEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC", "base64");
  await upload(pngTwo, "image/png", "staging-qa-replacement.png");
  const replaced = await getPublicMedia();
  assert.equal(replaced.status, 200, "Replacement photo must remain publicly served");
  assert.deepEqual(Buffer.from(await replaced.arrayBuffer()), pngTwo, "Replacing media must update the public object");

  const mp4 = Buffer.alloc(64);
  mp4.writeUInt32BE(64, 0);
  mp4.write("ftyp", 4, "ascii");
  mp4.write("isom", 8, "ascii");
  mp4.writeUInt32BE(0x200, 12);
  mp4.write("isomiso2", 16, "ascii");
  await upload(mp4, "video/mp4", "staging-qa-video.mp4");

  const videoHead = await request("/api/trust/updates/" + encodeURIComponent(updateId) + "/media", { method: "HEAD" });
  assert.equal(videoHead.status, 200, "Published video HEAD request must succeed");
  assert.match(videoHead.headers.get("content-type") || "", /video\/mp4/i);
  assert.equal(videoHead.headers.get("accept-ranges"), "bytes", "Video response must advertise byte-range support");
  assert.equal(Number(videoHead.headers.get("content-length")), mp4.length);

  const ranged = await getPublicMedia({ Range: "bytes=0-7" });
  assert.equal(ranged.status, 206, "Video range request must return 206 Partial Content");
  assert.equal(ranged.headers.get("content-range"), "bytes 0-7/64");
  assert.deepEqual(Buffer.from(await ranged.arrayBuffer()), mp4.subarray(0, 8));

  const removed = await json(await request(updatePath + "/" + encodeURIComponent(updateId) + "/media", {
    method: "DELETE",
    headers: auth
  }), "Remove uploaded staging media");
  assert.equal(removed.media_removed, true, "Media removal must confirm an existing object was removed");
  mediaMayExist = false;
  assert.equal((await getAdminMedia()).status, 404, "Removed media must no longer be available to Admin");
  assert.equal((await getPublicMedia()).status, 404, "Removed media must no longer be publicly available");

  await saveStatus("ARCHIVED");
  console.log("PASS: staging Trust media authentication, draft privacy, photo upload, public publish, replacement, MP4 upload, HEAD, byte-range streaming, remove, and archive cleanup.");
} finally {
  if (updateId) {
    if (mediaMayExist) {
      await request(updatePath + "/" + encodeURIComponent(updateId) + "/media", {
        method: "DELETE", headers: auth
      }).catch(() => {});
    }
    await saveStatus("ARCHIVED").catch(() => {});
  }
}
