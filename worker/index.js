const APP_ORIGINS = new Set([
  "https://gss-website-staging.sgangaseva.workers.dev",
  "https://ksa-staging-rc.sgangaseva.workers.dev"
]);
const TOKEN_TTL = 15 * 60;
const JSON_HEADERS = { "Content-Type": "application/json", "Cache-Control": "no-store" };

function cors(origin = "") {
  if (!APP_ORIGINS.has(origin)) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Vary": "Origin"
  };
}

function out(data, status = 200, origin = "") {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...JSON_HEADERS, ...cors(origin) }
  });
}

function id(prefix) {
  return `${prefix}-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
}

function clean(value, max = 1000) {
  return String(value ?? "").trim().slice(0, max);
}

function normalizeAdminKey(value) {
  const normalized = String(value ?? "").trim();
  if (!normalized || normalized.length > 4096) return null;
  return normalized;
}

function timingSafeStringEqual(left, right) {
  const a = new TextEncoder().encode(left);
  const b = new TextEncoder().encode(right);
  const length = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < length; i++) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diff === 0;
}

async function parse(req) {
  try { return await req.json(); } catch { return {}; }
}

function base64url(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function hex(bytes) {
  return [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, "0")).join("");
}

async function hmac(secret, data) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data)));
}

async function makeToken(secret) {
  const exp = Math.floor(Date.now() / 1000) + TOKEN_TTL;
  const nonce = base64url(crypto.getRandomValues(new Uint8Array(12)));
  const payload = `${exp}.${nonce}`;
  return `${payload}.${hex(await hmac(secret, payload))}`;
}

async function authorized(req, env) {
  const configuredKey = normalizeAdminKey(env.GSS_ADMIN_KEY);
  if (!configuredKey) return false;
  const header = req.headers.get("Authorization") || "";
  if (!header.startsWith("Bearer ")) return false;
  const parts = header.slice(7).trim().split(".");
  if (parts.length !== 3) return false;

  const exp = Number(parts[0]);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;

  const expected = hex(await hmac(configuredKey, `${parts[0]}.${parts[1]}`));
  const got = parts[2];
  if (got.length !== expected.length) return false;

  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= got.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

async function columns(env, table) {
  const result = await env.DB.prepare(`PRAGMA table_info(${table})`).all();
  return new Set((result.results || []).map(row => row.name));
}

async function addMissingColumns(env, table, definitions) {
  const existing = await columns(env, table);
  for (const [name, definition] of Object.entries(definitions)) {
    if (!existing.has(name)) {
      try {
        await env.DB.prepare(`ALTER TABLE ${table} ADD COLUMN ${name} ${definition}`).run();
      } catch (err) {
        if (!String(err?.message || err).toLowerCase().includes("duplicate column")) throw err;
      }
    }
  }
}

async function tableSQL(env, table) {
  const r = await env.DB.prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?`).bind(table).first();
  return String(r?.sql || '');
}

async function ensureSchema(env) {
  // Existing GSS tables are preserved. Missing columns are added only when absent.
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS people (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    mobile TEXT NOT NULL,
    alternate_mobile TEXT DEFAULT '',
    city TEXT DEFAULT '',
    consent_status INTEGER NOT NULL DEFAULT 0,
    consent_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`).run();

  await addMissingColumns(env, "people", {
    role: "TEXT DEFAULT ''",
    member_type: "TEXT DEFAULT ''",
    seva_kshetra: "TEXT DEFAULT ''",
    photo_url: "TEXT DEFAULT ''",
    status: "TEXT DEFAULT 'ACTIVE'",
    display_order: "INTEGER DEFAULT 0",
    active: "INTEGER DEFAULT 1",
    whatsapp: "TEXT DEFAULT ''",
    updated_by: "TEXT DEFAULT ''",
    service_dimensions: "TEXT DEFAULT ''",
    availability: "TEXT DEFAULT 'AVAILABLE'",
    carousel_active: "INTEGER DEFAULT 1",
    private_notes: "TEXT DEFAULT ''"
  });

  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS seva_records (
    id TEXT PRIMARY KEY,
    record_code TEXT NOT NULL UNIQUE,
    person_id TEXT,
    seva_type TEXT NOT NULL,
    seva_date TEXT,
    preferred_date TEXT,
    notes TEXT,
    source TEXT NOT NULL DEFAULT 'KASHI_SEVA_ASSISTANT',
    status TEXT NOT NULL DEFAULT 'NEW',
    assigned_admin_id TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    completed_at TEXT
  )`).run();

  await addMissingColumns(env, "seva_records", {
    requester_name: "TEXT DEFAULT ''",
    requester_mobile: "TEXT DEFAULT ''",
    requester_whatsapp: "TEXT DEFAULT ''",
    location: "TEXT DEFAULT ''",
    message: "TEXT DEFAULT ''",
    assigned_to: "TEXT DEFAULT ''",
    assigned_at: "TEXT",
    closed_at: "TEXT"
  });

  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    direction TEXT NOT NULL,
    wa_id TEXT DEFAULT '',
    from_number TEXT DEFAULT '',
    to_number TEXT DEFAULT '',
    message_type TEXT DEFAULT 'text',
    body TEXT DEFAULT '',
    caption TEXT DEFAULT '',
    media_id TEXT DEFAULT '',
    context_id TEXT DEFAULT '',
    raw_json TEXT DEFAULT '',
    received_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    status TEXT DEFAULT 'RECEIVED'
  )`).run();

  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    actor TEXT DEFAULT 'ADMIN',
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT DEFAULT '',
    details_json TEXT DEFAULT '',
    created_at TEXT NOT NULL
  )`).run();

  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS gss_updates (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    event_date TEXT DEFAULT '',
    location TEXT DEFAULT '',
    status TEXT DEFAULT 'DRAFT',
    notify INTEGER DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`).run();
  await addMissingColumns(env, "gss_updates", { event_date: "TEXT DEFAULT ''", location: "TEXT DEFAULT ''", status: "TEXT DEFAULT 'DRAFT'", notify: "INTEGER DEFAULT 0", updated_at: "TEXT DEFAULT ''" });
  await env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_gss_updates_status_date ON gss_updates(status, created_at)`).run();

  await env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_people_active_order ON people(active, display_order)`).run();
  await env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_seva_records_status ON seva_records(status)`).run();
  await env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_seva_records_created ON seva_records(created_at)`).run();
  await addMissingColumns(env, "messages", {
    request_id: "TEXT DEFAULT ''",
    member_id: "TEXT DEFAULT ''",
    contact_name: "TEXT DEFAULT ''"
  });

  await env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_messages_received ON messages(received_at)`).run();

  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS pitra_families (id TEXT PRIMARY KEY, family_name TEXT NOT NULL, gotra TEXT DEFAULT '', contact_person TEXT NOT NULL, mobile TEXT NOT NULL, city TEXT DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL, status TEXT DEFAULT 'active', reference_id TEXT UNIQUE)`).run();
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS pitra_ancestors (id TEXT PRIMARY KEY, family_id TEXT NOT NULL, name TEXT NOT NULL, relation TEXT DEFAULT '', shraddha_date TEXT DEFAULT '', notes TEXT DEFAULT '', created_at TEXT NOT NULL)`).run();
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS pitra_service_requests (id TEXT PRIMARY KEY, family_id TEXT DEFAULT '', family_name TEXT DEFAULT '', contact_person TEXT DEFAULT '', mobile TEXT DEFAULT '', city TEXT DEFAULT '', gotra TEXT DEFAULT '', ancestor_name TEXT DEFAULT '', relation TEXT DEFAULT '', shraddha_tithi TEXT DEFAULT '', service TEXT DEFAULT '', note TEXT DEFAULT '', consent INTEGER DEFAULT 0, status TEXT DEFAULT 'New', created_at TEXT NOT NULL, updated_at TEXT NOT NULL, reference_id TEXT UNIQUE)`).run();
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS pitra_service_records (id TEXT PRIMARY KEY, request_id TEXT, service_type TEXT, service_date TEXT, status TEXT, documentation TEXT, reference_id TEXT UNIQUE)`).run();
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS pitra_smriti_records (id TEXT PRIMARY KEY, family_id TEXT, ancestor_name TEXT, service TEXT, service_date TEXT, reference_id TEXT UNIQUE, created_at TEXT NOT NULL)`).run();
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS pitra_content (key TEXT PRIMARY KEY, value TEXT, updated_by TEXT DEFAULT '', updated_at TEXT NOT NULL)`).run();
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS pitra_consents (id TEXT PRIMARY KEY, family_id TEXT, consent_text TEXT, ip_hash TEXT DEFAULT '', created_at TEXT NOT NULL)`).run();
  await env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_pitra_families_ref ON pitra_families(reference_id)`).run();
  await env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_pitra_requests_status ON pitra_service_requests(status)`).run();
  await env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_pitra_ancestors_family ON pitra_ancestors(family_id)`).run();
}

async function audit(env, action, entityType, entityId, details = {}) {
  await env.DB.prepare(`
    INSERT INTO audit_logs(id,actor,action,entity_type,entity_id,details_json,created_at)
    VALUES(?,?,?,?,?,?,?)
  `).bind(
    id("AUD"), "ADMIN", action, entityType, entityId,
    JSON.stringify(details), new Date().toISOString()
  ).run();
}

function recordCode() {
  const d = new Date();
  const date = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}`;
  return `GSS-REQ-${date}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
}

function storageStatusFor(sql, desired) {
  if (desired !== "NEW") return desired;
  return /CHECK\s*\(\s*status\s+IN[^)]*\bNEW\b/i.test(sql) ? "NEW" : "PENDING";
}

function apiStatusFromStorage(status) {
  return status === "PENDING" ? "NEW" : status;
}

async function sendWhatsApp(to, body, env) {
  if (!env.WHATSAPP_ACCESS_TOKEN || !env.WHATSAPP_PHONE_NUMBER_ID) {
    throw new Error("WhatsApp Cloud API is not configured");
  }
  const response = await fetch(`https://graph.facebook.com/v23.0/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.WHATSAPP_ACCESS_TOKEN}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to,
      type: "text",
      text: { body }
    })
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message || "WhatsApp send failed");
  return data;
}

async function handleWhatsAppWebhook(req, env) {
  if (req.method === "GET") {
    const url = new URL(req.url);
    if (!env.WHATSAPP_VERIFY_TOKEN || url.searchParams.get("hub.verify_token") !== env.WHATSAPP_VERIFY_TOKEN) {
      return new Response("Forbidden", { status: 403 });
    }
    return new Response(url.searchParams.get("hub.challenge") || "", { status: 200 });
  }

  const raw = await req.text();
  // Meta webhook signature validation. Configure WHATSAPP_APP_SECRET as a Worker secret before enabling webhook traffic.
  if (!env.WHATSAPP_APP_SECRET) return new Response("webhook signature secret not configured", { status: 503 });
  const supplied = req.headers.get("X-Hub-Signature-256") || "";
  const expected = "sha256=" + hex(await hmac(env.WHATSAPP_APP_SECRET, raw));
  if (supplied.length !== expected.length) return new Response("invalid signature", { status: 401 });
  let signatureDiff = 0;
  for (let i=0;i<expected.length;i++) signatureDiff |= supplied.charCodeAt(i) ^ expected.charCodeAt(i);
  if (signatureDiff !== 0) return new Response("invalid signature", { status: 401 });
  let payload;
  try { payload = JSON.parse(raw); } catch { return new Response("bad json", { status: 400 }); }

  const now = new Date().toISOString();
  const writes = [];
  for (const entry of payload.entry || []) {
    for (const change of entry.changes || []) {
      const value = change.value || {};
      for (const message of value.messages || []) {
        const messageId = clean(message.id,160);
        if (!messageId) continue;
        const from = message.from || "";
        let body = "", caption = "", mediaId = "";
        if (message.type === "text") body = message.text?.body || "";
        else {
          caption = message.image?.caption || message.video?.caption || message.document?.caption || "";
          mediaId = message.image?.id || message.video?.id || message.audio?.id || message.document?.id || message.sticker?.id || "";
        }
        // Pair the dedup insert and message insert in one D1 batch transaction.
        // SQLite changes() is 1 only when this message ID was newly claimed.
        writes.push(env.DB.prepare(`INSERT OR IGNORE INTO whatsapp_webhook_dedup(message_id,received_at) VALUES(?,?)`).bind(messageId,now));
        writes.push(env.DB.prepare(`
          INSERT INTO messages(
            id,direction,wa_id,from_number,to_number,message_type,body,caption,media_id,context_id,
            raw_json,received_at,created_at,status
          ) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE changes() = 1
        `).bind(
          id("MSG"), "IN", from, from, env.WHATSAPP_PHONE_NUMBER_ID || "",
          message.type || "text", body, caption, mediaId, message.context?.id || "",
          JSON.stringify(message), message.timestamp ? new Date(Number(message.timestamp) * 1000).toISOString() : now,
          now, "RECEIVED"
        ));
      }
    }
  }
  if (writes.length) await env.DB.batch(writes);
  return new Response("EVENT_RECEIVED", { status: 200 });
}



export default {
  async fetch(req, env) {
    const origin = req.headers.get("Origin") || "";
    if (req.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors(origin) });
    }

    const url = new URL(req.url);
    const path = url.pathname;

    // Serve customer/admin static assets directly. Keep non-API page loads away from D1.
    if (!path.startsWith("/api/") && env.ASSETS) {
      return env.ASSETS.fetch(req);
    }

      // KSA Booking API — additive module. Public creates a request only; only existing Admin auth can read/update.
      if (path === "/api/bookings" && req.method === "POST") {
        const data = await parse(req);
        const service = clean(data.service_type, 60);
        const travelDate = clean(data.travel_date, 10);
        const preferredTime = clean(data.preferred_time, 40);
        const guestCount = Number(data.guest_count);
        const name = clean(data.customer_name, 120);
        const mobile = clean(data.customer_mobile, 20);
        const consent = data.consent === true;
        const dateOk = /^\d{4}-\d{2}-\d{2}$/.test(travelDate) && !Number.isNaN(Date.parse(travelDate));
        if (!["Darshan Assistance","Heritage Darshan","Subah-e-Banaras","Custom Kashi Plan"].includes(service) ||
            !dateOk || !preferredTime || !Number.isInteger(guestCount) || guestCount < 1 || guestCount > 30 ||
            !name || !/^[0-9+ ()-]{8,20}$/.test(mobile) || !consent) {
          return out({success:false,error:"Please check required booking details and consent."},400,origin);
        }
        const now = new Date().toISOString();
        const bookingId = id("KSA-BOOK");
        const publicRef = `KSA-${new Date().getUTCFullYear()}-${crypto.randomUUID().slice(0,8).toUpperCase()}`;
        await env.DB.prepare(`INSERT INTO booking_requests
          (id,public_ref,service_type,travel_date,preferred_time,guest_count,language,customer_name,customer_mobile,notes,consent_at,status,created_at,updated_at)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
          .bind(bookingId,publicRef,service,travelDate,preferredTime,guestCount,clean(data.language,20)||"Hindi",name,mobile,clean(data.notes,1000),now,"NEW_REQUEST",now,now).run();
        await env.DB.prepare(`INSERT INTO booking_status_history(id,booking_id,from_status,to_status,actor,reason,created_at)
          VALUES(?,?,?,?,?,?,?)`).bind(id("KSA-HIST"),bookingId,"","NEW_REQUEST","CUSTOMER","Request received",now).run();
        return out({success:true,public_ref:publicRef,status:"NEW_REQUEST",message:"Request received. GSS Admin will check availability and contact you."},201,origin);
      }

      if (path === "/api/bookings" && req.method === "GET") {
        if (!(await authorized(req,env))) return out({success:false,error:"Unauthorized"},401,origin);
        const status = clean(url.searchParams.get("status"),40);
        const result = status
          ? await env.DB.prepare(`SELECT id,public_ref,service_type,travel_date,preferred_time,guest_count,language,customer_name,customer_mobile,notes,status,created_at,updated_at FROM booking_requests WHERE status=? ORDER BY created_at DESC LIMIT 200`).bind(status).all()
          : await env.DB.prepare(`SELECT id,public_ref,service_type,travel_date,preferred_time,guest_count,language,customer_name,customer_mobile,notes,status,created_at,updated_at FROM booking_requests ORDER BY created_at DESC LIMIT 200`).all();
        return out({success:true,items:result.results||[]},200,origin);
      }

      // Phase 2B partner + quote workflow. Admin-only; staging migration 0003 required.
      if (path === "/api/booking-partners" && req.method === "GET") {
        if (!(await authorized(req,env))) return out({success:false,error:"Unauthorized"},401,origin);
        const result = await env.DB.prepare(`SELECT id,name,service_types,contact_name,phone,city,status,created_at,updated_at FROM booking_partners ORDER BY name`).all();
        return out({success:true,items:result.results||[]},200,origin);
      }
      if (path === "/api/booking-partners" && req.method === "POST") {
        if (!(await authorized(req,env))) return out({success:false,error:"Unauthorized"},401,origin);
        const d=await parse(req), name=clean(d.name,120), phone=clean(d.phone,20);
        if(!name||!phone||!/^[0-9+ ()-]{8,20}$/.test(phone)) return out({success:false,error:"Valid partner name and phone required"},400,origin);
        const now=new Date().toISOString(), partnerId=id("KSA-PARTNER");
        await env.DB.prepare(`INSERT INTO booking_partners(id,name,service_types,contact_name,phone,city,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)`).bind(partnerId,name,clean(d.service_types,300),clean(d.contact_name,120),phone,clean(d.city,100),"ACTIVE",now,now).run();
        await audit(env,"CREATE","booking_partner",partnerId,{name});
        return out({success:true,id:partnerId},201,origin);
      }
      if (path.startsWith("/api/bookings/") && path.endsWith("/assignment") && req.method === "POST") {
        if (!(await authorized(req,env))) return out({success:false,error:"Unauthorized"},401,origin);
        const bookingId=decodeURIComponent(path.split("/")[3]||""), d=await parse(req), partnerId=clean(d.partner_id,160);
        const booking=await env.DB.prepare(`SELECT id,status FROM booking_requests WHERE id=?`).bind(bookingId).first();
        const partner=await env.DB.prepare(`SELECT id,status FROM booking_partners WHERE id=?`).bind(partnerId).first();
        if(!booking||!partner||partner.status!=="ACTIVE") return out({success:false,error:"Booking or active partner not found"},404,origin);
        const now=new Date().toISOString(), assignmentId=id("KSA-ASG");
        await env.DB.prepare(`INSERT INTO booking_assignments(id,booking_id,partner_id,partner_status,notes,created_at,updated_at) VALUES(?,?,?,?,?,?,?)`).bind(assignmentId,bookingId,partnerId,"CHECK_PENDING",clean(d.notes,500),now,now).run();
        await audit(env,"ASSIGN","booking",bookingId,{partner_id:partnerId});
        return out({success:true,assignment_id:assignmentId,status:"CHECK_PENDING"},201,origin);
      }
      if (path.startsWith("/api/bookings/") && path.endsWith("/partner-check") && req.method === "POST") {
        if (!(await authorized(req,env))) return out({success:false,error:"Unauthorized"},401,origin);
        const bookingId=decodeURIComponent(path.split("/")[3]||""), d=await parse(req), partnerId=clean(d.partner_id,160), status=clean(d.status,30);
        if(!["AVAILABLE","UNAVAILABLE"].includes(status)) return out({success:false,error:"Invalid availability status"},400,origin);
        const assignment=await env.DB.prepare(`SELECT id FROM booking_assignments WHERE booking_id=? AND partner_id=? ORDER BY created_at DESC LIMIT 1`).bind(bookingId,partnerId).first();
        if(!assignment) return out({success:false,error:"Partner assignment not found"},404,origin);
        const now=new Date().toISOString();
        await env.DB.prepare(`UPDATE booking_assignments SET partner_status=?,updated_at=? WHERE id=?`).bind(status,now,assignment.id).run();
        await audit(env,"PARTNER_AVAILABILITY","booking",bookingId,{partner_id:partnerId,status});
        return out({success:true,status},200,origin);
      }

      if (path.startsWith("/api/bookings/") && path.endsWith("/quote") && req.method === "POST") {
        if (!(await authorized(req,env))) return out({success:false,error:"Unauthorized"},401,origin);
        const bookingId=decodeURIComponent(path.split("/")[3]||""), d=await parse(req);
        const amount=Number(d.amount), currency=clean(d.currency,3)||"INR", inclusions=clean(d.inclusions,1200), exclusions=clean(d.exclusions,1200);
        const booking=await env.DB.prepare(`SELECT id,status FROM booking_requests WHERE id=?`).bind(bookingId).first();
        if(!booking||!Number.isFinite(amount)||amount<=0||amount>1000000||!/^INR$/.test(currency)||!inclusions) return out({success:false,error:"Valid booking, amount and inclusions required"},400,origin);
        const now=new Date().toISOString(), quoteId=id("KSA-QUOTE");
        await env.DB.prepare(`INSERT INTO booking_quotes(id,booking_id,amount,currency,inclusions,exclusions,valid_until,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)`).bind(quoteId,bookingId,amount,currency,inclusions,exclusions,clean(d.valid_until,30),"DRAFT",now,now).run();
        await audit(env,"CREATE","booking_quote",quoteId,{booking_id:bookingId,amount,currency});
        return out({success:true,quote_id:quoteId,status:"DRAFT"},201,origin);
      }
      if (path.startsWith("/api/bookings/") && path.endsWith("/quote/send") && req.method === "POST") {
        if (!(await authorized(req,env))) return out({success:false,error:"Unauthorized"},401,origin);
        const bookingId=decodeURIComponent(path.split("/")[3]||""), d=await parse(req), quoteId=clean(d.quote_id,160);
        const quote=await env.DB.prepare(`SELECT id,booking_id,status FROM booking_quotes WHERE id=? AND booking_id=?`).bind(quoteId,bookingId).first();
        if(!quote) return out({success:false,error:"Quote not found"},404,origin);
        if(quote.status !== "DRAFT") return out({success:false,error:"Only a DRAFT quote can be sent"},409,origin);
        const latestAssignment=await env.DB.prepare(`SELECT id,partner_status FROM booking_assignments WHERE booking_id=? ORDER BY created_at DESC LIMIT 1`).bind(bookingId).first();
        if(!latestAssignment || latestAssignment.partner_status !== 'AVAILABLE') return out({success:false,error:"Latest partner assignment must be verified as AVAILABLE before sending a quote"},409,origin);
        const now=new Date().toISOString();
        await env.DB.prepare(`UPDATE booking_quotes SET status='SENT',updated_at=? WHERE id=?`).bind(now,quoteId).run();
        await env.DB.prepare(`UPDATE booking_requests SET status='AWAITING_CUSTOMER',updated_at=? WHERE id=?`).bind(now,bookingId).run();
        await audit(env,"SEND","booking_quote",quoteId,{booking_id:bookingId});
        return out({success:true,status:"SENT"},200,origin);
      }
      if (path.startsWith("/api/bookings/") && path.endsWith("/quote-response") && req.method === "POST") {
        if (!(await authorized(req,env))) return out({success:false,error:"Unauthorized"},401,origin);
        const bookingId=decodeURIComponent(path.split("/")[3]||""), d=await parse(req), quoteId=clean(d.quote_id,160), decision=clean(d.decision,20);
        if(!["ACCEPTED","DECLINED"].includes(decision)) return out({success:false,error:"Invalid decision"},400,origin);
        const quote=await env.DB.prepare(`SELECT id FROM booking_quotes WHERE id=? AND booking_id=? AND status='SENT'`).bind(quoteId,bookingId).first();
        if(!quote) return out({success:false,error:"Sent quote not found"},404,origin);
        const now=new Date().toISOString();
        await env.DB.prepare(`UPDATE booking_quotes SET status=?,updated_at=? WHERE id=?`).bind(decision,now,quoteId).run();
        await env.DB.prepare(`UPDATE booking_requests SET status=?,updated_at=? WHERE id=?`).bind(decision==="ACCEPTED"?"QUOTE_ACCEPTED":"QUOTE_DECLINED",now,bookingId).run();
        await audit(env,"CUSTOMER_RESPONSE","booking_quote",quoteId,{decision});
        return out({success:true,status:decision},200,origin);
      }

      if (path.startsWith("/api/bookings/") && req.method === "PUT") {
        if (!(await authorized(req,env))) return out({success:false,error:"Unauthorized"},401,origin);
        const bookingId = decodeURIComponent(path.split("/").pop()||"");
        const data = await parse(req);
        const nextStatus = clean(data.status,40);
        const allowed = ["UNDER_REVIEW","PARTNER_CHECK_PENDING","QUOTE_READY","AWAITING_CUSTOMER","CONFIRMED","REJECTED","CANCELLED","EXPIRED"];
        if (!allowed.includes(nextStatus)) return out({success:false,error:"Invalid booking status"},400,origin);
        const current = await env.DB.prepare(`SELECT id,status FROM booking_requests WHERE id=?`).bind(bookingId).first();
        if (!current) return out({success:false,error:"Booking not found"},404,origin);
        if (nextStatus === "CONFIRMED") {
          const accepted = await env.DB.prepare(`SELECT id FROM booking_quotes WHERE booking_id=? AND status='ACCEPTED' ORDER BY created_at DESC LIMIT 1`).bind(bookingId).first();
          const latestAssignment = await env.DB.prepare(`SELECT id,partner_status FROM booking_assignments WHERE booking_id=? ORDER BY created_at DESC LIMIT 1`).bind(bookingId).first();
          if (!accepted || !latestAssignment || latestAssignment.partner_status !== 'AVAILABLE') return out({success:false,error:"Confirmation requires an accepted quote and latest partner assignment verified as available"},409,origin);
        }
        const now = new Date().toISOString();
        await env.DB.prepare(`UPDATE booking_requests SET status=?,updated_at=? WHERE id=?`).bind(nextStatus,now,bookingId).run();
        await env.DB.prepare(`INSERT INTO booking_status_history(id,booking_id,from_status,to_status,actor,reason,created_at) VALUES(?,?,?,?,?,?,?)`)
          .bind(id("KSA-HIST"),bookingId,current.status,nextStatus,"ADMIN",clean(data.reason,300),now).run();
        await audit(env,"UPDATE","booking_request",bookingId,{from:current.status,to:nextStatus});
        return out({success:true,status:nextStatus},200,origin);
      }

    try {
      // Staging health endpoint; root path is reserved for the static customer app.
      if (path === "/api/health" && req.method === "GET") {
        await env.DB.prepare("SELECT 1 AS ok").first();
        return out({ success: true, service: "GSS Trust Website STAGING", database: "gss_ksa_phase2_staging", environment: "staging" }, 200, origin);
      }

      // AUTH DOES NOT DEPEND ON D1. This is the critical Team Access route.
      if (path === "/api/auth" && req.method === "POST") {
        const { key } = await parse(req);
        const submittedKey = normalizeAdminKey(key);
        const configuredKey = normalizeAdminKey(env.GSS_ADMIN_KEY);
        if (!submittedKey || !configuredKey || !timingSafeStringEqual(submittedKey, configuredKey)) {
          return out({ success: false, error: "Invalid key" }, 401, origin);
        }
        return out({ success: true, token: await makeToken(configuredKey), expires_in: TOKEN_TTL }, 200, origin);
      }

      if (path === "/api/webhooks/whatsapp") {
        
        return handleWhatsAppWebhook(req, env);
      }

      
      const sevaTableSql = await tableSQL(env, "seva_records");


      // ---------------- Pitra Seva 2026 ----------------
      if (path === "/api/pitra/content/today" && req.method === "GET") {
        const row = await env.DB.prepare(`SELECT key,value,updated_at FROM pitra_content WHERE key='today_message'`).first();
        return out({ success:true, content: row?.value || "आज पितरों के प्रति कृतज्ञता व्यक्त करने का दिन है। जल, सेवा और मौन स्मरण के माध्यम से परिवार के मूल से जुड़ें।", updated_at: row?.updated_at || null },200,origin);
      }

      if (path === "/api/pitra/families" && req.method === "POST") {
        const data=await parse(req);
        if(!clean(data.familyName,160)||!clean(data.contactPerson,120)||!clean(data.mobile,30)) return out({success:false,error:"familyName, contactPerson and mobile required"},400,origin);
        if(!data.consent) return out({success:false,error:"consent required"},400,origin);
        const now=new Date().toISOString(), familyId=clean(data.id,120)||id("GSS-F");
        const existing=await env.DB.prepare(`SELECT reference_id,created_at FROM pitra_families WHERE id=?`).bind(familyId).first();
        if(existing && !(await authorized(req,env))) return out({success:false,error:"Unauthorized family update"},401,origin);
        const ref=existing?.reference_id || clean(data.reference_id,80) || `GSS-PITRA-F-${new Date().getUTCFullYear()}-${crypto.randomUUID().slice(0,6).toUpperCase()}`;
        if(existing){
          await env.DB.prepare(`UPDATE pitra_families SET family_name=?,gotra=?,contact_person=?,mobile=?,city=?,updated_at=?,status=? WHERE id=?`).bind(clean(data.familyName,160),clean(data.gotra,120),clean(data.contactPerson,120),clean(data.mobile,30),clean(data.city,100),now,'active',familyId).run();
        } else {
          await env.DB.prepare(`INSERT INTO pitra_families(id,family_name,gotra,contact_person,mobile,city,created_at,updated_at,status,reference_id) VALUES(?,?,?,?,?,?,?,?,?,?)`).bind(familyId,clean(data.familyName,160),clean(data.gotra,120),clean(data.contactPerson,120),clean(data.mobile,30),clean(data.city,100),now,now,'active',ref).run();
        }
        if(Array.isArray(data.ancestors)){
          await env.DB.prepare(`DELETE FROM pitra_ancestors WHERE family_id=?`).bind(familyId).run();
          const stmts=data.ancestors.slice(0,100).filter(a=>clean(a.name,160)).map(a=>env.DB.prepare(`INSERT INTO pitra_ancestors(id,family_id,name,relation,shraddha_date,notes,created_at) VALUES(?,?,?,?,?,?,?)`).bind(clean(a.id,120)||id("GSS-A"),familyId,clean(a.name,160),clean(a.relation,80),clean(a.shraddhaDate,120),clean(a.notes,500),now));
          if(stmts.length) await env.DB.batch(stmts);
        }
        await env.DB.prepare(`INSERT INTO pitra_consents(id,family_id,consent_text,created_at) VALUES(?,?,?,?)`).bind(id("CONS"),familyId,"Pitra Naamavali / Seva coordination consent",now).run();
        return out({success:true,id:familyId,reference_id:ref},201,origin);
      }

      if (path === "/api/pitra/ancestors/bulk" && req.method === "POST") {
        if (!(await authorized(req,env))) return out({success:false,error:"Unauthorized"},401,origin);
        const data=await parse(req), familyId=clean(data.family_id,120);
        if(!familyId||!Array.isArray(data.ancestors)) return out({success:false,error:"family_id and ancestors required"},400,origin);
        await env.DB.prepare(`DELETE FROM pitra_ancestors WHERE family_id=?`).bind(familyId).run();
        const now=new Date().toISOString(); const stmts=data.ancestors.slice(0,100).filter(a=>clean(a.name,160)).map(a=>env.DB.prepare(`INSERT INTO pitra_ancestors(id,family_id,name,relation,shraddha_date,notes,created_at) VALUES(?,?,?,?,?,?,?)`).bind(clean(a.id,120)||id("GSS-A"),familyId,clean(a.name,160),clean(a.relation,80),clean(a.shraddhaDate,120),clean(a.notes,500),now));
        if(stmts.length) await env.DB.batch(stmts); return out({success:true,count:stmts.length},200,origin);
      }

      if (path === "/api/pitra/service-requests" && req.method === "POST") {
        const data=await parse(req);
        if(!clean(data.familyName,160)||!clean(data.contactPerson,120)||!clean(data.mobile,30)||!clean(data.ancestorName,160)) return out({success:false,error:"familyName, contactPerson, mobile and ancestorName required"},400,origin);
        if(!data.consent) return out({success:false,error:"consent required"},400,origin);
        const now=new Date().toISOString(), rid=id("GSS-SR"), ref=`GSS-PITRA-SR-${new Date().getUTCFullYear()}-${crypto.randomUUID().slice(0,6).toUpperCase()}`;
        // Public submissions are append-only. Client-supplied IDs/family IDs cannot overwrite or attach to another family's records.
        await env.DB.prepare(`INSERT INTO pitra_service_requests(id,family_id,family_name,contact_person,mobile,city,gotra,ancestor_name,relation,shraddha_tithi,service,note,consent,status,created_at,updated_at,reference_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(rid,"",clean(data.familyName,160),clean(data.contactPerson,120),clean(data.mobile,30),clean(data.city,100),clean(data.gotra,120),clean(data.ancestorName,160),clean(data.relation,80),clean(data.shraddhaTithi,120),clean(data.service,160)||'पितृ सेवा',clean(data.note,2000),1,'New',now,now,ref).run();
        return out({success:true,id:rid,request_id:rid,reference_id:ref,status:'New'},201,origin);
      }

      if (path.startsWith("/api/pitra/records/") && req.method === "GET") {
        if(!(await authorized(req,env))) return out({success:false,error:"Unauthorized"},401,origin);
        const familyId=decodeURIComponent(path.split('/').pop()||'');
        const [family,ancestors,requests]=await Promise.all([
          env.DB.prepare(`SELECT * FROM pitra_families WHERE id=?`).bind(familyId).first(),
          env.DB.prepare(`SELECT * FROM pitra_ancestors WHERE family_id=? ORDER BY created_at ASC`).bind(familyId).all(),
          env.DB.prepare(`SELECT * FROM pitra_service_requests WHERE family_id=? ORDER BY created_at DESC`).bind(familyId).all()
        ]);
        return out({success:true,family,ancestors:ancestors.results||[],requests:requests.results||[]},200,origin);
      }

      if (path === "/api/admin/pitra/content" && req.method === "PUT") {
        if(!(await authorized(req,env))) return out({success:false,error:"Unauthorized"},401,origin);
        const data=await parse(req), key=clean(data.key,100), value=clean(data.value,8000); if(!key) return out({success:false,error:'key required'},400,origin);
        const now=new Date().toISOString(); await env.DB.prepare(`INSERT OR REPLACE INTO pitra_content(key,value,updated_by,updated_at) VALUES(?,?,?,?)`).bind(key,value,'ADMIN',now).run(); await audit(env,'UPDATE','pitra_content',key,{key}); return out({success:true},200,origin);
      }

      if (path === "/api/admin/pitra/status" && req.method === "PUT") {
        if(!(await authorized(req,env))) return out({success:false,error:"Unauthorized"},401,origin);
        const data=await parse(req), requestId=clean(data.request_id,120), status=clean(data.status,40)||'Under Coordination', now=new Date().toISOString();
        await env.DB.prepare(`UPDATE pitra_service_requests SET status=?,updated_at=? WHERE id=? OR reference_id=?`).bind(status,now,requestId,requestId).run(); await audit(env,'UPDATE','pitra_service_request',requestId,{status}); return out({success:true},200,origin);
      }

      if (path === "/api/pitra/whatsapp/click" && req.method === "POST") {
        if (!(await authorized(req,env))) return out({success:false,error:"Unauthorized"},401,origin);
        // Analytics endpoint intentionally accepts no phone/name/ancestor data.
        const data=await parse(req); await audit(env,'WHATSAPP_CLICK','pitra',clean(data.module,80),{module:clean(data.module,80)}); return out({success:true},200,origin);
      }

      // Public member photo endpoint. Data-URI photos are stored in D1 and streamed as real images.
      if (path.startsWith("/api/members/") && path.endsWith("/photo") && req.method === "GET") {
        const memberId = decodeURIComponent(path.split("/")[3] || "");
        const member = await env.DB.prepare(`SELECT id,status,active,photo_url FROM people WHERE id=?`).bind(memberId).first();
        const isAdminPhoto = await authorized(req, env);
        if (!member || (!isAdminPhoto && (member.status === "INACTIVE" || Number(member.active) === 0))) return new Response("Not found", {status:404, headers:cors(origin)});
        const value = String(member.photo_url || "");
        if (!value.startsWith("data:image/")) return new Response("Not found", {status:404, headers:cors(origin)});
        const match = value.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.*)$/s);
        if (!match) return new Response("Invalid photo", {status:422, headers:cors(origin)});
        const bytes = Uint8Array.from(atob(match[2]), c => c.charCodeAt(0));
        return new Response(bytes, {status:200, headers:{...cors(origin),"Content-Type":match[1],"Cache-Control":"no-store, no-cache, must-revalidate, max-age=0"}});
      }

      // Public member read for the Sangat carousel.
      if (path === "/api/members" && req.method === "GET") {
        const activeOnly = url.searchParams.get('active') === '1';
        const where = activeOnly ? "WHERE (status IS NULL OR status != 'INACTIVE') AND COALESCE(active,1)=1 AND COALESCE(carousel_active,1)=1" : "";
        const result = await env.DB.prepare(`
          SELECT id,name,city,role,member_type,service_dimensions,seva_kshetra,
                 CASE WHEN photo_url LIKE 'data:image/%' THEN '' ELSE COALESCE(photo_url,'') END AS photo_url,
                 CASE WHEN photo_url LIKE 'data:image/%' THEN 2 WHEN COALESCE(photo_url,'') <> '' THEN 1 ELSE 0 END AS photo_available,
                 status,display_order,active,carousel_active,availability
          FROM people ${where}
          ORDER BY display_order ASC, name ASC
        `).all();
        return out({ success: true, items: result.results || [] }, 200, origin);
      }

      // Public GSS updates feed: only published items are visible without Team Access.
      if (path === "/api/updates" && req.method === "GET") {
        const limit = Math.min(Math.max(Number(url.searchParams.get('limit') || 50), 1), 100);
        const isAdmin = await authorized(req, env);
        const result = isAdmin
          ? await env.DB.prepare(`SELECT * FROM gss_updates ORDER BY created_at DESC LIMIT ?`).bind(limit).all()
          : await env.DB.prepare(`SELECT * FROM gss_updates WHERE status='PUBLISHED' ORDER BY created_at DESC LIMIT ?`).bind(limit).all();
        return out({ success: true, items: result.results || [] }, 200, origin);
      }

      // Public request creation.
      if (path === "/api/seva-requests" && req.method === "POST") {
        const data = await parse(req);
        if (data.website) return out({ success: false, error: "Rejected" }, 400, origin);

        const name = clean(data.name, 80);
        const mobile = clean(data.mobile, 20);
        if (!name || !mobile) return out({ success: false, error: "name and mobile required" }, 400, origin);

        const now = new Date().toISOString();

        // seva_records.person_id is NOT NULL in the live D1 schema.
        // Reuse an existing person by mobile, otherwise create a non-member
        // requester record. Requesters are deliberately excluded from the
        // Core Team carousel (active=0, carousel_active=0, status=INACTIVE).
        let person = await env.DB.prepare(
          `SELECT id FROM people WHERE mobile = ? OR whatsapp = ? ORDER BY updated_at DESC LIMIT 1`
        ).bind(mobile, clean(data.whatsapp, 20) || mobile).first();

        let personId = String(person?.id || '');
        if (!personId) {
          personId = id("PERSON");
          await env.DB.prepare(`
            INSERT INTO people (
              id,name,mobile,alternate_mobile,city,consent_status,consent_at,
              created_at,updated_at,role,seva_kshetra,photo_url,status,display_order,
              active,whatsapp,updated_by,member_type,service_dimensions,availability,
              carousel_active,private_notes
            ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
          `).bind(
            personId,
            name,
            mobile,
            '',
            clean(data.location, 150),
            0,
            null,
            now,
            now,
            '',
            '',
            '',
            'INACTIVE',
            999999,
            0,
            clean(data.whatsapp, 20) || mobile,
            'PUBLIC_SEVA_REQUEST',
            'REQUESTER',
            '',
            'AVAILABLE',
            0,
            ''
          ).run();
        }

        const internalId = id("SEVA");
        const code = recordCode();
        // Build the public insert from the actual D1 columns so older compatible
        // versions of the existing seva_records table cannot break the request flow.
        const available = await columns(env, "seva_records");
        const values = {
          id: internalId,
          record_code: code,
          person_id: personId,
          seva_type: clean(data.service, 100) || "LOCAL_ASSISTANCE",
          seva_date: clean(data.seva_date, 30) || clean(data.preferred_date, 30) || now.slice(0, 10),
          preferred_date: clean(data.preferred_date, 30) || null,
          notes: clean(data.notes, 2000),
          source: "KASHI_SEVA_ASSISTANT",
          status: storageStatusFor(sevaTableSql, "NEW"),
          assigned_admin_id: null,
          created_at: now,
          updated_at: now,
          completed_at: null,
          requester_name: name,
          requester_mobile: mobile,
          requester_whatsapp: clean(data.whatsapp, 20),
          location: clean(data.location, 150),
          message: clean(data.message, 2000),
          assigned_to: "",
          assigned_at: null,
          closed_at: null
        };
        const info = await env.DB.prepare(`PRAGMA table_info(seva_records)`).all();
        const meta = new Map((info.results || []).map(row => [row.name, row]));
        const fields = Object.keys(values).filter((field) => available.has(field));
        // Preserve compatibility with older D1 schemas that may contain additional
        // NOT NULL columns without defaults. Fill only those required columns with
        // conservative type-safe values; never alter existing schema.
        for (const row of (info.results || [])) {
          if (!fields.includes(row.name) && Number(row.notnull) === 1 && row.dflt_value == null && row.name !== 'id') {
            fields.push(row.name);
            const type = String(row.type || '').toUpperCase();
            values[row.name] = /INT|REAL|NUM|BOOL/.test(type) ? 0 :
              /DATE|TIME/.test(type) ? now : '';
          }
        }
        const placeholders = fields.map(() => "?").join(",");
        try {
          await env.DB.prepare(
            `INSERT INTO seva_records(${fields.join(",")}) VALUES(${placeholders})`
          ).bind(...fields.map((field) => values[field])).run();
        } catch (insertErr) {
          console.error("seva request insert failed", insertErr);
          return out({ success: false, error: "REQUEST_SAVE_FAILED", detail: String(insertErr?.message || insertErr) }, 500, origin);
        }

        return out({
          success: true,
          id: internalId,
          request_id: code,
          status: "NEW",
          message: "आपकी सेवा सहायता request प्राप्त हो गई है।"
        }, 201, origin);
      }

      // Everything below this point is admin-only.
      if (!(await authorized(req, env))) {
        return out({ success: false, error: "Unauthorized" }, 401, origin);
      }

      // Private Admin Desk member listing. Public carousel endpoint remains PII-minimized.
      if (path === "/api/admin/members" && req.method === "GET") {
        const limit = Math.min(Math.max(Number(url.searchParams.get("limit") || 300), 1), 500);
        const result = await env.DB.prepare(`
          SELECT id,name,mobile,alternate_mobile,city,consent_status,consent_at,created_at,updated_at,
                 role,member_type,service_dimensions,seva_kshetra,photo_url,status,display_order,
                 active,whatsapp,availability,carousel_active,private_notes
          FROM people ORDER BY display_order ASC, name ASC LIMIT ?
        `).bind(limit).all();
        return out({ success:true, items:result.results || [] },200,origin);
      }

      if (path === "/api/members" && req.method === "POST") {
        const data = await parse(req);
        const name = clean(data.name, 120);
        const mobile = clean(data.mobile, 30);
        if (!name || !mobile) return out({ success: false, error: "name and mobile required" }, 400, origin);

        const now = new Date().toISOString();
        let memberId = clean(data.id, 120);
        if (!memberId) {
          const last = await env.DB.prepare(`SELECT id FROM people WHERE id LIKE 'GSS-%' ORDER BY CAST(SUBSTR(id,5) AS INTEGER) DESC LIMIT 1`).first();
          let n = Number(String(last?.id||'').slice(4)) || 0;
          do { n += 1; memberId = `GSS-${String(n).padStart(3,'0')}`; const exists=await env.DB.prepare(`SELECT id FROM people WHERE id=?`).bind(memberId).first(); if(!exists) break; } while(n<999999);
        }
        const dims = Array.isArray(data.service_dimensions) ? data.service_dimensions.map(x=>clean(x,40)).filter(Boolean).slice(0,5) : clean(data.member_type,300);
        const dimText = Array.isArray(dims) ? dims.join(',') : dims;
        await env.DB.prepare(`
          INSERT INTO people(
            id,name,mobile,alternate_mobile,city,consent_status,consent_at,created_at,updated_at,
            role,member_type,service_dimensions,seva_kshetra,photo_url,status,display_order,active,carousel_active,availability,whatsapp,private_notes,updated_by
          ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
        `).bind(
          memberId,name,mobile,clean(data.alternate_mobile,30),clean(data.city,80),Number(data.consent_status || 0),
          data.consent_at || null,now,now,clean(data.role,120),clean(data.member_type,80),dimText,clean(data.seva_kshetra,120),clean(data.photo_url,160000),
          clean(data.status,30) || "ACTIVE",Number(data.display_order || 0),Number(data.active ?? 1),Number(data.carousel_active ?? 1),clean(data.availability,30)||'AVAILABLE',clean(data.whatsapp,30)||mobile,clean(data.private_notes,2000),"ADMIN"
        ).run();
        await audit(env, "CREATE", "member", memberId, data);
        return out({ success: true, id: memberId }, 201, origin);
      }

      if (path.startsWith("/api/members/") && req.method === "PUT") {
        const memberId = decodeURIComponent(path.split("/").pop());
        const data = await parse(req);
        const now = new Date().toISOString();
        const existing = await env.DB.prepare(`SELECT photo_url FROM people WHERE id=?`).bind(memberId).first();
        if (!existing) return out({ success: false, error: "Member not found" }, 404, origin);
        const incomingPhoto = clean(data.photo_url,160000);
        const photoValue = Number(data.remove_photo || 0) === 1 ? "" : (incomingPhoto || String(existing.photo_url || ""));
        const dims = Array.isArray(data.service_dimensions) ? data.service_dimensions.map(x=>clean(x,40)).filter(Boolean).slice(0,5) : clean(data.member_type,300);
        const dimText = Array.isArray(dims) ? dims.join(',') : dims;
        await env.DB.prepare(`
          UPDATE people SET
            name=?,mobile=?,alternate_mobile=?,city=?,consent_status=?,consent_at=?,updated_at=?,
            role=?,member_type=?,service_dimensions=?,seva_kshetra=?,photo_url=?,status=?,display_order=?,active=?,carousel_active=?,availability=?,whatsapp=?,private_notes=?,updated_by=?
          WHERE id=?
        `).bind(
          clean(data.name,120),clean(data.mobile,30),clean(data.alternate_mobile,30),clean(data.city,80),
          Number(data.consent_status || 0),data.consent_at || null,now,clean(data.role,120),clean(data.member_type,80),dimText,clean(data.seva_kshetra,120),
          photoValue,clean(data.status,30) || "ACTIVE",Number(data.display_order || 0),
          Number(data.active ?? 1),Number(data.carousel_active ?? data.active ?? 1),clean(data.availability,30)||'AVAILABLE',clean(data.whatsapp,30)||clean(data.mobile,30),clean(data.private_notes,2000),"ADMIN",memberId
        ).run();
        await audit(env, "UPDATE", "member", memberId, data);
        return out({ success: true }, 200, origin);
      }

      // Soft-deactivate members; preserve history and audit trail.
      if (path.startsWith("/api/members/") && req.method === "DELETE") {
        const memberId = decodeURIComponent(path.split("/").pop() || "");
        if (!memberId) return out({success:false,error:"Member id required"},400,origin);
        const existing = await env.DB.prepare(`SELECT id,status FROM people WHERE id=?`).bind(memberId).first();
        if (!existing) return out({success:false,error:"Member not found"},404,origin);
        const now = new Date().toISOString();
        await env.DB.prepare(`UPDATE people SET status='INACTIVE',active=0,carousel_active=0,updated_at=?,updated_by='ADMIN' WHERE id=?`).bind(now,memberId).run();
        await audit(env,"DEACTIVATE","member",memberId,{previous_status:existing.status});
        return out({success:true,status:"INACTIVE"},200,origin);
      }

      if (path === "/api/seva-requests" && req.method === "GET") {
        if (!(await authorized(req, env))) return out({success:false,error:"Unauthorized"},401,origin);
        const limit = Math.min(Math.max(Number(url.searchParams.get("limit") || 100), 1), 500);
        const result = await env.DB.prepare(`
          SELECT * FROM seva_records ORDER BY created_at DESC LIMIT ?
        `).bind(limit).all();
        const items = (result.results || []).map(row => ({ ...row, status: apiStatusFromStorage(row.status) }));
        return out({ success: true, items }, 200, origin);
      }

      if (path.startsWith("/api/seva-requests/") && req.method === "PUT") {
        if (!(await authorized(req, env))) return out({success:false,error:"Unauthorized"},401,origin);
        const requestId = decodeURIComponent(path.split("/").pop());
        const data = await parse(req);
        const status = clean(data.status, 30) || "NEW";
        const storedStatus = storageStatusFor(sevaTableSql, status);
        const now = new Date().toISOString();
        const closed = ["COMPLETED", "CANCELLED", "CLOSED"].includes(status) ? now : null;

        await env.DB.prepare(`
          UPDATE seva_records SET
            status=?,assigned_admin_id=?,assigned_to=?,assigned_at=?,notes=?,updated_at=?,closed_at=?,completed_at=?
          WHERE id=? OR record_code=?
        `).bind(
          storedStatus,
          clean(data.assigned_admin_id,120) || null,
          clean(data.assigned_to,120),
          data.assigned_to ? now : null,
          clean(data.notes,2000),
          now,
          closed,
          status === "COMPLETED" ? now : null,
          requestId,
          requestId
        ).run();
        await audit(env, "UPDATE", "seva_record", requestId, data);
        return out({ success: true }, 200, origin);
      }

      if (path === "/api/messages" && req.method === "GET") {
        if (!(await authorized(req, env))) return out({success:false,error:"Unauthorized"},401,origin);
        const limit = Math.min(Math.max(Number(url.searchParams.get("limit") || 200), 1), 500);
        const result = await env.DB.prepare(`SELECT * FROM messages ORDER BY received_at DESC LIMIT ?`).bind(limit).all();
        return out({ success: true, items: result.results || [] }, 200, origin);
      }

      if (path.startsWith("/api/messages/") && req.method === "PUT") {
        if (!(await authorized(req, env))) return out({success:false,error:"Unauthorized"},401,origin);
        const messageId = decodeURIComponent(path.split("/").pop());
        const data = await parse(req);
        const now = new Date().toISOString();
        await env.DB.prepare(`
          UPDATE messages SET status=?, request_id=?, member_id=? WHERE id=?
        `).bind(
          clean(data.status, 30) || "READ",
          clean(data.request_id, 120),
          clean(data.member_id, 120),
          messageId
        ).run();
        await audit(env, "UPDATE", "message", messageId, data);
        return out({ success: true }, 200, origin);
      }

      if (path === "/api/seva-requests/from-message" && req.method === "POST") {
        if (!(await authorized(req, env))) return out({success:false,error:"Unauthorized"},401,origin);
        const data = await parse(req);
        const messageId = clean(data.message_id, 120);
        const message = await env.DB.prepare(`SELECT * FROM messages WHERE id=?`).bind(messageId).first();
        if (!message) return out({ success: false, error: "Message not found" }, 404, origin);
        const name = clean(data.name, 120) || clean(message.contact_name, 120) || "WhatsApp Contact";
        const mobile = clean(data.mobile, 30) || clean(message.from_number, 30) || clean(message.wa_id, 30);
        if (!mobile) return out({ success: false, error: "Mobile number not found" }, 400, origin);
        const now = new Date().toISOString();
        const internalId = id("SEVA");
        const code = recordCode();
        const status = storageStatusFor(sevaTableSql, "NEW");
        await env.DB.prepare(`
          INSERT INTO seva_records(
            id,record_code,person_id,seva_type,seva_date,preferred_date,notes,source,status,
            assigned_admin_id,created_at,updated_at,completed_at,
            requester_name,requester_mobile,requester_whatsapp,location,message,assigned_to,assigned_at,closed_at
          ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
        `).bind(
          internalId, code, null, clean(data.service_type, 100) || "LOCAL_ASSISTANCE", null, null,
          clean(data.notes, 2000), "WHATSAPP_MESSAGE", status, null, now, now, null,
          name, mobile, mobile, clean(data.location,150), clean(message.body || message.caption,2000), "", null, null
        ).run();
        await env.DB.prepare(`UPDATE messages SET request_id=?, status=? WHERE id=?`).bind(code, "LINKED", messageId).run();
        await audit(env, "CREATE", "seva_record", code, { source_message_id: messageId });
        return out({ success: true, id: internalId, request_id: code, status: "NEW" }, 201, origin);
      }

      if (path === "/api/messages/send" && req.method === "POST") {
        if (!(await authorized(req, env))) return out({success:false,error:"Unauthorized"},401,origin);
        const data = await parse(req);
        const to = clean(data.to, 30).replace(/\D/g, "");
        const body = clean(data.body, 4000);
        if (!to || !body) return out({ success: false, error: "to and body required" }, 400, origin);

        const sent = await sendWhatsApp(to, body, env);
        const now = new Date().toISOString();
        await env.DB.prepare(`
          INSERT INTO messages(
            id,direction,wa_id,from_number,to_number,message_type,body,raw_json,received_at,created_at,status
          ) VALUES(?,?,?,?,?,?,?,?,?,?,?)
        `).bind(
          id("MSG"),"OUT",to,env.WHATSAPP_PHONE_NUMBER_ID || "",to,"text",body,JSON.stringify(sent),now,now,"SENT"
        ).run();
        return out({ success: true, sent }, 200, origin);
      }

      if (path === "/api/updates" && req.method === "POST") {
        if (!(await authorized(req, env))) return out({success:false,error:"Unauthorized"},401,origin);
        const data = await parse(req);
        const title=clean(data.title,160), body=clean(data.body,4000);
        if(!title||!body) return out({success:false,error:'title and body required'},400,origin);
        const now=new Date().toISOString(), updateId=id('UPD');
        await env.DB.prepare(`INSERT INTO gss_updates(id,title,body,event_date,location,status,notify,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)`).bind(updateId,title,body,clean(data.event_date,80),clean(data.location,120),clean(data.status,20)||'DRAFT',Number(data.notify||0),now,now).run();
        await audit(env,'CREATE','update',updateId,data);
        return out({success:true,id:updateId},201,origin);
      }

      if (path.startsWith("/api/updates/") && req.method === "PUT") {
        if (!(await authorized(req, env))) return out({ success:false, error:"Unauthorized" },401,origin);
        const updateId=decodeURIComponent(path.split('/').pop()), data=await parse(req), now=new Date().toISOString();
        await env.DB.prepare(`UPDATE gss_updates SET title=?,body=?,event_date=?,location=?,status=?,notify=?,updated_at=? WHERE id=?`).bind(clean(data.title,160),clean(data.body,4000),clean(data.event_date,80),clean(data.location,120),clean(data.status,20)||'DRAFT',Number(data.notify||0),now,updateId).run();
        await audit(env,'UPDATE','update',updateId,data);
        return out({success:true},200,origin);
      }

      if (path === "/api/backup" && req.method === "GET") {
        if (!(await authorized(req, env))) return out({ success:false, error:"Unauthorized" },401,origin);
        const [members, records, messages, auditLogs] = await Promise.all([
          env.DB.prepare(`SELECT * FROM people`).all(),
          env.DB.prepare(`SELECT * FROM seva_records`).all(),
          env.DB.prepare(`SELECT * FROM messages`).all(),
          env.DB.prepare(`SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 5000`).all()
        ]);
        return out({
          members: members.results || [],
          seva_records: records.results || [],
          messages: messages.results || [],
          audit: auditLogs.results || []
        }, 200, origin);
      }

      if (env.ASSETS) return env.ASSETS.fetch(req);
      return out({ success: false, error: "Not found" }, 404, origin);
    } catch (error) {
      console.error(error);
      return out({ success: false, error: error?.message || "Server error" }, 500, origin);
    }
  }
};
