import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const base = "https://gss-website-staging.sgangaseva.workers.dev";
const viewports = [
  { name: "mobile", width: 390, height: 844, deviceScaleFactor: 2 },
  { name: "desktop", width: 1440, height: 960, deviceScaleFactor: 1 }
];

const browser = await chromium.launch({ headless: true });
const failures = [];

try {
  for (const viewport of viewports) {
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      deviceScaleFactor: viewport.deviceScaleFactor,
      reducedMotion: "reduce"
    });

    const page = await context.newPage();
    const pageErrors = [];
    page.on("pageerror", error => pageErrors.push(error.message));

    try {
      const response = await page.goto(base + "/", {
        waitUntil: "domcontentloaded",
        timeout: 45000
      });
      assert.equal(response?.status(), 200, "Homepage must return HTTP 200");
      await page.waitForSelector("#trust-updates .trust-update-card", { timeout: 15000 });

      const apiResponse = await page.request.get(base + "/api/trust/updates?limit=8");
      assert.equal(apiResponse.status(), 200, "Trust Updates API must return HTTP 200");
      const payload = await apiResponse.json();
      assert.equal(payload.success, true, "Trust Updates API payload must be successful");
      assert.ok(Array.isArray(payload.items), "Trust Updates API must return an items array");

      const target = payload.items.find(item =>
        /kashi[\\s-]*seva[\\s-]*assistance/i.test(String(item.title || "") + " " + String(item.body || ""))
      );
      assert.ok(target, "Published Kashi Seva Assistance update must be available in D1/API");

      const card = page.locator("#trust-updates .trust-update-card").filter({
        hasText: /Kashi Seva Assistance/i
      }).first();
      assert.equal(await card.count(), 1, "Kashi Seva Assistance update card must render");

      const preview = (await card.locator("p").textContent()) || "";
      assert.ok(preview.length > 0, "Update card must show a short description");
      assert.ok(preview.length < String(target.body || "").length,
        "Update card must not render the full D1 description");
      assert.ok(preview.length <= 261, "Update card preview must stay within the compact excerpt limit");

      const readDetails = card.locator("button.trust-update-link");
      assert.equal(await readDetails.count(), 1, "Card must have one in-page Read Details control");
      assert.equal(await readDetails.evaluate(el => el.tagName), "BUTTON",
        "Read Details must be an in-page action, not an external URL anchor");

      const urlBefore = page.url();
      await readDetails.click();

      const dialog = page.locator("dialog.trust-update-dialog");
      await page.waitForFunction(() => {
        const element = document.querySelector("dialog.trust-update-dialog");
        return !!element && element.open;
      }, null, { timeout: 5000 });

      assert.equal(page.url(), urlBefore, "Read Details must not navigate away from the Trust website");
      const fullBody = await dialog.locator(".trust-update-detail-body").textContent();
      assert.equal(fullBody, target.body, "Detail view must render the complete D1 body verbatim");

      const action = dialog.locator(".trust-update-detail-action");
      assert.equal(await action.count(), 1, "Detail view must contain a separate Assistance action");
      assert.equal(await action.getAttribute("href"), "https://assist.gangasevasangat.com/",
        "Assistance action must point to the official Assistance portal");
      assert.equal(await action.getAttribute("target"), "_blank",
        "Assistance portal must open separately from the Trust website");

      const dialogMetrics = await dialog.evaluate(element => ({
        width: element.getBoundingClientRect().width,
        height: element.getBoundingClientRect().height,
        clientHeight: element.clientHeight,
        scrollHeight: element.scrollHeight,
        overflowY: getComputedStyle(element).overflowY,
        viewportWidth: document.documentElement.clientWidth
      }));
      assert.ok(dialogMetrics.width <= dialogMetrics.viewportWidth,
        "Details modal must fit inside the viewport: " + JSON.stringify(dialogMetrics));
      assert.ok(["auto", "scroll"].includes(dialogMetrics.overflowY),
        "Long details must scroll inside the modal: " + JSON.stringify(dialogMetrics));
      assert.ok(dialogMetrics.scrollHeight > dialogMetrics.clientHeight,
        "Long Assistance details must produce an internally scrollable modal: " + JSON.stringify(dialogMetrics));

      await page.screenshot({
        path: "qa-screenshots/trust-updates-" + viewport.name + "-details-open.png",
        fullPage: false
      });

      await dialog.evaluate(element => { element.scrollTop = element.scrollHeight; });
      const actionInView = await action.evaluate(element => {
        const modal = element.closest("dialog");
        const actionRect = element.getBoundingClientRect();
        const modalRect = modal.getBoundingClientRect();
        return actionRect.top >= modalRect.top && actionRect.bottom <= modalRect.bottom;
      });
      assert.equal(actionInView, true, "Assistance action must be reachable at the end of the modal");

      await dialog.locator(".trust-update-detail-close").click();
      await page.waitForFunction(() => {
        const element = document.querySelector("dialog.trust-update-dialog");
        return !!element && !element.open;
      }, null, { timeout: 5000 });
      assert.equal(await dialog.isVisible(), false, "Close must dismiss the in-page details modal");

      const focusRestored = await readDetails.evaluate(el => document.activeElement === el);
      assert.equal(focusRestored, true, "Closing details must return focus to Read Details");

      assert.deepEqual(pageErrors, [], "Homepage must not emit JavaScript errors");
      console.log("PASS " + viewport.name + ": compact card, full D1 details, internal scroll, in-page close, focus restore and Assistance link");
    } catch (error) {
      failures.push(viewport.name + ": " + (error?.stack || error?.message || String(error)));
      await page.screenshot({
        path: "qa-screenshots/trust-updates-" + viewport.name + "-failure.png",
        fullPage: false
      }).catch(() => {});
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}

if (failures.length) {
  console.error(failures.join("\\n\\n"));
  process.exitCode = 1;
} else {
  console.log("PASS: Trust Updates responsive browser QA on mobile and desktop.");
}
