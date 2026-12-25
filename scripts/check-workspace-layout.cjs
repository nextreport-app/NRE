// Generate the synthetic pages first with NRE_VISUAL_AUDIT_DIR set for
// workspace-visual-audit.test.tsx. Run this with the same directory and Playwright.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const postcss = require("postcss");
const tailwind = require("@tailwindcss/postcss");

const dir = process.env.NRE_VISUAL_AUDIT_DIR;
const read = (file) => readFileSync(file, "utf8");
function luminance(rgb) {
  const channels = rgb.match(/[\d.]+/g).map(Number);
  assert.equal(channels.length, 3, "Expected an opaque RGB color");
  const [r, g, b] = channels.map((value) => {
    const s = value / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

async function run() {
  assert.ok(dir, "Set NRE_VISUAL_AUDIT_DIR to the synthetic HTML directory");
  const from = path.resolve("src/app/globals.css");
  const { css } = await postcss([tailwind()]).process(read(from), { from });
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE_PATH });
  try {
    const page = await browser.newPage();
    await page.route("**/*", route => route.abort());
    for (const name of ["reports-expanded", "public-contact", "public-book-demo"]) {
      const desk = name === "reports-expanded";
      await page.setContent(read(path.join(dir, name + ".html")));
      await page.addStyleTag({ content: css });
      await page.addStyleTag({ path: desk ? "src/app/workspace-report-polish.css" : "src/app/marketing-detail.css" });
      if (desk) {
        // Exercise a longer translated label without changing the app's locale.
        await page.locator('.nre-primary-nav a[href="/clients"]').evaluate(el => { el.textContent = "Meine Kunden"; });
      }
      for (const theme of ["dark", "light"]) {
        await page.evaluate(mode => { document.documentElement.dataset.siteTheme = mode; }, theme);
        for (const width of [320, 390, 1440]) {
          await page.setViewportSize({ width, height: 844 });
          const label = [name, theme, width].join(" ");
          if (desk) {
            const rows = await page.locator(".nre-primary-nav").evaluate(nav =>
              [...nav.children].filter(el => el.offsetHeight).map(el => el.offsetTop));
            assert.ok(rows.length >= 4 && new Set(rows).size === 1, label + " nav wrapped");
            const [surface, ...text] = await page.locator(".nre-maintenance-create").evaluate(panel => [
              getComputedStyle(panel).backgroundColor,
              ...["p", "label"].map(tag => getComputedStyle(panel.querySelector("#maintenance-create > " + tag)).color),
            ]);
            for (const color of text) {
              const a = luminance(surface), b = luminance(color);
              assert.ok((Math.max(a,b)+0.05)/(Math.min(a,b)+0.05) >= 4.5, label + " contrast " + color);
            }
          } else if (width < 768) {
            const sizes = await page.locator("main form input:visible:not([type=checkbox]), main form textarea:visible, main form select:visible")
              .evaluateAll(fields => fields.map(el => parseFloat(getComputedStyle(el).fontSize)));
            assert.ok(sizes.length && sizes.every(size => size >= 16), label + " field size " + sizes);
          }
        }
      }
      console.log("PASS", name);
    }
  } finally {
    await browser.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
