const { test, expect } = require('@playwright/test');
const { gotoApp, makeState, openListingsTools, enterSelectMode, openTab, persistedState } = require('./helpers/app');

test.describe('v31 competitor parity depth', () => {
  test('More hub exposes analytics saved views notifications help privacy support onboarding and error log', async ({page}) => {
    await gotoApp(page);
    await page.locator('.more-top-btn:visible').first().click();
    const modal=page.locator('#modalBody');
    await expect(modal).toContainText('Analytics');
    await expect(modal).toContainText('Sell through');
    await expect(modal).toContainText('Channel performance');
    await expect(modal).toContainText('Saved views');
    await expect(modal).toContainText('Notifications');
    await expect(modal).toContainText('Privacy');
    await expect(modal).toContainText('Support');
    await expect(modal).toContainText('Onboarding checklist');
    await expect(modal).toContainText('Shipping labels');
    await expect(modal).toContainText('Photo tools');
    await expect(modal).toContainText('Error log');
    await modal.locator('details:has([data-notification-setting="stale"]) > summary').click();
    await modal.locator('[data-notification-setting="stale"]').check();
    await modal.locator('#saveNotificationSettingsBtn').click();
    const saved=await persistedState(page);
    expect(saved.pro.notificationSettings.stale).toBe(true);
  });

  test('listings search and saved view filter inventory', async ({page}) => {
    await gotoApp(page);
    await openTab(page,'active');
    await page.locator('#activeSearchInput').fill('Patagonia');
    await expect(page.locator('#activeList')).toContainText('Costed Active Jacket');
    await expect(page.locator('#activeList')).not.toContainText('Uncosted Active Shoes');
    await openListingsTools(page);
    await page.locator('#saveActiveViewBtn').click();
    await page.locator('#activeSearchInput').fill('');
    await expect(page.locator('#activeList')).toContainText('Uncosted Active Shoes');
    await page.locator('[data-saved-view]').first().click();
    await expect(page.locator('#activeSearchInput')).toHaveValue('Patagonia');
    await expect(page.locator('#activeList')).not.toContainText('Uncosted Active Shoes');
  });

  test('bulk edit changes selected prices and queues price sync', async ({page}) => {
    await gotoApp(page);
    await openTab(page,'active');
    await enterSelectMode(page);
    await page.locator('[data-bulk-select="active-costed"]').check();
    await page.locator('#bulkPricePercent').fill('-10');
    await page.locator('#bulkEditPriceBtn').click();
    const saved=await persistedState(page);
    expect(saved.active.find(i=>i.id==='active-costed').askPrice).toBe(99);
    expect(saved.active.find(i=>i.id==='active-uncosted').askPrice).toBe(80);
    expect(saved.pro.agentJobs.some(j=>j.type==='price_sync')).toBe(true);
  });

  test('inventory and accounting exports are available from More', async ({page}) => {
    await gotoApp(page);
    await page.locator('.more-top-btn:visible').first().click();
    await page.locator('#modalBody details:has(#exportInventoryCsvBtn) > summary').click();
    await expect(page.locator('#exportInventoryCsvBtn')).toBeVisible();
    await expect(page.locator('#exportAccountingCsvBtn')).toBeVisible();
    const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#exportInventoryCsvBtn').click()]);
    expect(download.suggestedFilename()).toMatch(/inventory.*csv/i);
  });

  test('local error monitoring records errors without secrets', async ({page}) => {
    await gotoApp(page);
    await page.evaluate(()=>window.dispatchEvent(new ErrorEvent('error',{message:'Parity test error TEST_GEMINI_SECRET_DO_NOT_EXPORT'})));
    await page.locator('.more-top-btn:visible').first().click();
    await expect(page.locator('#errorLogPanel')).toContainText('Parity test error');
    await expect(page.locator('#errorLogPanel')).not.toContainText('TEST_GEMINI_SECRET_DO_NOT_EXPORT');
  });
});
