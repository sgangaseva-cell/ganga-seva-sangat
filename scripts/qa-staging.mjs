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
  { name: "mobile", width: 390, height: 844, deviceScaleFactor: 2 },
  { name: "desktop", width: 1440, height: 960, deviceScaleFactor: 1 },
];

const browser = await chromium.launch({ headless: true });
const failures = [];

try {
  for (const viewport of viewports) {
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      deviceScaleFactor: viewport.deviceScaleFactor,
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
        await page.waitForTimeout(500);

        const logScrollOffset = async (stage) => {
          const offsets = await page.evaluate(() => ({
            windowX: window.scrollX,
            bodyX: document.body.scrollLeft,
            rootX: document.documentElement.scrollLeft,
            heroLeft: document.querySelector(".hero")?.getBoundingClientRect().left ?? null,
            menu: (() => {
              const el = document.getElementById("menu");
              if (!el) return null;
              const rect = el.getBoundingClientRect();
              const style = getComputedStyle(el);
              return {
                left: rect.left, right: rect.right, width: rect.width,
                top: rect.top, bottom: rect.bottom,
                transform: style.transform, visibility: style.visibility,
                position: style.position, open: el.classList.contains("open"),
              };
            })(),
          }));
          console.log(`SCROLL OFFSET ${viewport.name} ${stage} ${JSON.stringify(offsets)}`);
        };

        if (route === "/") {
          if (viewport.name === "mobile") await logScrollOffset("initial");
          const hamburger = page.locator("#hamburger");
          const menu = page.locator("#menu");
          const languageTrigger = page.locator("#languageTrigger");
          const languageMenu = page.locator("#languageMenu");
          const connectTrigger = page.locator("#connectTrigger");
          const connectDropdown = page.locator("#connectDropdown");
          const connectLinks = page.locator(".connect-links");

          if (viewport.name === "mobile") {
            const connectInfo = await page.evaluate(() => {
              const el = document.getElementById("connectTrigger");
              const wrap = document.getElementById("connectWrap");
              const style = el ? getComputedStyle(el) : null;
              const rect = el ? el.getBoundingClientRect() : null;
              return {
                exists: !!el,
                viewportWidth: window.innerWidth,
                mobileMedia: matchMedia("(max-width: 980px)").matches,
                display: style?.display || null,
                visibility: style?.visibility || null,
                width: rect?.width || 0,
                height: rect?.height || 0,
                left: rect?.left || null,
                right: rect?.right || null,
                parentDisplay: wrap ? getComputedStyle(wrap).display : null,
                stylesheets: [...document.styleSheets].map((sheet) => sheet.href).filter(Boolean),
              };
            });
            assert.ok(await connectTrigger.isVisible(), `Mobile connect trigger is missing: ${JSON.stringify(connectInfo)}`);
            assert.equal(await connectLinks.isVisible(), false, "Desktop social links must be collapsed on mobile");
            await connectTrigger.click();
            await logScrollOffset("connect-open");
            assert.ok(await connectDropdown.isVisible(), "Mobile connect dropdown did not open");
            assert.equal(await connectTrigger.getAttribute("aria-expanded"), "true");
            await page.keyboard.press("Escape");
            await logScrollOffset("connect-close");
            assert.equal(await connectDropdown.isVisible(), false, "Escape did not close connect dropdown");
            assert.equal(await connectTrigger.getAttribute("aria-expanded"), "false");
            if (await hamburger.count()) {
              await hamburger.click();
              await page.waitForTimeout(400);
              await logScrollOffset("nav-open");
              const openMenuMetrics = await menu.evaluate((el) => {
                const rect = el.getBoundingClientRect();
                const style = getComputedStyle(el);
                return { left: rect.left, right: rect.right, width: rect.width, visibility: style.visibility, transform: style.transform };
              });
              assert.ok(openMenuMetrics.left >= -2 && openMenuMetrics.right <= viewport.width + 2,
                `Mobile drawer outside viewport: ${JSON.stringify(openMenuMetrics)}`);
              assert.equal(openMenuMetrics.visibility, "visible", "Open mobile drawer is not visible");
              assert.ok(await menu.evaluate((el) => el.classList.contains("open")), "Mobile navigation did not open");
            }
          } else {
            assert.ok(await connectLinks.isVisible(), "Desktop social links should be inline");
            assert.equal(await connectTrigger.isVisible(), false, "Mobile connect trigger should be hidden on desktop");
          }

          assert.equal(await languageMenu.isVisible(), false, "Language menu must be closed on initial load");
          await languageTrigger.click();
          if (viewport.name === "mobile") await logScrollOffset("language-open");
          assert.ok(await languageMenu.isVisible(), "Language menu did not open");
          assert.equal(await languageTrigger.getAttribute("aria-expanded"), "true");
          await page.keyboard.press("Escape");
          if (viewport.name === "mobile") await logScrollOffset("language-close");
          assert.equal(await languageMenu.isVisible(), false, "Escape did not close language menu");
          assert.equal(await languageTrigger.getAttribute("aria-expanded"), "false");

          if (viewport.name === "mobile" && await hamburger.count()) {
            const stillOpen = await menu.evaluate((el) => el.classList.contains("open"));
            if (stillOpen) {
              const close = page.locator("#menuClose");
              if (await close.isVisible()) await close.click();
              else await hamburger.click();
            }
            await page.waitForTimeout(450);
            const menuState = await page.evaluate(() => {
              const el = document.getElementById("menu");
              const rect = el.getBoundingClientRect();
              return {
                open: el.classList.contains("open"),
                visibility: getComputedStyle(el).visibility,
                pointerEvents: getComputedStyle(el).pointerEvents,
                left: rect.left,
                right: rect.right,
                viewportWidth: window.innerWidth,
                expanded: document.getElementById("hamburger").getAttribute("aria-expanded"),
              };
            });
            assert.equal(menuState.open, false, "Mobile navigation did not close");
            assert.equal(menuState.expanded, "false", "Hamburger aria-expanded was not reset");
            assert.equal(menuState.visibility, "hidden", "Closed mobile navigation is still visible");
            assert.equal(menuState.pointerEvents, "none", "Closed mobile navigation still receives pointer events");
          }
        }

        if (route === "/") {
          const volunteerSearch = page.locator("#gssVolSearch");
          const volunteerProfession = page.locator("#gssVolProfession");
          const volunteerCards = page.locator("#gssVolGrid .volunteer-card");
          const totalVolunteers = await volunteerCards.count();
          assert.ok(totalVolunteers > 0, "Volunteer directory has no cards");

          await volunteerSearch.fill("रवि यादव");
          assert.equal(await page.locator("#gssVolGrid .volunteer-card:not([hidden])").count(), 1,
            "Volunteer search did not narrow to the matching person");
          assert.ok((await page.locator("#gssVolCount").textContent()).includes("1"));

          await volunteerSearch.fill("ऐसा कोई नाम नहीं");
          assert.equal(await page.locator("#gssVolGrid .volunteer-card:not([hidden])").count(), 0,
            "No-result volunteer search did not filter all cards");
          assert.ok(await page.locator("#gssVolEmpty").isVisible(), "Volunteer no-results message is missing");

          await volunteerSearch.fill("");
          await volunteerProfession.selectOption({ label: "सेवा प्रदाता" });
          const professionMatches = await page.locator("#gssVolGrid .volunteer-card:not([hidden])").count();
          assert.ok(professionMatches > 0 && professionMatches < totalVolunteers,
            "Volunteer profession filter did not narrow the directory");
          await volunteerProfession.selectOption("");
          assert.equal(await page.locator("#gssVolGrid .volunteer-card:not([hidden])").count(), totalVolunteers,
            "Volunteer directory did not restore after clearing filters");

          const iconSizes = await page.evaluate(() => ({
            profession: document.querySelector(".gss-profession svg")?.getBoundingClientRect().width || 0,
            search: document.querySelector(".gss-vol-search svg")?.getBoundingClientRect().width || 0,
          }));
          assert.ok(iconSizes.profession > 0 && iconSizes.profession <= 24,
            `Profession icon is incorrectly sized: ${iconSizes.profession}px`);
          assert.ok(iconSizes.search > 0 && iconSizes.search <= 24,
            `Volunteer search icon is incorrectly sized: ${iconSizes.search}px`);
          await page.evaluate(() => {
            document.documentElement.style.scrollBehavior = "auto";
            window.scrollTo(0, 0);
          });
          await page.waitForTimeout(120);
        }

        // Simulate real scrolling so reveal-on-scroll content is actually made visible
        // before the full-page screenshot and hidden-content assertion.
        if (route === "/") {
          const trusteeGrid = page.locator("#trustees .trustee-grid");
          const volunteerGrid = page.locator("#volunteers .volunteer-grid");
          assert.equal(await trusteeGrid.evaluate((el) => el.classList.contains("gss-auto-carousel")), false,
            "Trustee directory should not hide entries in an auto-carousel");
          assert.equal(await volunteerGrid.evaluate((el) => el.classList.contains("gss-auto-carousel")), false,
            "Volunteer directory should not hide entries in an auto-carousel");
        }

        const revealPending = await page.evaluate(async () => {
          const root = document.documentElement;
          const previousBehavior = root.style.scrollBehavior;
          root.style.scrollBehavior = "auto";
          const step = Math.max(240, Math.floor(window.innerHeight * 0.65));
          const max = root.scrollHeight;
          for (let y = 0; y <= max; y += step) {
            window.scrollTo(0, y);
            await new Promise((resolve) => setTimeout(resolve, 110));
          }
          window.scrollTo(0, max);
          await new Promise((resolve) => setTimeout(resolve, 300));
          const pending = [...document.querySelectorAll(".reveal:not(.in)")].filter((el) => {
            const style = getComputedStyle(el);
            const rect = el.getBoundingClientRect();
            return style.display !== "none" && style.visibility !== "hidden" &&
              rect.width > 0 && rect.height > 0 && !el.closest("[hidden],[aria-hidden='true']");
          }).map((el) => {
            const rect = el.getBoundingClientRect();
            return `${el.tagName.toLowerCase()}#${el.id || "-"}.${String(el.className).replace(/\\s+/g, ".")}@top:${Math.round(rect.top)}`;
          });
          window.scrollTo(0, 0);
          await new Promise((resolve) => setTimeout(resolve, 180));
          root.style.scrollBehavior = previousBehavior;
          return pending;
        });
        assert.equal(revealPending.length, 0,
          `Visible reveal-on-scroll content stayed hidden on ${route}: ${revealPending.join(" | ")}`);
        if (route === "/") {
          const trusteeTotal = await page.locator("#trustees .trustee-card:not([hidden])").count();
          const trusteeVisible = await page.locator("#trustees .trustee-card:not([hidden]):visible").count();
          const volunteerTotal = await page.locator("#volunteers .volunteer-card").count();
          const volunteerVisible = await page.locator("#volunteers .volunteer-card:not([hidden]):visible").count();
          assert.ok(trusteeTotal > 0 && trusteeVisible === trusteeTotal,
            `Not all trustee entries are visible: ${trusteeVisible}/${trusteeTotal}`);
          assert.ok(volunteerTotal > 0 && volunteerVisible === volunteerTotal,
            `Not all volunteer entries are visible: ${volunteerVisible}/${volunteerTotal}`);
        }

        const state = await page.evaluate(() => ({
          title: document.title.trim(),
          h1Count: document.querySelectorAll("h1").length,
          viewportWidth: document.documentElement.clientWidth,
          documentWidth: document.documentElement.scrollWidth,
          windowScrollX: window.scrollX,
          bodyWidth: document.body.getBoundingClientRect().width,
          bodyLeft: document.body.getBoundingClientRect().left,
          headerHeight: document.querySelector("header")?.getBoundingClientRect().height || 0,
          headerWidth: document.querySelector("header")?.getBoundingClientRect().width || 0,
          updateHeight: document.querySelector(".sangat-update")?.getBoundingClientRect().height || 0,
          updateWindowHeight: document.querySelector(".sangat-update-window")?.getBoundingClientRect().height || 0,
          updateWindowWidth: document.querySelector(".sangat-update-window")?.getBoundingClientRect().width || 0,
          updateWhiteSpace: document.querySelector(".sangat-update-window") ? getComputedStyle(document.querySelector(".sangat-update-window")).whiteSpace : "",
          updateOverflowX: document.querySelector(".sangat-update-window") ? getComputedStyle(document.querySelector(".sangat-update-window")).overflowX : "",
          heroWidth: document.querySelector(".hero")?.getBoundingClientRect().width || 0,
          heroLeft: document.querySelector(".hero")?.getBoundingClientRect().left || 0,
          wrapWidth: document.querySelector("header .wrap")?.getBoundingClientRect().width || 0,
          bodyScrollLeft: document.body.scrollLeft,
          rootScrollLeft: document.documentElement.scrollLeft,
          visualViewportLeft: window.visualViewport?.offsetLeft || 0,
          heroParents: (() => {
            const rows = [];
            let el = document.querySelector(".hero");
            for (let level = 0; el && level < 5; level++, el = el.parentElement) {
              const rect = el.getBoundingClientRect();
              const style = getComputedStyle(el);
              rows.push({
                tag: el.tagName.toLowerCase(), id: el.id || "", className: String(el.className || ""),
                left: rect.left, width: rect.width, marginLeft: style.marginLeft,
                position: style.position, transform: style.transform, scrollLeft: el.scrollLeft,
              });
            }
            return rows;
          })(),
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
        assert.equal(state.windowScrollX, 0, `Page retained horizontal scroll offset on ${route}`);
        assert.ok(state.bodyLeft >= -2 && Math.abs(state.bodyWidth - state.viewportWidth) <= 2,
          `Body does not fill viewport on ${route}: left=${state.bodyLeft}, width=${state.bodyWidth}, viewport=${state.viewportWidth}`);
        if (viewport.name === "mobile" && route === "/") {
          console.log("MOBILE HOME LAYOUT " + JSON.stringify({
            viewport: state.viewportWidth, body: state.bodyWidth, header: state.headerWidth,
            hero: state.heroWidth, heroLeft: state.heroLeft, headerWrap: state.wrapWidth,
            headerHeight: state.headerHeight, windowScrollX: state.windowScrollX,
            bodyScrollLeft: state.bodyScrollLeft, rootScrollLeft: state.rootScrollLeft,
            visualViewportLeft: state.visualViewportLeft, parents: state.heroParents,
          }));
          assert.ok(state.headerHeight <= 100, `Mobile header too tall: ${state.headerHeight}px`);
          assert.ok(state.headerWidth >= state.viewportWidth - 2,
            `Mobile header width mismatch: ${state.headerWidth}px vs ${state.viewportWidth}px`);
          assert.ok(state.heroWidth >= state.viewportWidth - 2,
            `Mobile hero width mismatch: ${state.heroWidth}px vs ${state.viewportWidth}px`);
          assert.ok(Math.abs(state.heroLeft) <= 2,
            `Mobile hero is horizontally shifted: left=${state.heroLeft}px; parents=${JSON.stringify(state.heroParents)}`);
          assert.equal(state.bodyScrollLeft, 0, `Body retained horizontal scroll offset: ${state.bodyScrollLeft}px`);
          assert.equal(state.rootScrollLeft, 0, `Root retained horizontal scroll offset: ${state.rootScrollLeft}px`);
        }
        if (route === "/") {
          assert.ok(state.updateHeight <= 56, `Trust updates strip wrapped or grew too tall: ${state.updateHeight}px`);
          assert.ok(state.updateWindowHeight <= 40, `Trust updates track wrapped into multiple lines: ${state.updateWindowHeight}px`);
          assert.equal(state.updateWhiteSpace, "nowrap", "Trust updates strip must remain one line");
          assert.ok(state.updateOverflowX === "auto" || state.updateOverflowX === "scroll",
            `Trust updates strip must be swipe-scrollable, got overflow-x=${state.updateOverflowX}`);
        }
        assert.deepEqual(state.brokenImages, [], `Broken images on ${route}`);

        const checked = new Set();
        for (const href of state.internalLinks) {
          const target = new URL(href);
          const key = target.pathname + target.search;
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
            const html = await linkResponse.text();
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

        const screenshotName = route === "/" ? "home" : route.slice(1).replace(/\.html$/, "");
        const mobileHomepage = viewport.name === "mobile" && route === "/";
        const screenshot = await page.screenshot({
          path: `qa-screenshots/${viewport.name}/${screenshotName}.png`,
          fullPage: !mobileHomepage,
          animations: "disabled",
        });
        const screenshotWidth = screenshot.readUInt32BE(16);
        const expectedScreenshotWidth = viewport.width * viewport.deviceScaleFactor;
        if (mobileHomepage) {
          assert.equal(screenshotWidth, expectedScreenshotWidth,
            `Mobile homepage viewport screenshot width mismatch: ${screenshotWidth}px, expected ${expectedScreenshotWidth}px`);
        }

        console.log(`PASS ${viewport.name.padEnd(7)} ${route} — layout, reveal, language menu, links, anchors, images and JS`);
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
  console.log("PASS: language menu, reveal-on-scroll, internal links, anchors and screenshot viewport widths verified.");
  console.log("PASS: screenshots saved under qa-screenshots/ for visual review.");
}
