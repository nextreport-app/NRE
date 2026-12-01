/* eslint-disable @typescript-eslint/no-require-imports -- QA uses externally supplied Playwright. */
// Read-only local review; never submits enquiries or starts checkout.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const base = process.env.NRE_QA_URL || 'http://localhost:3243';
const out = process.env.NRE_QA_OUTPUT || '/tmp/nre-detail-review';
const routes = ['/how-it-works', '/help/download', '/book-demo', '/pricing', '/contact'];
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto(base);
    const decline = page.getByRole('button', { name: 'Decline', exact: true });
    if (await decline.isVisible()) await decline.click();
    let checks = 0;
    for (const theme of ['light', 'dark']) {
      await page.evaluate(t => localStorage.setItem('nre.theme.v3', t), theme);
      for (const route of routes) {
        await page.goto(base + route);
        const main = page.locator('main.nre-marketing-detail');
        await main.waitFor();
        await page.waitForTimeout(250);
        if (await decline.isVisible()) await decline.click();
        assert.equal(await page.locator('h1').count(), 1);
        if (theme === 'light') {
          assert.deepEqual(await main.locator('h1, h2, h3, h4, h5, h6, summary').evaluateAll(es => es.filter(e => !e.closest('.nre-keep-dark-surface, .nre-marketing-report, .nre-client-report') && getComputedStyle(e).color !== 'rgb(11, 40, 90)').map(e => e.textContent.trim())), [], route + ' heading palette');
        }
        const color = await main.locator('.text-ink-secondary').first().evaluate(e => getComputedStyle(e).color);
        assert.equal(color, theme === 'light' ? 'rgb(22, 25, 30)' : 'rgb(224, 232, 245)', route + ' body color');
        assert.equal(await main.evaluate(e => getComputedStyle(e).fontWeight), '500');
        assert(await main.locator('.nre-detail-icon').count() >= 1);
        if (route === '/how-it-works') {
          assert.equal(await main.getByRole('heading', { name: 'Wizard flow preview', exact: true }).count(), 0);
          assert.equal(await main.getByRole('heading', { name: 'Full walkthrough (video)', exact: true }).count(), 1);
        }
        if (route === '/book-demo') {
          assert.equal(await main.getByRole('heading', { name: 'From a Meta CSV to a client deck', exact: true }).count(), 0);
          assert.equal(await main.getByRole('heading', { name: 'Watch the product end-to-end (5 min)', exact: true }).count(), 1);
        }
        if (route === '/contact') {
          assert(await main.evaluate(e => e.lastElementChild.matches('.nre-contact-feedback-callout')), 'feedback is the last page section');
          assert(await main.locator('form').evaluate(e => Boolean(e.compareDocumentPosition(document.querySelector('.nre-contact-feedback-callout')) & Node.DOCUMENT_POSITION_FOLLOWING)));
        }
        if (['/contact', '/book-demo'].includes(route)) {
          const input = main.locator('input[type="text"]').first();
          await input.fill('Visual review');
          await input.focus();
          assert.equal(await input.evaluate(e => getComputedStyle(e).outlineWidth), '2px');
          assert.equal(await main.locator('label').first().evaluate(e => getComputedStyle(e).fontWeight), '600');
          assert.equal(await main.locator('form').evaluate(e => getComputedStyle(e).borderTopWidth), '1px');
        }
        if (route === '/pricing') {
          const annual = main.getByRole('button', { name: /Annual/ });
          await annual.click();
          assert.equal(await annual.getAttribute('aria-pressed'), 'true');
          await main.getByRole('button', { name: 'Monthly', exact: true }).click();
          await main.locator('summary').first().click();
          assert.equal(await main.locator('details').first().getAttribute('open'), '');
          assert.equal(await main.locator('.nre-plan-cta').count(), 3);
          assert.equal(await main.locator('.nre-comparison-table thead th').count(), 4);
          assert.equal(await main.locator('.nre-comparison-table tbody tr').count(), 9);
          assert.equal(await main.locator('.nre-comparison-included').count(), 15);
          assert.equal(await main.locator('.nre-comparison-beta').count(), 3);
          assert.equal(await main.locator('.nre-plan-cta').first().evaluate(e => getComputedStyle(e).borderTopColor), theme === 'light' ? 'rgb(23, 105, 210)' : 'rgb(140, 194, 255)');
        }
        for (const width of [320, 390, 768, 1024, 1440]) {
          await page.setViewportSize({ width, height: 1000 });
          assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2), route + ' overflow ' + width);
          if (route === '/pricing' && width === 320) {
            const scroll = main.locator('.nre-comparison-scroll');
            const feature = main.locator('.nre-comparison-table tbody th').first();
            const before = await feature.boundingBox();
            await scroll.evaluate(e => { e.scrollLeft = e.scrollWidth; });
            const after = await feature.boundingBox();
            assert(Math.abs(before.x - after.x) < 2, 'feature labels stay anchored while comparing plans');
            await scroll.evaluate(e => { e.scrollLeft = 0; });
          }
          if ([390, 1440].includes(width)) {
            await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
            await page.waitForTimeout(100);
            await page.evaluate(() => scrollTo(0, 0));
            await page.waitForTimeout(200);
            await page.screenshot({ path: `${out}/${route.slice(1).replaceAll('/', '-')}-${theme}-${width}.png`, fullPage: true });
          }
          checks++;
        }
      }
    }
    assert.deepEqual(errors, []);
    fs.writeFileSync(`${out}/results.json`, JSON.stringify({ checks, errors }, null, 2));
    console.log(JSON.stringify({ checks, errors }));
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
