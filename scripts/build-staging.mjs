import { cp, mkdir, rm, stat } from "node:fs/promises";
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
  "sahyog.html", // legacy support route retained until redirects are verified
  "trust-admin.html", // separate Trust-only Admin Desk
  "trustee-profile.html", // public, slug-based Trustee profile page
  "kashi-seva-assistance.html", // public Trust-owned Kashi visitor assistance landing page
];
const pdfFiles = [
  "assets/docs/SKILL-DEVELOPMENT-EMPLOYMENT-COLLABORATION-PROGRAM.pdf",
  "assets/docs/ACCOMMODATION-HOSPITALITY.pdf",
  "assets/docs/CLOUD-KITCHEN.pdf",
  "assets/docs/ADHYATMIK-SWADESHI-PRODUCTS.pdf",
];
const rootFiles = ["sitemap.xml", "robots.txt", "_redirects"];
const optionalPublicPdfFiles = ["pdf/registration.pdf", "pdf/trust-deed.pdf"];
const rootPhotoFiles = [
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
const requiredFiles = [...htmlFiles, ...pdfFiles, ...rootFiles, ...rootPhotoFiles, "assets/css/redesign-2026.css", "assets/css/gss-glass-alignment.css", "db/trust-migrations/trust_20261130_core.sql", "db/trust-migrations/trust_20261201_trustees.sql", "db/trust-migrations/trust_20261202_trustee_profiles_and_photos.sql", "db/trust-migrations/trust_20261203_trust_update_media.sql", "db/trust-migrations/trust_20261204_legacy_babu_profile_retirement.sql", "db/trust-migrations/trust_20261204_assistant_usage_limit.sql", "assets/js/trust-forms.js", "assets/js/trust-admin.js", "assets/js/trust-admin-entry.js", "assets/js/trust-updates.js"];

const missing = requiredFiles.filter((file) => !existsSync(path.join(root, file)));
if (!existsSync(path.join(root, "assets")) || missing.length) {
  console.error("Staging build blocked. Required source files are missing:");
  for (const file of missing) console.error(` - ${file}`);
  if (!existsSync(path.join(root, "assets"))) console.error(" - assets/");
  console.error("Do not deploy until the exact source files are present.");
  process.exit(1);
}

for (const file of pdfFiles) {
  const info = await stat(path.join(root, file));
  if (!info.isFile() || info.size < 1024) {
    throw new Error(`Invalid or empty PDF: ${file}`);
  }
}

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await cp(path.join(root, "assets"), path.join(out, "assets"), { recursive: true });
for (const file of [...htmlFiles, ...rootFiles, ...rootPhotoFiles]) {
  await cp(path.join(root, file), path.join(out, file));
}

const copiedPublicPdfs = [];
for (const file of optionalPublicPdfFiles) {
  const source = path.join(root, file);
  if (!existsSync(source)) {
    console.warn("Optional public document not yet present: " + file);
    continue;
  }
  const info = await stat(source);
  const header = (await (await import("node:fs/promises")).readFile(source)).subarray(0, 5).toString("ascii");
  if (!info.isFile() || info.size < 1024 || header !== "%PDF-") {
    throw new Error("Invalid public PDF: " + file);
  }
  const target = path.join(out, file);
  await mkdir(path.dirname(target), { recursive: true });
  await cp(source, target);
  copiedPublicPdfs.push(file);
}

const copiedRootPhotos = rootPhotoFiles.filter((file) => existsSync(path.join(out, file)));
if (copiedRootPhotos.length !== 16) throw new Error(`Staging output contains ${copiedRootPhotos.length}/16 Gallery photos.`);

const copiedPdfs = pdfFiles.filter((file) => existsSync(path.join(out, file)));
if (copiedPdfs.length !== 4) throw new Error("Staging output does not contain all four service PDFs.");

console.log("PASS: isolated staging bundle assembled.");
console.log("HTML pages: " + htmlFiles.join(", "));
console.log("Service PDFs: " + pdfFiles.map((file) => path.basename(file)).join(", "));
console.log("Root Gallery photos: " + copiedRootPhotos.length + "/16 copied.");
console.log("Optional public PDFs copied: " + (copiedPublicPdfs.length ? copiedPublicPdfs.join(", ") : "none yet"));
console.log("Output: dist/ (static assets only; no Worker source, secrets, routes, or D1 bindings)");
