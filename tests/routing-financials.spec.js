const { test, expect } = require('@playwright/test');
const { gotoApp, item, makeState, openListingDetail, openListingsTools, openQueueTools, openTab, persistedState } = require('./helpers/app');

test.describe('routing and item financials', () => {
  test('route badges recommend fashion electronics home and trendy channels', async ({ page }) => {
    const state = makeState();
    state.active = [
      item({ id: 'route-fashion', name: 'Patagonia Better Sweater Jacket', category: 'Apparel & Outerwear', brand: 'Patagonia', model: 'Better Sweater', size: 'Large', askPrice: 90 }),
      item({ id: 'route-electronics', name: 'Canon PowerShot Camera', category: 'Electronics', brand: 'Canon', model: 'PowerShot G7', askPrice: 320 }),
      item({ id: 'route-home', name: 'KitchenAid Stand Mixer', category: 'Home & Kitchen', brand: 'KitchenAid', model: 'Artisan', askPrice: 160 }),
      item({ id: 'route-trendy', name: 'Y2K Graphic Tee', category: 'Apparel & Outerwear', brand: 'Urban Outfitters', model: '', size: 'Medium', keywords: 'y2k streetwear crop', askPrice: 35, targetPrice: 35 }),
    ];
    await gotoApp(page, { state });
    await openTab(page, 'active');
    await expect(page.locator('#activeList [data-route-badge]')).toHaveCount(0);
    const expected = [['route-fashion','Recommended for Poshmark'],['route-electronics','Recommended for eBay'],['route-home','Recommended for Mercari'],['route-trendy','Recommended for Depop']];
    for (const [id, text] of expected) {
      await openListingDetail(page, id);
      await expect(page.locator('#modalBody [data-route-badge]')).toHaveCount(1);
      await expect(page.locator('#modalBody')).toContainText(text);
      await page.keyboard.press('Escape');
    }
  });

  test('manual routing override persists after reload', async ({ page }) => {
    await gotoApp(page);
    await openTab(page, 'active');
    await openListingsTools(page);
    await page.locator('#view-active [data-layout="grid"]').click();
    await page.locator('[data-grid-id="active-costed"]').click();
    await page.locator('#financialPlatform').selectOption('Depop');
    await expect(page.locator('#financialRoute')).toContainText('Routed to Depop');
    await expect(page.locator('#financialRoute')).toContainText('Manual override saved');
    await page.keyboard.press('Escape');
    await page.reload();
    await openTab(page, 'active');
    await page.locator('[data-grid-id="active-costed"]').click();
    await expect(page.locator('#financialPlatform')).toHaveValue('Depop');
    expect((await persistedState(page)).active.find((entry) => entry.id === 'active-costed').routingOverride).toBe('Depop');
  });

  test('invalid financial input shows error and does not persist', async ({ page }) => {
    await gotoApp(page);
    await openTab(page, 'active');
    await openListingsTools(page);
    await page.locator('#view-active [data-layout="grid"]').click();
    await page.locator('[data-grid-id="active-costed"]').click();
    await page.locator('#financialCost').fill('-5');
    await expect(page.locator('#financialError')).toContainText('Cost must be blank or a valid amount');
    await page.locator('#financialCost').fill('40');
    await page.locator('#financialTarget').fill('0');
    await expect(page.locator('#financialError')).toContainText('Target price must be a valid amount above $0');
    const saved = await persistedState(page);
    expect(saved.active.find((entry) => entry.id === 'active-costed')).toMatchObject({ boughtFor: 40, askPrice: 110 });
  });

  test('blank cost stays uncosted while explicit zero cost stays costed', async ({ page }) => {
    await gotoApp(page);
    await openTab(page, 'active');
    await openListingsTools(page);
    await page.locator('#view-active [data-layout="grid"]').click();
    await page.locator('[data-grid-id="active-costed"]').click();
    await page.locator('#financialCost').fill('');
    await expect(page.locator('#financialProfit')).toHaveText('Uncosted');
    let saved = await persistedState(page);
    expect(saved.active.find((entry) => entry.id === 'active-costed')).toMatchObject({ boughtFor: null, costKnown: false });

    await page.locator('#financialCost').fill('0');
    await expect(page.locator('#financialProfit')).not.toHaveText('Uncosted');
    saved = await persistedState(page);
    expect(saved.active.find((entry) => entry.id === 'active-costed')).toMatchObject({ boughtFor: 0, buyPrice: 0, costKnown: true });
  });

  test('drawer actions match queue active and sold item kinds', async ({ page }) => {
    await gotoApp(page);
    await openTab(page, 'queue');
    await openQueueTools(page);
    await page.locator('#view-queue [data-layout="grid"]').click();
    await page.locator('[data-grid-id="queue-racket"]').click();
    await expect(page.locator('#financialActions')).toContainText('Prep listing');
    await expect(page.locator('#financialActions')).toContainText('QR tag');
    await page.keyboard.press('Escape');

    await openTab(page, 'active');
    await page.locator('[data-grid-id="active-costed"]').click();
    await expect(page.locator('#financialActions')).toContainText('Buyer assistant');
    await expect(page.locator('#financialActions')).toContainText('Mark Sold');
    await page.keyboard.press('Escape');

    await openTab(page, 'sold');
    await page.locator('[data-grid-id="sold-costed"]').click();
    await expect(page.locator('#financialActions')).toContainText('Edit costs');
    await expect(page.locator('#financialActions')).toContainText('Delete');
  });

  test('templates duplicate edit delete and apply target list stays current', async ({ page }) => {
    await gotoApp(page);
    await openTab(page, 'templates');
    const card = page.locator('[data-template-card="tpl-regression"]');
    await card.locator('[data-template-duplicate]').click();
    await expect(page.locator('#templateList')).toContainText('Regression template copy');
    const copy = page.locator('[data-template-card]').filter({ hasText: 'Regression template copy' });
    await copy.locator('[data-template-edit]').click();
    await page.locator('#templateName').fill('Edited regression template');
    await page.locator('#saveTemplateBtn').click();
    await expect(page.locator('#templateList')).toContainText('Edited regression template');
    await page.locator('[data-template-card]').filter({ hasText: 'Edited regression template' }).locator('[data-template-delete]').click();
    await expect(page.locator('#templateList')).not.toContainText('Edited regression template');
    await expect(page.locator('#templateApplyItem')).toContainText('Queue Tennis Racket');
    await expect(page.locator('#templateApplyItem')).toContainText('Costed Active Jacket');
  });
});
