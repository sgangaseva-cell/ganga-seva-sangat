import { writeFile } from "node:fs/promises";

const token = process.env.CLOUDFLARE_API_TOKEN;
const zoneId = process.env.GSS_ZONE_ID || "b4914b66a3fa479a1d9dc4d888392f18";
const api = "https://api.cloudflare.com/client/v4";
if (!token) throw new Error("CLOUDFLARE_API_TOKEN is required.");

async function get(path) {
  const response = await fetch(api + path, {
    method: "GET",
    headers: { Authorization: "Bearer " + token, Accept: "application/json" }
  });
  const body = await response.text();
  let payload;
  try { payload = JSON.parse(body); }
  catch { throw new Error("Cloudflare GET " + path + " returned non-JSON HTTP " + response.status); }
  if (!response.ok || payload.success !== true) {
    throw new Error("Cloudflare GET " + path + " failed (HTTP " + response.status + "): " +
      JSON.stringify(payload.errors || payload).slice(0, 1200));
  }
  return payload;
}

async function collect(path) {
  const items = [];
  let cursor = "";
  for (let page = 1; page <= 20; page++) {
    const params = new URLSearchParams({ per_page: "100" });
    if (cursor) params.set("cursor", cursor);
    else params.set("page", String(page));
    const separator = path.includes("?") ? "&" : "?";
    const payload = await get(path + separator + params.toString());
    const result = payload.result ?? [];
    let batch = null;
    if (Array.isArray(result)) {
      batch = result;
    } else if (result && typeof result === "object") {
      for (const key of ["buckets", "routes", "scripts", "databases", "items", "domains", "projects", "records"]) {
        if (Array.isArray(result[key])) {
          batch = result[key];
          break;
        }
      }
    }
    if (!batch) {
      const shape = result && typeof result === "object"
        ? Object.keys(result).join(",")
        : typeof result;
      throw new Error("Cloudflare list response at " + path +
        " has an unsupported result shape (" + shape + "). Refusing to produce an incomplete inventory.");
    }
    items.push(...batch);
    const info = payload.result_info || {};
    const nextCursor = typeof info.cursor === "string" ? info.cursor : "";
    if (nextCursor && batch.length > 0) {
      cursor = nextCursor;
      continue;
    }
    const totalPages = Number(info.total_pages || 0);
    if (Array.isArray(result) && totalPages > page && batch.length > 0) continue;
    break;
  }
  return items;
}

const verification = await get("/user/tokens/verify");
if (verification.result?.status !== "active") throw new Error("Cloudflare API token is not active.");
const zone = (await get("/zones/" + encodeURIComponent(zoneId))).result || {};
const accountId = zone.account?.id;
if (!accountId) throw new Error("Could not resolve the GSS Cloudflare account from the zone.");

const routes = await collect("/zones/" + encodeURIComponent(zoneId) + "/workers/routes");
const relevantRoutes = routes
  .filter(route => String(route.pattern || "").includes("gangasevasangat.com"))
  .map(route => ({ id: route.id || null, pattern: route.pattern || "", script: route.script || null }))
  .sort((a,b) => a.pattern.localeCompare(b.pattern));
const scriptNames = [...new Set(relevantRoutes.map(route => route.script).filter(Boolean))].sort();

const accountPath = "/accounts/" + encodeURIComponent(accountId);
const d1 = await collect(accountPath + "/d1/database");
const r2 = await collect(accountPath + "/r2/buckets");
const scripts = await collect(accountPath + "/workers/scripts");
const workerDomains = await collect(accountPath + "/workers/domains").catch(error => [{ _read_error: String(error).slice(0, 1000) }]);
const pagesProjects = await collect(accountPath + "/pages/projects").catch(error => [{ _read_error: String(error).slice(0, 1000) }]);
const dnsNames = ["gangasevasangat.com","www.gangasevasangat.com","api.gangasevasangat.com","app.gangasevasangat.com","assist.gangasevasangat.com"];
const dnsRecords = [];
for (const hostname of dnsNames) {
  try {
    const rows = await collect("/zones/" + encodeURIComponent(zoneId) + "/dns_records?name=" + encodeURIComponent(hostname));
    dnsRecords.push(...rows.map(record => ({
      name: record.name || null, type: record.type || null, content: record.content || null,
      proxied: record.proxied ?? null, ttl: record.ttl ?? null
    })));
  } catch (error) {
    dnsRecords.push({ name: hostname, read_error: String(error).slice(0, 1000) });
  }
}

const workerSettings = {};
const allScriptNames = [...new Set([...scriptNames, ...scripts.map(script => script.id).filter(Boolean)])].sort();
for (const scriptName of allScriptNames) {
  const path = accountPath + "/workers/scripts/" + encodeURIComponent(scriptName) + "/settings";
  try {
    const payload = await get(path);
    const result = payload.result || {};
    const bindings = result.bindings || result.settings?.bindings || [];
    workerSettings[scriptName] = {
      bindings: bindings.map(binding => {
        const item = { name: binding.name || null, type: binding.type || null };
        if (binding.type === "d1") {
          item.database_id = binding.database_id || null;
          item.database_name = binding.database_name || null;
        } else if (binding.type === "r2_bucket") {
          item.bucket_name = binding.bucket_name || null;
        } else if (binding.type === "assets") {
          item.run_worker_first = binding.run_worker_first ?? null;
        }
        return item;
      })
    };
  } catch (error) {
    workerSettings[scriptName] = { settings_read_error: String(error).slice(0, 1000) };
  }
}

const pagesProjectDomains = {};
for (const project of pagesProjects) {
  if (!project.name) continue;
  try {
    const rows = await collect(accountPath + "/pages/projects/" + encodeURIComponent(project.name) + "/domains");
    pagesProjectDomains[project.name] = rows.map(domain => ({
      name: domain.name || null, status: domain.status || null,
      verification_status: domain.verification_data?.status || null
    }));
  } catch (error) {
    pagesProjectDomains[project.name] = { read_error: String(error).slice(0, 1000) };
  }
}

const report = {
  audit_time_utc: new Date().toISOString(),
  read_only: true,
  zone: { id: zoneId, name: zone.name || null, status: zone.status || null },
  account_id: accountId,
  relevant_routes: relevantRoutes,
  mapped_scripts: scriptNames,
  worker_settings: workerSettings,
  worker_custom_domains: workerDomains.map(domain => ({
    id: domain.id || null, hostname: domain.hostname || null, service: domain.service || null,
    environment: domain.environment || null, zone_name: domain.zone_name || null,
    zone_id: domain.zone_id || null, enabled: domain.enabled ?? null
  })),
  pages_projects: pagesProjects.map(project => ({
    name: project.name || null, subdomain: project.subdomain || null,
    production_branch: project.production_branch || null, domains: project.domains || []
  })),
  pages_project_domains: pagesProjectDomains,
  dns_records: dnsRecords,
  d1_databases: d1.map(db => ({
    name: db.name || null, uuid: db.uuid || null,
    num_tables: db.num_tables ?? null, version: db.version || null
  })),
  r2_buckets: r2.map(bucket => ({ name: bucket.name || null, creation_date: bucket.creation_date || null })),
  worker_script_inventory: scripts.map(script => ({
    id: script.id || null, etag: script.etag || null, modified_on: script.modified_on || null
  }))
};

await writeFile("production-readiness-inventory.json", JSON.stringify(report, null, 2) + "\n", "utf8");
if (process.env.GITHUB_STEP_SUMMARY) {
  const lines = [
    "## Read-only Production Cloudflare inventory",
    "",
    "Zone: **" + (zone.name || zoneId) + "** · Account ID: `" + accountId + "`",
    "",
    "### Current route ownership"
  ];
  for (const route of relevantRoutes) lines.push("- `" + route.pattern + "` → `" + (route.script || "(no script)") + "`");
  lines.push("", "### Bindings on route-mapped Workers");
  for (const [script, config] of Object.entries(workerSettings)) {
    lines.push("- **" + script + "**");
    if (config.settings_read_error) lines.push("  - Settings read unavailable: " + config.settings_read_error);
    else for (const binding of config.bindings) {
      const parts = [binding.type, binding.name];
      if (binding.database_name) parts.push(binding.database_name);
      if (binding.database_id) parts.push("D1 ID " + binding.database_id);
      if (binding.bucket_name) parts.push(binding.bucket_name);
      lines.push("  - " + parts.filter(Boolean).join(" · "));
    }
  }
  lines.push("", "### Worker custom domains");
  for (const domain of workerDomains) lines.push("- `" + (domain.hostname || domain._read_error || "Unknown") + "` → `" + (domain.service || "") + "` · " + (domain.environment || ""));
  lines.push("", "### Pages projects and custom domains");
  for (const project of pagesProjects) {
    lines.push("- **" + (project.name || project._read_error || "Unknown") + "** · " + (project.subdomain || "") + " · branch " + (project.production_branch || ""));
    for (const domain of (pagesProjectDomains[project.name] || [])) if (domain.name) lines.push("  - " + domain.name + " · " + (domain.status || ""));
  }
  lines.push("", "### DNS records");
  for (const record of dnsRecords) lines.push("- `" + (record.name || "") + "` · " + (record.type || "") + " · " + (record.content || record.read_error || "") + " · proxied=" + String(record.proxied));
  lines.push("", "Visible D1 databases: **" + d1.length + "** · R2 buckets: **" + r2.length +
    "** · Worker scripts: **" + scripts.length + "**", "",
    "This audit issued Cloudflare GET requests only; no Production resources were changed.");
  await writeFile(process.env.GITHUB_STEP_SUMMARY, lines.join("\n") + "\n", { flag: "a" });
}
console.log("PASS: read-only Production route and binding inventory completed.");
console.log("GSS routes inspected: " + relevantRoutes.length + "; mapped Worker scripts: " + scriptNames.length + ".");
console.log("D1 databases: " + d1.length + "; R2 buckets: " + r2.length + "; scripts: " + scripts.length + ".");
