const { test, expect } = require('@playwright/test');
const { gotoApp, openTab } = require('./helpers/app');

async function colors(page) {
  return page.evaluate(() => {
    const cs = getComputedStyle(document.body);
    const tab = getComputedStyle(document.querySelector('.tabbar'));
    const active = getComputedStyle(document.querySelector('.tab-btn.active'));
    return {
      theme: document.documentElement.dataset.theme,
      pref: document.documentElement.dataset.themePref,
      bodyBg: cs.backgroundColor, bodyColor: cs.color,
      tabBg: tab.backgroundColor, tabBottom: document.querySelector('.tabbar').getBoundingClientRect().bottom,
      innerH: window.innerHeight, activeBg: active.backgroundColor, activeColor: active.color,
      meta: document.querySelector('meta[name="theme-color"]').content,
    };
  });
}
function luminance(rgb) {
  const [r, g, b] = rgb.match(/\d+/g).slice(0, 3).map(Number).map(v => {
    v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

test.describe('v34 Marketplace menus and themes', () => {
  test('top is slim contextual title with actions and pill sub tabs, bottom selected pill flush', { tag: '@smoke' }, async ({ page }) => {
    await gotoApp(page, { initialStorage: { flipscout_theme_v1: 'light' } });
    await expect(page.locator('[data-app-version]')).toHaveText('v42');
    const top = page.locator('#view-scan .app-top');
    await expect(top).toBeVisible();
    await expect(top.locator('h2')).toHaveText('Thrift');
    await expect(top.locator('[data-top-action]')).toHaveCount(0);
    const topBox = await top.boundingBox();
    expect(topBox.height).toBeLessThanOrEqual(56);
    // Text sub tabs, selected pill like Marketplace Local.
    const modes = page.locator('.scan-mode-actions .mode-btn');
    await expect(modes).toHaveCount(4);
    const active = await page.locator('#modeThriftBtn').evaluate(el => {
      const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
      return { bg: cs.backgroundColor, radius: parseFloat(cs.borderRadius), h: r.height };
    });
    expect(active.bg).not.toMatch(/rgba\(0, 0, 0, 0\)/);
    expect(active.radius).toBeGreaterThanOrEqual(16);
    expect(active.h).toBeGreaterThanOrEqual(36);
    await page.locator('#modeShelfBtn').click();
    await expect(page.locator('#scanModeHeading')).toHaveText('Shelf');
    await page.locator('#modeThriftBtn').click();
    // Bottom: icons plus labels, selected pill, flush opaque.
    const c = await colors(page);
    expect(Math.round(c.tabBottom)).toBe(c.innerH);
    expect(c.tabBg).not.toMatch(/rgba\(.*0\.\d+\)/);
    expect(c.activeBg).not.toMatch(/rgba\(0, 0, 0, 0\)/);
    for (const label of ['Thrift', 'Queue', 'Listings', 'Profit', 'More']) {
      await expect(page.locator('.tabbar')).toContainText(label);
    }
    await openTab(page, 'active');
    await expect(page.locator('#activeSearchInput')).toBeVisible();
  });

  test('light mode white clean with readable contrast on every tab', async ({ page }) => {
    await gotoApp(page, { initialStorage: { flipscout_theme_v1: 'light' } });
    for (const tab of ['scan', 'queue', 'active', 'sold']) {
      await openTab(page, tab);
      const c = await colors(page);
      expect(c.theme).toBe('light');
      expect(luminance(c.bodyBg)).toBeGreaterThan(0.85);
      expect(contrast(c.bodyColor, c.bodyBg)).toBeGreaterThanOrEqual(7);
      expect(contrast(c.activeColor, c.activeBg)).toBeGreaterThanOrEqual(4.5);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(1);
      await expect(page.locator('.view.active .app-top h2')).toBeVisible();
    }
    await page.locator('#moreTabBtn').click();
    await expect(page.locator('#modalBody')).toContainText('Appearance');
    const modalBg = await page.locator('.modal-sheet').evaluate(el => getComputedStyle(el).backgroundColor);
    expect(luminance(modalBg)).toBeGreaterThan(0.85);
  });

  test('dark mode black with readable contrast, toggle persists', async ({ page }) => {
    await gotoApp(page, { initialStorage: { flipscout_theme_v1: 'light' } });
    await page.locator('#moreTabBtn').click();
    await page.locator('[data-theme-choice="dark"]').click();
    let c = await colors(page);
    expect(c.theme).toBe('dark');
    expect(luminance(c.bodyBg)).toBeLessThan(0.02);
    expect(contrast(c.bodyColor, c.bodyBg)).toBeGreaterThanOrEqual(7);
    expect(contrast(c.activeColor, c.activeBg)).toBeGreaterThanOrEqual(4.5);
    await expect(page.locator('[data-theme-choice="dark"]')).toHaveAttribute('aria-pressed', 'true');
    await page.reload();
    await page.waitForSelector('#view-scan');
    c = await colors(page);
    expect(c.theme).toBe('dark');
    expect(c.pref).toBe('dark');
    // Back to light from More, persists too.
    await page.locator('#moreTabBtn').click();
    await page.locator('[data-theme-choice="light"]').click();
    await page.reload();
    await page.waitForSelector('#view-scan');
    c = await colors(page);
    expect(c.theme).toBe('light');
  });

  test('system option follows device color scheme', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await gotoApp(page, { initialStorage: { flipscout_theme_v1: 'system' } });
    let c = await colors(page);
    expect(c.pref).toBe('system');
    expect(c.theme).toBe('light');
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
    c = await colors(page);
    expect(c.theme).toBe('dark');
  });

  test('core flows stay fast in light mode: photo decision and two tap posting', async ({ page }) => {
    const { uploadPng, persistedState } = require('./helpers/app');
    await gotoApp(page, { initialStorage: { flipscout_theme_v1: 'light' }, stateOverrides: { geminiApiKey: '' } });
    await expect(page.locator('#heroScanLabel')).toBeVisible();
    await uploadPng(page, '#heroUploadInput');
    await page.locator('#manualDrawer > summary').click();
    await page.locator('#scanName').fill('Light Mode Jacket');
    await page.locator('#scanCompPrice').fill('120');
    await expect(page.locator('#maxPayPanel')).toContainText('Local max pay');
    await expect(page.locator('#grabBtn')).toBeVisible();
    await openTab(page, 'queue');
    await page.locator('[data-prep-queue-id="queue-racket"]').click();
    await expect(page.locator('#postEverywhereBtn')).toBeVisible();
    const prepBg = await page.locator('.modal-sheet').evaluate(el => getComputedStyle(el).backgroundColor);
    expect(luminance(prepBg)).toBeGreaterThan(0.85);
    await page.locator('#postEverywhereBtn').click();
    const saved = await persistedState(page);
    expect(saved.pro.agentJobs.some(j => j.type === 'post_everywhere')).toBe(true);
  });

  test('public sync snapshot is removed', async ({ page }) => {
    expect((await page.request.get('/data/sync/facebook.json')).status()).toBe(404);
  });
});
