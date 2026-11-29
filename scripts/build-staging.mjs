import { cp, mkdir, rm } from "node:fs/promises";
import { existsSync } from "node:fs";

const root = process.cwd();
const out = new URL("../dist/", import.meta.url);
const required = [
  "index.html",
  "assets",
  "seva-vistar.html",
  "sangat-seva.html",
  "sahyog-kendra.html",
  "seva-abhilekh.html",
  "sitemap.xml",
  "robots.txt",
];
for (const item of required) {
  if (!existsSync(new URL(item, `file://${root}/`))) {
    throw new Error(`Required staging source missing: ${item}`);
  }
}
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
for (const item of required) {
  await cp(new URL(`../${item}`, import.meta.url), new URL(`../dist/${item}`, import.meta.url), { recursive: true });
}
console.log("Staging static bundle assembled: homepage, shared assets, and four canonical pages.");
