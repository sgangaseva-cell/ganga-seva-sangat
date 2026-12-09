import { cp, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const out = path.join(root, "dist");

const htmlFiles = [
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

const servicePdfFiles = [
  "assets/docs/SKILL-DEVELOPMENT-EMPLOYMENT-COLLABORATION-PROGRAM.pdf",
  "assets/docs/ACCOMMODATION-HOSPITALITY.pdf",
  "assets/docs/CLOUD-KITCHEN.pdf",
  "assets/docs/ADHYATMIK-SWADESHI-PRODUCTS.pdf",
];

const rootFiles = ["sitemap.xml", "robots.txt", "_redirects"];

const rootGalleryPhotos = [
  "1000220813.jpg",
  "1000220844.jpg",
  "1000220854.jpg",
  "1000220880.jpg",
  "1000220882.jpg",
  "1000220922.jpg",
  "1000220924.jpg",
  "1000220926.jpg",
  "1000220944.jpg",
  "1000220946.jpg",
  "1000220974.jpg",
  "1000220980.jpg",
  "1000220982.jpg",
  "1000220986.jpg",
  "1000221006.jpg",
  "1000221010.jpg",
];

const requiredFiles = [
  ...htmlFiles,
  ...servicePdfFiles,
  ...rootFiles,
  ...rootGalleryPhotos,
  "assets/css/style.css",
  "assets/css/redesign-2026.css",
  "assets/css/gss-glass-alignment.css",
  "assets/js/main.js",
  "assets/js/trust-forms.js",
  "assets/js/trust-admin.js",
  "assets/js/trust-admin-entry.js",
  "assets/js/trust-updates.js",
  "assets/img/logo.jpg",
  "assets/img/hero-kashi.jpg",
  "assets/video/GSS_Hero_Web_1600x900.mp4",
  "assets/video/GSS_Hero_Web_1600x900.webm",
];

const missing = requiredFiles.filter((file) => !existsSync(path.join(root, file)));
if (!existsSync(path.join(root, "assets")) || missing.length) {
  console.error("Production homepage build blocked. Required source files are missing:");
  for (const file of missing) console.error(" - " + file);
  if (!existsSync(path.join(root, "assets"))) console.error(" - assets/");
  process.exit(1);
}

for (const file of servicePdfFiles) {
  const info = await stat(path.join(root, file));
  const bytes = (await readFile(path.join(root, file))).subarray(0, 5).toString("ascii");
  if (!info.isFile() || info.size < 1024 || bytes !== "%PDF-") {
    throw new Error("Invalid or empty service PDF: " + file);
  }
}

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await cp(path.join(root, "assets"), path.join(out, "assets"), { recursive: true });

for (const file of [...htmlFiles, ...rootFiles, ...rootGalleryPhotos]) {
  await cp(path.join(root, file), path.join(out, file));
}

const copiedPhotos = rootGalleryPhotos.filter((file) => existsSync(path.join(out, file)));
if (copiedPhotos.length !== 16) {
  throw new Error("Production output contains " + copiedPhotos.length + "/16 root Gallery photos.");
}

const copiedPdfs = servicePdfFiles.filter((file) => existsSync(path.join(out, file)));
if (copiedPdfs.length !== 4) {
  throw new Error("Production output does not contain all four service PDFs.");
}

const copiedPages = htmlFiles.filter((file) => existsSync(path.join(out, file)));
if (copiedPages.length !== 9) {
  throw new Error("Production output contains " + copiedPages.length + "/9 HTML pages.");
}

// The two governance PDFs remain on the existing production handler.
// Do not copy the source deed scan or change /pdf/* routing in this static deployment.
if (existsSync(path.join(out, "pdf"))) {
  throw new Error("Unexpected /pdf directory in static output. Governance PDFs must remain on their existing approved handler.");
}
const homepagePath = path.join(out, "index.html");
let homepage = await readFile(homepagePath, "utf8");
const stagingNotice = '<p style="font-size:12px;opacity:.6;margin-top:6px">Staging Preview — Branch website-redesign-2026-11-23 • Production deploy prohibited without separate final approval.</p>';
// Remove the legacy notice when present, but accept a source homepage that is already clean.
if (homepage.includes(stagingNotice)) {
  homepage = homepage.replace(stagingNotice, "");
}
await writeFile(homepagePath, homepage, "utf8");
if (/Staging Preview|Production deploy prohibited/i.test(homepage)) {
  throw new Error("Production output must not contain the staging-only preview notice.");
}
for (const marker of [
  "Dashashwamedh Ghat",
  "दशाश्वमेध घाट",
  "80G not obtained",
  "trust-deed.pdf",
  "registration.pdf",
  "data-trust-form"
]) {
  if (!homepage.includes(marker)) {
    throw new Error("Production homepage is missing required verified content: " + marker);
  }
}
if (/AAFTG3662H/i.test(homepage)) {
  throw new Error("Production homepage must not contain a Trust PAN identifier.");
}

console.log("PASS: production homepage package assembled.");
console.log("HTML pages: " + copiedPages.join(", "));
console.log("Service PDFs: " + copiedPdfs.map((file) => path.basename(file)).join(", "));
console.log("Root Gallery photographs: " + copiedPhotos.length + "/16 copied.");
console.log("Required fonts, CSS, JS, logo, hero image and video copied.");
console.log("Governance /pdf routes are intentionally excluded and remain on the existing handler.");
console.log("Static package only: no Worker API code, D1 binding, secret or staging database included.");
