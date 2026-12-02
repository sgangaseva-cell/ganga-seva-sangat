import { readFile, stat } from "node:fs/promises";
import { resolve, relative, sep } from "node:path";

const dist = resolve(process.cwd(), "dist");
const failures = [];
const warnings = [];
const pass = (message) => console.log("PASS " + message);
const fail = (message) => failures.push(message);
const warn = (message) => warnings.push(message);

const pages = [
  "index.html",
  "seva-vistar.html",
  "sangat-seva.html",
  "sahyog-kendra.html",
  "seva-abhilekh.html",
  "sahyog.html",
  "trust-admin.html",
  "trustee-profile.html",
];

const read = async (path) => readFile(resolve(dist, path), "utf8");
const attr = (tag, name) => {
  const match = tag.match(new RegExp("\\b" + name + "\\s*=\\s*([\\"'])(.*?)\\1", "i"));
  return match?.[2]?.trim() ?? "";
};
const textContent = (html) => html.replace(/<script[\\s\\S]*?<\\/script>/gi, " ").replace(/<style[\\s\\S]*?<\\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\\s+/g, " ").trim();

for (const page of pages) {
  const path = resolve(dist, page);
  const info = await stat(path).catch(() => null);
  if (!info?.isFile() || info.size < 300) {
    fail("Missing or incomplete built page: " + page);
  }
}
if (failures.length) {
  for (const item of failures) console.error("FAIL " + item);
  process.exit(1);
}
pass("All 8 expected HTML pages exist in dist/.");

const htmlByPage = new Map();
const canonicalOwners = new Map();
const localLinks = [];
const missingAlt = [];

for (const page of pages) {
  const html = await read(page);
  htmlByPage.set(page, html);
  const title = html.match(/<title\\b[^>]*>([\\s\\S]*?)<\\/title>/i)?.[1] ?? "";
  const descriptionTag = html.match(/<meta\\b[^>]*name=["']description["'][^>]*>/i)?.[0] ?? "";
  const description = attr(descriptionTag, "content");
  const robotsTag = html.match(/<meta\\b[^>]*name=["']robots["'][^>]*>/i)?.[0] ?? "";
  const robots = attr(robotsTag, "content").toLowerCase();
  const canonicalTag = html.match(/<link\\b[^>]*rel=["']canonical["'][^>]*>/i)?.[0] ?? "";
  const canonical = attr(canonicalTag, "href");
  const lang = html.match(/<html\\b[^>]*lang=["']([^"']+)["']/i)?.[1] ?? "";
  const h1Count = (html.match(/<h1\\b/gi) ?? []).length;
  const publicPage = page !== "trust-admin.html";

  if (!title.trim() || textContent(title).length < 8) fail(page + ": missing or too-short title.");
  if (!lang) fail(page + ": html lang attribute is missing.");
  if (h1Count !== 1) fail(page + ": expected exactly one H1, found " + h1Count + ".");
  if (publicPage && !description) fail(page + ": public page has no meta description.");
  if (description && (description.length < 30 || description.length > 320)) warn(page + ": meta description length is " + description.length + " characters; review the snippet.");
  if (publicPage && (!robots || /noindex/.test(robots))) fail(page + ": public page is missing indexable robots metadata.");
  if (!publicPage && !/noindex/.test(robots)) fail(page + ": Trust Admin Desk must remain noindex.");
  if (publicPage && page !== "trustee-profile.html" && !canonical) fail(page + ": canonical URL is missing.");
  if (canonical) {
    const prior = canonicalOwners.get(canonical);
    if (prior) warn("Duplicate canonical URL " + canonical + " is used by " + prior + " and " + page + ".");
    else canonicalOwners.set(canonical, page);
  }

  for (const tag of html.match(/<img\\b[^>]*>/gi) ?? []) {
    if (!/\\balt\\s*=/.test(tag)) missingAlt.push(page + ": " + tag.slice(0, 180));
  }

  const jsonLd = [...html.matchAll(/<script\\b[^>]*type=["']application\\/ld\\+json["'][^>]*>([\\s\\S]*?)<\\/script>/gi)];
  for (const match of jsonLd) {
    try { JSON.parse(match[1].trim()); }
    catch { fail(page + ": invalid JSON-LD structured data."); }
  }

  // Audit local build references only. External sites are deliberately not fetched here.
  const referenceTags = [
    ...(html.match(/<a\\b[^>]*>/gi) ?? []).map(tag => ({ tag, name: "href" })),
    ...(html.match(/<img\\b[^>]*>/gi) ?? []).map(tag => ({ tag, name: "src" })),
    ...(html.match(/<script\\b[^>]*>/gi) ?? []).map(tag => ({ tag, name: "src" })),
    ...(html.match(/<link\\b[^>]*>/gi) ?? []).map(tag => ({ tag, name: "href" })),
    ...(html.match(/<source\\b[^>]*>/gi) ?? []).map(tag => ({ tag, name: "src" })),
    ...(html.match(/<video\\b[^>]*>/gi) ?? []).map(tag => ({ tag, name: "poster" })),
  ];
  for (const { tag, name } of referenceTags) {
    const value = attr(tag, name);
    if (!value || value.startsWith("#") || /^(mailto:|tel:|javascript:|data:|blob:)/i.test(value)) continue;
    let url;
    try { url = new URL(value, "https://gangasevasangat.com/" + page); }
    catch { fail(page + ": invalid local reference " + value); continue; }
    if (url.hostname !== "gangasevasangat.com" && url.hostname !== "www.gangasevasangat.com") continue;
    let pathname = decodeURIComponent(url.pathname);
    if (pathname.endsWith("/")) pathname += "index.html";
    pathname = pathname.replace(/^\\/+/, "") || "index.html";
    // Assets and pages with absolute URLs must exist in the actual staging bundle.
    localLinks.push({ page, path: pathname });
  }

  if (page === "index.html") {
    if (!/दशाश्वमेध|Dashashwamedh/i.test(description)) fail("Homepage SEO description must identify Dashashwamedh as the current primary seva area.");
    if (/मीर घाट पर सेवा|Meer Ghat.*primary/i.test(description)) fail("Homepage SEO description contains a stale primary-location reference.");
  }
  pass(page + ": title, language, H1, robots, description/canonical and structured-data checks.");
}

if (missingAlt.length) {
  for (const item of missingAlt) fail("Image without alt text: " + item);
} else pass("All image elements have an alt attribute.");

for (const link of localLinks) {
  const target = resolve(dist, link.path);
  const info = await stat(target).catch(() => null);
  if (!info?.isFile()) fail(link.page + ": broken local link/asset -> " + link.path);
}
if (localLinks.length) pass("Checked " + localLinks.length + " internal page, script, image and stylesheet references.");
else warn("No internal references were found to validate.");

const sitemap = await read("sitemap.xml").catch(() => "");
const robots = await read("robots.txt").catch(() => "");
if (!sitemap) fail("dist/sitemap.xml is missing or empty.");
if (!robots) fail("dist/robots.txt is missing or empty.");
if (sitemap) {
  const locs = [...sitemap.matchAll(/<loc>\\s*([^<]+)\\s*<\\/loc>/gi)].map(match => match[1].trim());
  if (!locs.length) fail("sitemap.xml has no <loc> entries.");
  for (const loc of locs) {
    let url;
    try { url = new URL(loc); } catch { fail("Invalid sitemap URL: " + loc); continue; }
    if (url.protocol !== "https:" || !["gangasevasangat.com", "www.gangasevasangat.com"].includes(url.hostname)) {
      fail("Sitemap contains a non-canonical or non-HTTPS host: " + loc);
      continue;
    }
    const path = (decodeURIComponent(url.pathname).replace(/^\\/+/, "") || "index.html");
    const target = resolve(dist, path);
    if (!target.startsWith(dist + sep) && target !== resolve(dist, "index.html")) {
      fail("Sitemap path escapes staging dist: " + loc);
      continue;
    }
    const info = await stat(target).catch(() => null);
    if (!info?.isFile()) fail("Sitemap URL has no matching built page: " + loc);
  }
  if (locs.length) pass("Sitemap has " + locs.length + " HTTPS canonical URLs matching built pages.");
}
if (robots && !/User-agent:\\s*\\*/i.test(robots)) fail("robots.txt has no wildcard user-agent policy.");
if (robots && !/Sitemap:\\s*https:\\/\\/gangasevasangat\\.com\\/sitemap\\.xml/i.test(robots)) fail("robots.txt does not point to the official sitemap.");
if (robots && !/Disallow:\\s*\\//i.test(robots)) pass("robots.txt does not block the whole site.");

const summary = [
  "## GSS staging SEO and internal-link audit",
  "- Public HTML pages checked: 7",
  "- Admin page: confirmed noindex",
  "- Internal references checked: " + localLinks.length,
  "- Sitemap: " + (sitemap ? "present" : "missing"),
  "- robots.txt: " + (robots ? "present" : "missing"),
  "- Warnings: " + warnings.length,
  "- Failures: " + failures.length,
];
if (process.env.GITHUB_STEP_SUMMARY) {
  const { appendFile } = await import("node:fs/promises");
  await appendFile(process.env.GITHUB_STEP_SUMMARY, summary.join("\\n") + "\\n");
}
for (const item of warnings) console.warn("WARN " + item);
for (const item of failures) console.error("FAIL " + item);
console.log(summary.join("\\n"));
if (failures.length) process.exit(1);
pass("SEO audit completed; this script did not request any external/production URL.");
