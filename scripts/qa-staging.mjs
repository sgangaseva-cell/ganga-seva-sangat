import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const base = "https://gss-website-staging.sgangaseva.workers.dev";
const baseOrigin = new URL(base).origin;
const routes = [
  "/",
  "/seva-vistar.html",
  "/sangat-seva.html",
  "/sahyog-kendra.html",
  "/seva-abhilekh.html",
  "/sahyog.html",
];
const viewports = [
  { name: "mobile", width: 390, height: 844 },
  { name: "desktop", width: 1440, height: 960 },
];

const browser = await chromium.launch({ headless: true });
const failures = [];

try {
  for (const viewport of viewports) {
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      deviceScaleFactor: viewport.name === "mobile" ? 2 : 1,
    });

    await mkdir(`qa-screenshots/${viewport.name}`, { recursive: true });

    for (const route of routes) {
      const page = await context.newPage();
      const pageErrors = [];
      const failedAssets = [];

      page.on("pageerror", (error) => pageErrors.push(error.message));
      page.on("response", (response) => {
        if (new URL(response.url()).origin === baseOrigin && response.status() >= 400) {
          failedAssets.push(`${response.status()} ${response.url()}`);
        }
      });

      try {
        const response = await page.goto(base + route, { waitUntil: "domcontentloaded", timeout: 45000 });
        assert.ok(response && response.status() === 200, `HTTP response failed for ${route}`);
        await page.waitForTimeout(700);

        const state = await page.evaluate(() => ({
          title: document.title.trim(),
          h1Count: document.querySelectorAll("h1").length,
          viewportWidth: document.documentElement.clientWidth,
          documentWidth: document.documentElement.scrollWidth,
          brokenImages: [...document.images]
            .filter((img) => img.hasAttribute("src") && img.getAttribute("src").trim() && img.complete && img.naturalWidth === 0)
            .map((img) => img.currentSrc || img.src),
          internalLinks: [...document.querySelectorAll("a[href]")]
            .map((anchor) => anchor.href)
            .filter((href) => {
              try { return new URL(href).origin === location.origin; }
              catch { return false; }
            }),
        }));

        assert.ok(state.title, `Missing page title: ${route}`);
        assert.equal(state.h1Count, 1, `Expected exactly one H1: ${route}`);
        assert.ok(state.documentWidth <= state.viewportWidth + 2,
          `Horizontal overflow at ${viewport.name} for ${route}: ${state.documentWidth}px > ${state.viewportWidth}px`);
        assert.deepEqual(state.brokenImages, [], `Broken images on ${route}`);

        const checked = new Set();
        for (const href of state.internalLinks) {
          const target = new URL(href);
          const key = target.pathname + target.search;
          let html = "";
          if (checked.has(key)) {
            if (target.hash && target.pathname === new URL(page.url()).pathname) {
              const found = await page.evaluate((id) => !!document.getElementById(id), decodeURIComponent(target.hash.slice(1)));
              assert.ok(found, `Broken in-page anchor: ${href}`);
            }
            continue;
          }
          checked.add(key);

          const linkResponse = await page.request.get(target.toString(), { timeout: 25000 });
          assert.equal(linkResponse.status(), 200, `Broken internal link: ${href} returned ${linkResponse.status()}`);
          if (target.hash) {
            html = await linkResponse.text();
            const id = decodeURIComponent(target.hash.slice(1));
            const found = await page.evaluate(({ source, anchorId }) => {
              const doc = new DOMParser().parseFromString(source, "text/html");
              return !!doc.getElementById(anchorId) ||
                [...doc.querySelectorAll("[name]")].some((node) => node.getAttribute("name") === anchorId);
            }, { source: html, anchorId: id });
            assert.ok(found, `Broken internal anchor: ${href}`);
          }
        }

        assert.deepEqual(failedAssets, [], `Failed same-origin assets on ${route}`);
        assert.deepEqual(pageErrors, [], `JavaScript runtime errors on ${route}`);

        if (route === "/" && viewport.name === "mobile") {
          const hamburger = page.locator("#hamburger");
          const menu = page.locator("#menu");
          if (await hamburger.count()) {
            await hamburger.click();
            await page.waitForTimeout(150);
            assert.ok(await menu.evaluate((el) => el.classList.contains("open")), "Mobile navigation did not open");
            const close = page.locator("#menuClose");
            if (await close.count()) await close.click();
            else await hamburger.click();
            await page.waitForTimeout(400);
            assert.ok(!(await menu.evaluate((el) => el.classList.contains("open"))), "Mobile navigation did not close");
          }
        }

        const screenshotName = route === "/" ? "home" : route.slice(1).replace(/\.html$/, "");
        await page.screenshot({
          path: `qa-screenshots/${viewport.name}/${screenshotName}.png`,
          fullPage: true,
          animations: "disabled",
        });

        console.log(`PASS ${viewport.name.padEnd(7)} ${route} — title, H1, layout, images, assets, internal links, anchors and JS`);
      } catch (error) {
        failures.push(`${viewport.name} ${route}: ${error.message}`);
        console.error(`FAIL ${viewport.name} ${route}: ${error.message}`);
      } finally {
        await page.close();
      }
    }

    await context.close();
  }
} finally {
  await browser.close();
}

if (failures.length) {
  console.error("\nBrowser QA failures:");
  for (const failure of failures) console.error(" - " + failure);
  process.exitCode = 1;
} else {
  console.log("\nPASS: all six Trust pages passed mobile and desktop browser QA.");
  console.log("PASS: screenshots saved under qa-screenshots/ for visual review.");
}
