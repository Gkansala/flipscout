const { test, expect } = require('@playwright/test');
const { gotoApp, makeState, openListingsTools, openTab } = require('./helpers/app');

test.describe('security, accessibility, modal, and keyboard behavior', () => {
  test('seeded XSS strings render as text in listings sold and templates', { tag: '@smoke' }, async ({ page }) => {
    const state = makeState();
    const payload = '<img src=x onerror="window.__flipscoutXss=1">';
    state.active[0].name = payload;
    state.active[0].description = '<script>window.__flipscoutXss=2</script>';
    state.sold[0].name = '<svg onload="window.__flipscoutXss=3">';
    state.pro.listingTemplates[0].name = '<b onclick="window.__flipscoutXss=4">Template XSS</b>';
    state.pro.listingTemplates[0].description = payload;
    await gotoApp(page, { state });

    await openTab(page, 'active');
    await expect(page.locator('#activeList')).toContainText(payload);
    await openTab(page, 'sold');
    await expect(page.locator('#soldLedgerWrap')).toContainText('<svg onload=');
    await openTab(page, 'templates');
    await expect(page.locator('#templateList')).toContainText('Template XSS');
    expect(await page.evaluate(() => window.__flipscoutXss)).toBeUndefined();
    await expect(page.locator('#activeList img[src="x"]')).toHaveCount(0);
  });

  test('imported listing XSS title renders as text', async ({ page }) => {
    await gotoApp(page);
    await openTab(page, 'active');
    await openListingsTools(page);
    await page.locator('#importListingsBtn').click();
    await page.locator('#importModalPasteImport').fill(JSON.stringify({
      listings: [{ title: '<img src=x onerror="window.__importXss=1">Imported', channel: 'eBay', price: 50, status: 'live', url: 'https://example.com/item/xss-import' }],
    }));
    await page.locator('#importModalPasteImportBtn').click();
    await expect(page.locator('#activeList')).toContainText('<img src=x onerror=');
    expect(await page.evaluate(() => window.__importXss)).toBeUndefined();
  });

  test('modal traps Tab focus and Escape closes it', async ({ page }) => {
    await gotoApp(page);
    await page.locator('.more-top-btn:visible').first().click();
    await page.locator('[data-more-action="settings"]').click();
    await expect(page.locator('#modalBackdrop')).toHaveClass(/open/);
    await expect(page.locator('#modalCloseBtn')).toBeFocused();
    for (let i = 0; i < 30; i += 1) {
      await page.keyboard.press('Tab');
      const inside = await page.evaluate(() => document.getElementById('modalBackdrop').contains(document.activeElement));
      expect(inside).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(page.locator('#modalBackdrop')).not.toHaveClass(/open/);
  });

  test('skip link and primary controls have accessible names', async ({ page }) => {
    await gotoApp(page);
    await expect(page.locator('a[href="#main"], .skip-link')).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Scan barcode' })).toBeVisible();
    await expect(page.locator('.tab-btn[data-tab="scan"]')).toContainText('Thrift');
    await expect(page.locator('.tab-btn[data-tab="queue"]')).toContainText('Queue');
    await expect(page.locator('.tab-btn[data-tab="active"]')).toContainText('Listings');
    await expect(page.locator('.tab-btn[data-tab="sold"]')).toContainText('Profit');
    await expect(page.locator('.more-top-btn:visible').first()).toHaveAttribute('aria-label', 'More');
    await expect(page.locator('.tabbar')).not.toContainText('Templates');
    await expect(page.locator('#modeThriftBtn')).toHaveAttribute('role', 'tab');
    await expect(page.locator('#authGate')).toHaveAttribute('aria-modal', 'true');
  });

  test('keyboard can reach tabs modes and scan actions', async ({ page }) => {
    await gotoApp(page, { stateOverrides: { geminiApiKey: '' } });
    await page.locator('#modeShelfBtn').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#scanModeHeading')).toHaveText('Shelf');
    await page.locator('.tab-btn[data-tab="queue"]').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#view-queue')).toHaveClass(/active/);
    await page.locator('.tab-btn[data-tab="scan"]').focus();
    await page.keyboard.press('Enter');
    await page.locator('#modeThriftBtn').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#scanModeHeading')).toHaveText('Thrift');
  });

  test('mobile primary tap targets are at least 40 pixels tall', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile-chromium', 'Mobile tap target assertion');
    await gotoApp(page);
    const heights = await page.evaluate(() => Array.from(document.querySelectorAll('.tab-btn, .mode-btn, #barcodeQuickBtn'))
      .filter((el) => el.offsetParent !== null)
      .map((el) => el.getBoundingClientRect().height));
    expect(heights.length).toBeGreaterThan(5);
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(40);
  });

  test('desktop shell keeps five tabs and no horizontal overflow', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-chromium', 'Desktop shell assertion');
    await gotoApp(page);
    await expect(page.locator('.tab-btn')).toHaveCount(5);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
