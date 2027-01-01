const { test, expect } = require('@playwright/test');
const { gotoApp, openListingDetail, openListingsTools, openTab, persistedState } = require('./helpers/app');

test.describe('inventory grid, drawer, sorting, and profit', () => {
  test('minimal grid tile opens financial drawer, edits persist, Escape restores focus', { tag: '@smoke' }, async ({ page }) => {
    await gotoApp(page);
    await openTab(page, 'active');
    await openListingsTools(page);
    await page.locator('#view-active [data-layout="grid"]').click();
    const grid = page.locator('#activeList.layout-grid');
    await expect(grid).toBeVisible();
    await expect(grid.locator('[data-grid-kind="active"]')).toHaveCount(2);

    const uncostedTile = grid.locator('[data-grid-id="active-uncosted"]');
    await expect(uncostedTile).toContainText('Uncosted Active Shoes');
    await expect(uncostedTile).toContainText('$80');
    await expect(uncostedTile).toContainText('Uncosted');
    await expect(uncostedTile).not.toContainText('Recommended for');
    await expect(uncostedTile).not.toContainText('FS-FOO-1004');
    await expect(uncostedTile.locator('button')).toHaveCount(0);

    await uncostedTile.click();
    await expect(page.locator('#financialBackdrop')).toHaveClass(/open/);
    await expect(page.locator('#financialTitle')).toHaveText('Uncosted Active Shoes');
    await expect(page.locator('#financialProfit')).toHaveText('Uncosted');
    await expect(page.locator('#financialMargin')).toHaveText('—');

    await page.locator('#financialPlatform').selectOption('Poshmark');
    await page.locator('#financialCost').fill('20');
    await page.locator('#financialTarget').fill('100');
    await expect(page.locator('#financialFees')).toHaveText('$20.00');
    await expect(page.locator('#financialProfit')).toHaveText('$60.00');
    await expect(page.locator('#financialMargin')).toHaveText('60.0%');
    await expect(page.locator('#financialRoute')).toContainText('Routed to Poshmark');

    await page.keyboard.press('Escape');
    await expect(page.locator('#financialBackdrop')).not.toHaveClass(/open/);
    await expect(page.locator('[data-grid-id="active-uncosted"]')).toBeFocused();
    await expect(page.locator('[data-grid-id="active-uncosted"] .grid-tile-uncosted')).toHaveCount(0);

    const saved = await persistedState(page);
    expect(saved.active.find((item) => item.id === 'active-uncosted')).toMatchObject({
      boughtFor: 20,
      buyPrice: 20,
      costKnown: true,
      askPrice: 100,
      targetPrice: 100,
      routingOverride: 'Poshmark',
    });
    expect(await page.evaluate(() => localStorage.getItem('flipscout_inventory_layout_v1'))).toBe('grid');
  });

  test('active and sold uncosted filters use the right labels and isolate items', async ({ page }) => {
    await gotoApp(page);
    await openTab(page, 'active');

    await openListingsTools(page);
    const activeFilter = page.locator('#activeSortTools [data-uncosted-kind="active"]');
    await expect(activeFilter).toHaveText('Missing cost');
    await activeFilter.click();
    await expect(page.locator('#activeList')).toContainText('Uncosted Active Shoes');
    await expect(page.locator('#activeList')).not.toContainText('Costed Active Jacket');

    await openTab(page, 'sold');
    await page.locator('#profitMoreStats > summary').click();
    const soldFilter = page.locator('#soldSortTools [data-uncosted-kind="sold"]');
    await expect(soldFilter).toHaveText('Missing cost');
    await soldFilter.click();
    await expect(page.locator('#soldLedgerWrap')).toContainText('Uncosted Sold Bag');
    await expect(page.locator('#soldLedgerWrap')).not.toContainText('Costed Sold Camera');
  });

  test('highest profit sort keeps uncosted sales last', async ({ page }) => {
    await gotoApp(page);
    await openTab(page, 'sold');
    await page.locator('#profitMoreStats > summary').click();
    await page.locator('#soldSortTools [data-sort-kind="sold"]').selectOption('profit-high');

    const names = await page.locator('#soldLedgerWrap .sale-card h4').allTextContents();
    expect(names).toEqual(['Costed Sold Camera', 'Uncosted Sold Bag']);
  });

  test('uncosted sale counts in gross but not net profit or margin', { tag: '@smoke' }, async ({ page }) => {
    await gotoApp(page);
    await openTab(page, 'sold');

    const kpis = page.locator('#kpiGrid .kpi-card, #kpiGridMore .kpi-card');
    await expect(kpis.nth(0)).toContainText('Spent');
    await expect(kpis.nth(0)).toContainText('$45.00');
    await expect(kpis.nth(1)).toContainText('Profited');
    await expect(kpis.nth(1)).toContainText('$40.00');
    await expect(kpis.nth(1)).toContainText('1 sale missing cost');
    await expect(kpis.nth(2)).toContainText('Total sold');
    await expect(kpis.nth(2)).toContainText('$150.00');
    await expect(kpis.nth(3)).toContainText('Net Margin');
    await expect(kpis.nth(3)).toContainText('40.0%');
    await expect(page.locator('#kpiGrid')).toContainText('$40');

    const uncostedCard = page.locator('.sale-card').filter({ hasText: 'Uncosted Sold Bag' });
    await expect(uncostedCard).toContainText('Cost missing');
    await expect(uncostedCard).not.toContainText('100%');
    await expect(uncostedCard).not.toContainText('$45.00');
  });

  test('row layout remains detailed after switching back from grid', async ({ page }) => {
    await gotoApp(page);
    await openTab(page, 'active');
    await openListingsTools(page);
    await page.locator('#view-active [data-layout="grid"]').click();
    await expect(page.locator('#activeList.layout-grid')).toBeVisible();

    await page.locator('#view-active [data-layout="row"]').click();
    await expect(page.locator('#activeList.layout-row')).toBeVisible();
    await expect(page.locator('#activeList')).toContainText('Costed Active Jacket');
    await openListingDetail(page, 'active-costed');
    await expect(page.locator('#modalBody')).toContainText('Financials');
    expect(await page.evaluate(() => localStorage.getItem('flipscout_inventory_layout_v1'))).toBe('row');
  });
});
