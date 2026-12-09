import { readFile, stat, appendFile } from "node:fs/promises";
import { resolve, sep } from "node:path";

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
  "kashi-seva-assistance.html",
];
const read = (path) => readFile(resolve(dist, path), "utf8");
const attr = (tag, name) => {
  const match = tag.match(new RegExp("\\b" + name + "\\s*=\\s*([\"'])(.*?)\\1", "i"));
  return match?.[2]?.trim() ?? "";
};
const cleanText = (value) => value
  .replace(/<script[\s\S]*?<\/script>/gi, " ")
  .replace(/<style[\s\S]*?<\/style>/gi, " ")
  .replace(/<[^>]+>/g, " ")
  .replace(/&nbsp;/g, " ")
  .replace(/&amp;/g, "&")
  .replace(/\s+/g, " ")
  .trim();

for (const page of pages) {
  const info = await stat(resolve(dist, page)).catch(() => null);
  if (!info?.isFile() || info.size < 300) fail("Missing or incomplete built page: " + page);
}
if (failures.length) {
  for (const item of failures) console.error("FAIL " + item);
  process.exit(1);
}
pass("All 9 expected HTML pages exist in dist/.");

const assistancePage = await read("kashi-seva-assistance.html");
for (const [label, marker] of [
  ["canonical URL", 'href="https://gangasevasangat.com/kashi-seva-assistance.html"'],
  ["Assistance app CTA", 'https://assist.gangasevasangat.com/'],
  ["booking-not-confirmed disclosure", "अनुरोध अपने-आप बुकिंग की पुष्टि नहीं"],
  ["availability confirmation disclosure", "उपलब्धता"],
  ["Trust contact", "sgangaseva@gmail.com"],
  ["local operating hours", "6:00 बजे"],
  ["Kashi darshan category", "काशी दर्शन सहायता"],
  ["Puja category", "पूजा एवं आध्यात्मिक सेवा"],
  ["Pitra guidance category", "पितृ सेवा संबंधी मार्गदर्शन"],
  ["Stay category", "ठहरने की जानकारी"],
  ["Food and prasad category", "भोजन एवं प्रसाद"],
  ["Local assistance category", "स्थानीय सहायता"],
]) {
  if (!assistancePage.includes(marker)) fail("Kashi assistance landing page is missing " + label + ".");
}
const assistanceRobotsTag = assistancePage.match(/<meta\b[^>]*name=["']robots["'][^>]*>/i)?.[0] ?? "";
const assistanceRobots = attr(assistanceRobotsTag, "content").toLowerCase();
if (!assistanceRobots || /noindex/.test(assistanceRobots)) fail("Kashi assistance landing page must remain indexable.");
pass("Kashi assistance landing page includes its canonical URL, app CTA, service categories and transparent request/availability terms.");

const canonicalOwners = new Map();
const localLinks = [];
const missingAlt = [];

for (const page of pages) {
  const html = await read(page);
  const title = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "";
  const descriptionTag = html.match(/<meta\b[^>]*name=["']description["'][^>]*>/i)?.[0] ?? "";
  const description = attr(descriptionTag, "content");
  const robotsTag = html.match(/<meta\b[^>]*name=["']robots["'][^>]*>/i)?.[0] ?? "";
  const robots = attr(robotsTag, "content").toLowerCase();
  const canonicalTag = html.match(/<link\b[^>]*rel=["']canonical["'][^>]*>/i)?.[0] ?? "";
  const canonical = attr(canonicalTag, "href");
  const lang = html.match(/<html\b[^>]*lang=["']([^"']+)["']/i)?.[1] ?? "";
  const h1Count = (html.match(/<h1\b/gi) ?? []).length;
  const isAdmin = page === "trust-admin.html";
  const isTemplateOrAlias = page === "trustee-profile.html" || page === "sahyog.html";
  const isPublic = !isAdmin && !isTemplateOrAlias;

  if (!title.trim() || cleanText(title).length < 8) fail(page + ": missing or too-short title.");
  if (!lang) fail(page + ": html lang attribute is missing.");
  if (h1Count !== 1) fail(page + ": expected exactly one H1, found " + h1Count + ".");
  if (isPublic && !description) fail(page + ": public page has no meta description.");
  if (description && (description.length < 30 || description.length > 320)) warn(page + ": meta description length is " + description.length + " characters; review the snippet.");
  if (isPublic && (!robots || /noindex/.test(robots))) fail(page + ": public page is missing indexable robots metadata.");
  if ((isAdmin || isTemplateOrAlias) && !/noindex/.test(robots)) fail(page + ": internal Admin/template/redirect page must remain noindex.");
  if (isPublic && !canonical) fail(page + ": canonical URL is missing.");
  if (isPublic) {
    const socialMarkers = [
      'property="og:title"', 'property="og:description"', 'property="og:url"', 'property="og:image"',
      'name="twitter:card"', 'name="twitter:title"', 'name="twitter:description"', 'name="twitter:image"'
    ];
    for (const marker of socialMarkers) {
      if (!html.toLowerCase().includes(marker.toLowerCase())) fail(page + ": missing social metadata " + marker + ".");
    }
  }
  if (page === "sahyog.html" && canonical !== "https://gangasevasangat.com/sahyog-kendra.html") {
    fail("sahyog.html must canonicalize to the active Sahyog Kendra page.");
  }
  if (canonical && isPublic) {
    const prior = canonicalOwners.get(canonical);
    if (prior) warn("Duplicate canonical URL " + canonical + " is used by " + prior + " and " + page + ".");
    else canonicalOwners.set(canonical, page);
  }

  for (const tag of html.match(/<img\b[^>]*>/gi) ?? []) {
    if (!/\balt\s*=/.test(tag)) missingAlt.push(page + ": " + tag.slice(0, 180));
  }
  const jsonLd = [...html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  for (const match of jsonLd) {
    try { JSON.parse(match[1].trim()); }
    catch { fail(page + ": invalid JSON-LD structured data."); }
  }

  // Inspect only local references represented in the staging build.
  const referenceTags = [
    ...(html.match(/<a\b[^>]*>/gi) ?? []).map(tag => ({ tag, name: "href" })),
    ...(html.match(/<img\b[^>]*>/gi) ?? []).map(tag => ({ tag, name: "src" })),
    ...(html.match(/<script\b[^>]*>/gi) ?? []).map(tag => ({ tag, name: "src" })),
    ...(html.match(/<link\b[^>]*>/gi) ?? []).map(tag => ({ tag, name: "href" })),
    ...(html.match(/<source\b[^>]*>/gi) ?? []).map(tag => ({ tag, name: "src" })),
    ...(html.match(/<video\b[^>]*>/gi) ?? []).map(tag => ({ tag, name: "poster" })),
  ];
  for (const { tag, name } of referenceTags) {
    const value = attr(tag, name);
    if (!value || value.startsWith("#") || /^(mailto:|tel:|javascript:|data:|blob:)/i.test(value)) continue;
    let url;
    try { url = new URL(value, "https://gangasevasangat.com/" + page); }
    catch { fail(page + ": invalid reference " + value); continue; }
    if (!["gangasevasangat.com", "www.gangasevasangat.com"].includes(url.hostname)) continue;
    let pathname = decodeURIComponent(url.pathname);
    if (pathname.endsWith("/")) pathname += "index.html";
    pathname = pathname.replace(/^\/+/, "") || "index.html";
    localLinks.push({ page, path: pathname });
  }

  if (page === "index.html") {
    if (!/दशाश्वमेध|Dashashwamedh/i.test(description)) fail("Homepage SEO description must identify Dashashwamedh as the current primary seva area.");
    if (/मीर घाट पर सेवा|Meer Ghat.*primary/i.test(description)) fail("Homepage SEO description contains a stale primary-location reference.");
    if (/\\bPAN\\b|\\b[A-Z]{5}[0-9]{4}[A-Z]\\b/.test(html)) fail("Homepage must not expose the Trust PAN or a PAN-format identifier.");
    if (/href=["'][^"']*80g-12a\\.pdf/i.test(html)) fail("Do not link a non-existent 80G/12A certificate before it is issued.");
    if (!/80G[^<]{0,80}(?:अभी प्राप्त नहीं|not obtained)/i.test(html)) fail("Homepage must state accurately that 80G has not been obtained.");
    if (!/12A[^<]{0,100}(?:पुष्टि आवश्यक|status to be confirmed)/i.test(html)) fail("Homepage must say 12A status requires confirmation, not imply 80G is pending.");
  }
  pass(page + ": title, language, H1, robots, description/canonical and structured-data checks.");
}

if (missingAlt.length) {
  for (const item of missingAlt) fail("Image without alt text: " + item);
} else pass("All image elements have an alt attribute.");

const workerRoutedGovernancePdfs = new Set(["pdf/registration.pdf", "pdf/trust-deed.pdf"]);
for (const link of localLinks) {
  const target = resolve(dist, link.path);
  const info = await stat(target).catch(() => null);
  if (!info?.isFile()) {
    if (workerRoutedGovernancePdfs.has(link.path)) {
      pass(link.path + " is intentionally served by the existing Trust Worker route, not the static package.");
    } else {
      fail(link.page + ": broken local link/asset -> " + link.path);
    }
  }
}
pass("Checked " + localLinks.length + " internal page, script, image and stylesheet references.");

const sitemap = await read("sitemap.xml").catch(() => "");
const robots = await read("robots.txt").catch(() => "");
if (!sitemap) fail("dist/sitemap.xml is missing or empty.");
if (!robots) fail("dist/robots.txt is missing or empty.");
if (sitemap) {
  const locs = [...sitemap.matchAll(/<loc>\s*([^<]+)\s*<\/loc>/gi)].map(match => match[1].trim());
  if (!locs.length) fail("sitemap.xml has no <loc> entries.");
  for (const loc of locs) {
    let url;
    try { url = new URL(loc); } catch { fail("Invalid sitemap URL: " + loc); continue; }
    if (url.protocol !== "https:" || !["gangasevasangat.com", "www.gangasevasangat.com"].includes(url.hostname)) {
      fail("Sitemap contains a non-canonical or non-HTTPS host: " + loc);
      continue;
    }
    const path = decodeURIComponent(url.pathname).replace(/^\/+/, "") || "index.html";
    const target = resolve(dist, path);
    if (!target.startsWith(dist + sep) && target !== resolve(dist, "index.html")) {
      fail("Sitemap path escapes staging dist: " + loc);
      continue;
    }
    const info = await stat(target).catch(() => null);
    if (!info?.isFile()) fail("Sitemap URL has no matching built page: " + loc);
  }
  if (locs.length !== 6) fail("Static sitemap must contain exactly six stable Trust pages; current published Trustee profiles are appended dynamically from D1.");
  if (/trustee-profile\.html|\/trustees\//i.test(sitemap)) fail("Static sitemap must not contain old profile template URLs; published profile URLs are generated dynamically from D1.");
  if (locs.length) pass("Static sitemap has " + locs.length + " stable HTTPS canonical URLs matching built pages; published Trustee profiles are added at request time.");
}
if (robots && !/User-agent:\s*\*/i.test(robots)) fail("robots.txt has no wildcard user-agent policy.");
if (robots && !/Sitemap:\s*https:\/\/gangasevasangat\.com\/sitemap\.xml/i.test(robots)) fail("robots.txt does not point to the official sitemap.");
if (robots && !/Disallow:\s*\//i.test(robots)) pass("robots.txt does not block the whole site.");

const summary = [
  "## GSS staging SEO and internal-link audit",
  "- HTML documents checked: " + pages.length,
  "- Admin page: confirmed noindex",
  "- Internal references checked: " + localLinks.length,
  "- Sitemap: " + (sitemap ? "present" : "missing"),
  "- robots.txt: " + (robots ? "present" : "missing"),
  "- Warnings: " + warnings.length,
  "- Failures: " + failures.length,
];
if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, summary.join("\n") + "\n");
for (const item of warnings) console.warn("WARN " + item);
for (const item of failures) console.error("FAIL " + item);
console.log(summary.join("\n"));
if (failures.length) process.exit(1);
pass("SEO audit completed; no external or production URL was requested.");
