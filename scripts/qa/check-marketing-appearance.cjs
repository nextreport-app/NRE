/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS supports externally supplied Playwright via NODE_PATH. */
// Run against a local/preview build with disposable browser storage; never signs in or writes application data.
const { chromium } = require('playwright'), fs = require('fs'), assert = require('node:assert/strict');
const baseURL = process.env.NRE_QA_URL || 'http://localhost:3215';
const outputDir = process.env.NRE_QA_OUTPUT || '/tmp/nre-visual-review';
fs.mkdirSync(outputDir, { recursive: true });
(async () => {
    const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', args: ['--no-sandbox'] });
    const c = await b.newContext({ viewport: { width: 1440, height: 1000 } });
    const p = await c.newPage();
    const errors = [];
    p.on('pageerror', e => errors.push(String(e)));
    await p.goto(baseURL + '/');
    await p.evaluate(() => { localStorage.setItem('nre.theme.v3', 'light'); });
    await p.reload();
    await p.waitForSelector('.nre-marketing-report');
    const decline = p.getByRole('button', { name: 'Decline', exact: true });
    if (await decline.isVisible())
        await decline.click();
    const hero = p.locator('.nre-hero-section');
    const group = hero.getByRole('group', { name: 'Report preview design' });
    const values = await hero.locator('.nre-preview-metric-value').allTextContents();
    assert.equal(values.length, 4);
    await group.getByRole('button', { name: 'Dark', exact: true }).click();
    assert.equal(await hero.locator('.nre-marketing-report').getAttribute('data-preview-theme'), 'dark');
    assert.equal(await p.evaluate(() => document.documentElement.dataset.siteTheme), 'light');
    assert.equal(await p.evaluate(() => localStorage.getItem('nre.theme.v3')), 'light');
    assert.deepEqual(await hero.locator('.nre-preview-metric-value').allTextContents(), values);
    await group.getByRole('button', { name: 'Light', exact: true }).click();
    const carousel = p.locator('.nre-report-carousel');
    await carousel.scrollIntoViewIfNeeded();
    for (const mode of ['light', 'dark']) {
        await carousel.getByRole('group', { name: 'Sample report design' }).getByRole('button', { name: mode === 'light' ? 'Light' : 'Dark', exact: true }).click();
        for (let i = 0; i < 4; i++) {
            assert.equal(await carousel.locator('.nre-marketing-report').getAttribute('data-preview-theme'), mode);
            await carousel.getByRole('button', { name: 'Next slide', exact: true }).click();
        }
    }
    await carousel.getByRole('button', { name: 'Previous slide', exact: true }).click();
    await carousel.getByRole('button', { name: /Show slide 1:/ }).click();
    const out = outputDir;
    for (const width of [390, 768, 1024, 1440]) {
        await p.setViewportSize({ width, height: 1000 });
        await hero.scrollIntoViewIfNeeded();
        if (width === 390) {
            await p.getByRole('button', { name: 'Open menu', exact: true }).click();
            assert(await p.getByRole('navigation', { name: 'Mobile', exact: true }).isVisible());
            await p.getByRole('button', { name: 'Close menu', exact: true }).click();
        }
        assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2), 'overflow ' + width);
        if ([390, 1440].includes(width))
            await hero.screenshot({ path: `${out}/built-hero-light-${width}.png` });
    }
    await p.setViewportSize({ width: 1440, height: 1000 });
    await p.getByRole('button', { name: 'Dark theme', exact: true }).click();
    await p.waitForFunction(() => document.documentElement.dataset.siteTheme === 'dark');
    await p.reload();
    await p.waitForFunction(() => document.querySelector('.nre-hero-section .nre-marketing-report')?.dataset.previewTheme === 'dark');
    assert.equal(await p.evaluate(() => localStorage.getItem('nre.theme.v3')), 'dark');
    const routes = ['/', '/pricing', '/help/download', '/about', '/how-it-works', '/contact', '/book-demo', '/case-studies', '/login', '/signup', '/forgot-password', '/privacy', '/terms', '/data-deletion', '/feedback', '/refer', '/help/objectives', '/help/metrics', '/admin/login', '/no-such-page'];
    let checks = 0;
    for (const mode of ['light', 'dark']) {
        await p.evaluate(m => localStorage.setItem('nre.theme.v3', m), mode);
        for (const route of routes) {
            await p.goto(baseURL + route, { waitUntil: 'domcontentloaded' });
            await p.waitForTimeout(80);
            assert.equal(await p.evaluate(() => document.documentElement.dataset.siteTheme), mode, route);
            assert.equal(await p.getByText('Something went wrong', { exact: true }).count(), 0);
            if (route === '/pricing') {
                assert.equal(await p.locator('header nav[aria-label="Main"] a[href="/pricing"]').getAttribute('aria-current'), 'page');
            }
            if (['/', '/pricing', '/about', '/help/download'].includes(route))
                await p.screenshot({ path: `${out}/built-${route === '/' ? 'home' : route.replaceAll('/', '-')}-${mode}.png`, fullPage: true });
            checks++;
        }
    }
    assert.deepEqual(errors, []);
    fs.writeFileSync(out + '/built-audit.json', JSON.stringify({ checks, errors, previewDesigns: 'isolated from site preference; values preserved', carousel: 'four slides, both designs, arrows and direct selection' }, null, 2));
    console.log(JSON.stringify({ checks, errors }));
    await b.close();
})().catch(e => { console.error(e); process.exit(1); });
