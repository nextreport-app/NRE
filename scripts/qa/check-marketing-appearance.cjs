/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS supports externally supplied Playwright via NODE_PATH. */
// Read-only browser review. Uses a fresh context and never signs in or changes account data.
const { chromium } = require("playwright");
const fs = require("node:fs");
const assert = require("node:assert/strict");
const baseURL = process.env.NRE_QA_URL || "http://localhost:3215";
const outputDir = process.env.NRE_QA_OUTPUT || "/tmp/nre-visual-review";
fs.mkdirSync(outputDir, { recursive: true });

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
    args: ["--no-sandbox"],
  });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(String(error)));
    await page.goto(baseURL + "/");
    await page.evaluate(() => localStorage.setItem("nre.theme.v3", "light"));
    await page.reload();
    await page.waitForSelector(".nre-marketing-report");
    const decline = page.getByRole("button", { name: "Decline", exact: true });
    if (await decline.isVisible()) await decline.click();
    const hero = page.locator(".nre-hero-section");
    assert.equal((await hero.locator("h1").innerText()).replace(/\s+/g, " ").trim(), "Generate client reports in minutes. Automate the next one.");
    assert.equal(await hero.locator(".nre-studio-accent").innerText(), "client reports in minutes.");
    assert.equal(await hero.locator(".nre-studio-accent").evaluate(element => getComputedStyle(element).color), "rgb(11, 40, 90)");
    assert.equal(await hero.locator(".nre-hero-subtitle").innerText(), "Performance at a glance across Meta Ads, GA4 and Search Console. Create branded reports and schedule drafts for review before sending.");
    assert.deepEqual(await hero.locator(".nre-preview-metric-value").allTextContents(), [
      "$480", "40,000", "80,000", "120", "$4.00", "2.00%", "1,200", "$0.30",
    ]);
    assert(await hero.locator(".nre-preview-metric-value").evaluateAll(elements => elements.every(element => parseFloat(getComputedStyle(element).fontSize) <= 18)));
    assert.equal(await page.locator(".nre-example-toolbar, .nre-design-switch, .nre-pricing-teaser").count(), 0);
    assert.equal(await page.locator(".public-site-header a[href='/pricing']").count(), 1);
    assert.equal(await page.evaluate(() => localStorage.getItem("nre.theme.v3")), "light");

    assert.equal(await hero.locator("h1").evaluate(element => getComputedStyle(element).color), "rgb(11, 40, 90)");
    assert.equal(await page.locator(".nre-bottom-cta .nre-marketing-accent-phrase").evaluate(element => getComputedStyle(element).color), "rgb(23, 105, 210)");
    assert.equal(await page.getByText("No signup required. Opens in PowerPoint or Google Slides.", { exact: true }).count(), 0);
    const font = await hero.locator("h1").evaluate(element => getComputedStyle(element).fontFamily);
    assert.equal(await page.locator(".nre-pilot-copy h2").evaluate(element => getComputedStyle(element).fontFamily), font);
    assert.equal(await page.locator(".nre-pilot-copy h2").evaluate(element => getComputedStyle(element).fontWeight), "600");
    assert.equal(await page.locator(".nre-time-savings-card").count(), 1);
    assert.equal(await page.locator('.nre-announcement').evaluate(e => getComputedStyle(e).backgroundColor), 'rgb(11, 40, 90)');
    assert.equal(await page.locator('.nre-announcement p').evaluate(e => getComputedStyle(e).color), 'rgb(255, 255, 255)');
    assert.equal(await hero.locator('.nre-studio-eyebrow').evaluate(e => getComputedStyle(e).color), 'rgb(11, 40, 90)');
    assert.equal(await hero.locator('.nre-hero-subtitle').evaluate(e => getComputedStyle(e).fontWeight), '500');
    assert.equal(await hero.locator('.nre-hero-subtitle').evaluate(e => getComputedStyle(e).color), 'rgb(22, 25, 30)');
    assert.equal(await hero.locator('.nre-cta-trust').evaluate(e => getComputedStyle(e).fontWeight), '600');
    assert.equal(await page.locator('.public-site-header .nre-brand-wordmark').evaluate(e => getComputedStyle(e).color), 'rgb(11, 40, 90)');
    assert.equal(await page.locator('.public-site-header nav[aria-label="Main"] a').first().evaluate(e => getComputedStyle(e).color), 'rgb(11, 40, 90)');
    assert.equal(await hero.locator('.nre-studio-title-tail').evaluate(e => getComputedStyle(e).color), 'rgb(23, 105, 210)');
    assert.equal(await page.locator('.nre-trust-section').count(), 0, 'live report activity section is removed');
    assert.equal(await page.locator('.nre-steps-grid > li').count(), 3);
    assert((await page.locator('.nre-steps-section').boundingBox()).height < 340, 'desktop three-move section should be compact');
    assert.equal(await page.locator('.nre-studio-sample-section a[href="/sample-report.pptx"]').count(), 1);
    assert.equal(await page.locator('.nre-time-savings-card').evaluate(e => getComputedStyle(e).borderTopWidth), '0px');
    assert.equal(await page.locator('.nre-studio-time-section').count(), 0, 'time-saving note shares the sample section');
    assert.equal(await page.locator('.nre-studio-sample-section .nre-sample-savings').count(), 1);
    assert.equal(await page.locator('.nre-studio-sample-section').evaluate(e => getComputedStyle(e).borderTopWidth), '0px');
    assert.equal(await page.locator('.nre-studio-sample-section + .nre-workflow-section').evaluate(e => getComputedStyle(e).borderTopWidth), '0px');
    assert((await page.locator('.nre-preview-section').boundingBox()).height < 700, 'report preview should be compact on desktop');
    assert.equal(await hero.locator('.nre-studio-title-lead').evaluate(e => getComputedStyle(e).color), 'rgb(11, 40, 90)');
    const heroBox = await hero.boundingBox();
    const headlineBox = await hero.locator("h1").boundingBox();
    assert(headlineBox.y - heroBox.y < 170, "hero copy should use the upper space");
    assert(!(await hero.evaluate(element => getComputedStyle(element).backgroundImage)).includes("reporting-ribbon"), "hero backdrop should be subtle");
    for (const button of [hero.locator(".nre-hero-cta-secondary"), page.locator('.nre-bottom-cta a[href="/contact"]')]) {
      const style = await button.evaluate(element => { const value = getComputedStyle(element); return { border: value.borderTopWidth, color: value.borderTopColor, radius: parseFloat(value.borderTopLeftRadius) }; });
      assert.equal(style.border, "2px");
      assert.equal(style.color, "rgb(23, 105, 210)");
      assert(style.radius >= 24);
    }
    assert.equal(await page.locator('.nre-feature-visual[aria-hidden="true"]').count(), 6);
    assert((await page.locator(".nre-studio-pilot-section").boundingBox()).height < 300, "pilot should remain compact on desktop");

    const carousel = page.locator(".nre-report-carousel");
    assert(await carousel.locator(".nre-preview-metric-value").evaluateAll(elements => elements.every(element => parseFloat(getComputedStyle(element).fontSize) <= 16)));
    const widths = [390, 768, 1024, 1440];
    for (const mode of ["light", "dark"]) {
      await page.evaluate(value => localStorage.setItem("nre.theme.v3", value), mode);
      await page.reload();
      await page.waitForSelector(".nre-marketing-report");
      assert.equal(await page.evaluate(() => document.documentElement.dataset.siteTheme), mode);
      assert.equal(await hero.locator(".nre-marketing-report").getAttribute("data-preview-theme"), "dark");
      for (const width of widths) {
        await page.setViewportSize({ width, height: 1000 });
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2), "overflow " + mode + " " + width);
        if (width === 390) {
          assert((await page.locator('.nre-steps-section').boundingBox()).height < 560, 'mobile three-move section should be compact');
          await page.getByRole("button", { name: "Open menu", exact: true }).click();
          assert(await page.getByRole("navigation", { name: "Mobile", exact: true }).isVisible());
          await page.getByRole("button", { name: "Close menu", exact: true }).click();
        }
        await carousel.scrollIntoViewIfNeeded();
        for (let i = 0; i < 4; i++) {
          assert.equal(await carousel.locator(".nre-marketing-report").getAttribute("data-preview-theme"), "dark");
          await carousel.getByRole("button", { name: "Next slide", exact: true }).click();
        }
        await carousel.getByRole("button", { name: "Previous slide", exact: true }).click();
        await carousel.getByRole("button", { name: /Show slide 1:/ }).click();
        if ([390, 1440].includes(width)) {
          await page.evaluate(() => scrollTo(0, 0));
          await page.waitForTimeout(100);
          const box = await hero.boundingBox();
          await page.setViewportSize({ width, height: Math.max(1000, Math.ceil(box.y + box.height)) });
          await page.screenshot({ path: `${outputDir}/hero-${mode}-${width}.png`, clip: { x: 0, y: 0, width, height: Math.ceil(box.y + box.height) } });
          await page.locator(".nre-features-section").screenshot({ path: `${outputDir}/features-${mode}-${width}.png` });
          await carousel.screenshot({ path: `${outputDir}/sample-${mode}-${width}.png` });
        }
      }
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    const routes = ["/", "/pricing", "/help/download", "/about", "/how-it-works", "/contact", "/book-demo", "/case-studies", "/login", "/signup", "/forgot-password", "/privacy", "/terms", "/data-deletion", "/feedback", "/refer", "/help/objectives", "/help/metrics", "/admin/login", "/no-such-page"];
    let checks = 0;
    for (const mode of ["light", "dark"]) {
      await page.evaluate(value => localStorage.setItem("nre.theme.v3", value), mode);
      for (const route of routes) {
        await page.goto(baseURL + route, { waitUntil: "domcontentloaded" });
        await page.waitForTimeout(80);
        assert.equal(await page.evaluate(() => document.documentElement.dataset.siteTheme), mode, route);
        assert.equal(await page.getByText("Something went wrong", { exact: true }).count(), 0);
        if (route === "/pricing") {
          assert.equal(await page.locator('header nav[aria-label="Main"] a[href="/pricing"]').getAttribute("aria-current"), "page");
        }
        checks++;
      }
    }
    assert.deepEqual(errors, []);
    const result = { checks, errors, previews: "dark only; eight original hero metrics; all four sample slides", responsive: "both themes at 390/768/1024/1440", pricing: "homepage teaser removed; dedicated Pricing page retained" };
    fs.writeFileSync(outputDir + "/built-audit.json", JSON.stringify(result, null, 2));
    console.log(JSON.stringify(result));
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
