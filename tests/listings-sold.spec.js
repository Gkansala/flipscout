const { test, expect } = require('@playwright/test');
const { gotoApp, item, makeState, openListingDetail, openListingsTools, openSaleDetail, openTab, persistedState } = require('./helpers/app');

test.describe('listings, sold, buyer assistant, and stale actions', () => {
  test('channel filter isolates Poshmark listings and cross post summary counts channels', async ({ page }) => {
    await gotoApp(page);
    await openTab(page, 'active');
    await openListingsTools(page);
    await expect(page.locator('#crossPostSummary')).toContainText('Cross-post');
    await expect(page.locator('#crossPostSummary')).toContainText('items live');
    await page.locator('#activeChannelFilter').selectOption('Poshmark');
    await expect(page.locator('#activeList')).toContainText('Costed Active Jacket');
    await expect(page.locator('#activeList')).toContainText('Uncosted Active Shoes');
    await page.locator('#activeChannelFilter').selectOption('eBay');
    await expect(page.locator('#activeList')).toContainText('Nothing live on eBay yet');
  });

  test('active sort modes order by price and profit with uncosted last for profit', async ({ page }) => {
    await gotoApp(page);
    await openTab(page, 'active');
    await openListingsTools(page);
    const sort = page.locator('#activeSortTools [data-sort-kind="active"]');
    await sort.selectOption('price-low');
    let names = await page.locator('#activeList .item-card h4, #activeList .item-card h3').allTextContents();
    expect(names.join(' ')).toContain('Uncosted Active Shoes');
    expect(names.join(' ').indexOf('Uncosted Active Shoes')).toBeLessThan(names.join(' ').indexOf('Costed Active Jacket'));

    await sort.selectOption('profit-high');
    names = await page.locator('#activeList .item-card h4, #activeList .item-card h3').allTextContents();
    expect(names.join(' ').indexOf('Costed Active Jacket')).toBeLessThan(names.join(' ').indexOf('Uncosted Active Shoes'));
    expect(await page.evaluate(() => localStorage.getItem('flipscout_active_sort_v1'))).toBe('profit-high');
  });

  test('channel status management updates platforms and persists', async ({ page }) => {
    await gotoApp(page);
    await openTab(page, 'active');
    await openListingDetail(page, 'active-costed');
    await page.locator('#modalBody [data-channel-manage="active-costed"]').click();
    await page.locator('#modalBody [data-channel-status="active-costed|eBay"]').selectOption('live');
    await expect(page.locator('#toastMessage')).toContainText('eBay marked live');
    const saved = await persistedState(page);
    const jacket = saved.active.find((entry) => entry.id === 'active-costed');
    expect(jacket.channelStatus.eBay).toBe('live');
    expect(jacket.platforms).toContain('eBay');
  });

  test('buyer assistant warns on scam language and guards floor price', async ({ page }) => {
    await gotoApp(page);
    await openTab(page, 'active');
    await openListingDetail(page, 'active-costed');
    await page.locator('#modalBody [data-replies-id="active-costed"]').click();
    await expect(page.locator('#modalBody')).toContainText('Buyer Reply Guardrails');
    await expect(page.locator('#modalBody')).toContainText('Floor guardrail');
    await page.locator('#buyerOffer').fill('40');
    await page.locator('#buyerMessage').fill('I will send a verification code and gift card');
    await page.locator('#analyzeOfferBtn').click();
    await expect(page.locator('#offerAdvice')).toContainText('Scam · Do not accept');
    await expect(page.locator('#offerAdvice')).toContainText('Scam warning');
    await expect(page.locator('#offerAdvice')).toContainText('cannot accept gift cards');
    await expect(page.locator('#offerAdvice')).not.toContainText('That works');
  });

  test('mark sold validation blocks zero price', async ({ page }) => {
    await gotoApp(page);
    await openTab(page, 'active');
    await openListingDetail(page, 'active-costed');
    await page.locator('#modalBody [data-sold-id="active-costed"]').click();
    await page.locator('#salePrice').fill('0');
    await page.locator('#confirmSaleBtn').click();
    await expect(page.locator('#toastMessage')).toContainText('Enter a sold price above $0');
    expect((await persistedState(page)).active.map((entry) => entry.id)).toContain('active-costed');
  });

  test('mark sold success moves costed listing to Profit with net math', { tag: '@smoke' }, async ({ page }) => {
    await gotoApp(page);
    await openTab(page, 'active');
    await openListingDetail(page, 'active-costed');
    await page.locator('#modalBody [data-sold-id="active-costed"]').click();
    await page.locator('#salePrice').fill('100');
    await page.locator('#salePlat').selectOption('Poshmark');
    await page.locator('#saleFees').fill('20');
    await page.locator('#saleShip').fill('0');
    await page.locator('#saleBoughtFor').fill('40');
    await expect(page.locator('#saleNetVal')).toHaveText('$40.00');
    page.once('dialog', (dialog) => dialog.accept());
    await page.locator('#confirmSaleBtn').click();
    await expect(page.locator('#view-sold')).toHaveClass(/active/);
    await expect(page.locator('#toastMessage')).toContainText('net profit logged');
    const saved = await persistedState(page);
    expect(saved.active.map((entry) => entry.id)).not.toContain('active-costed');
    expect(saved.sold.some((entry) => entry.name === 'Costed Active Jacket' && entry.costKnown)).toBe(true);
  });

  test('mark sold with blank cost stays uncosted gross only', async ({ page }) => {
    await gotoApp(page);
    await openTab(page, 'active');
    await openListingDetail(page, 'active-uncosted');
    await page.locator('#modalBody [data-sold-id="active-uncosted"]').click();
    await expect(page.locator('#saleNetLabel')).toContainText('Uncosted sale');
    await page.locator('#salePrice').fill('80');
    await page.locator('#saleFees').fill('16');
    await page.locator('#saleShip').fill('0');
    await page.locator('#saleBoughtFor').fill('');
    await expect(page.locator('#saleNetVal')).toContainText('$80.00 gross');
    await page.locator('#confirmSaleBtn').click();
    await expect(page.locator('#toastMessage')).toContainText('Uncosted sale logged in gross volume');
    const saved = await persistedState(page);
    const sale = saved.sold.find((entry) => entry.name === 'Uncosted Active Shoes');
    expect(sale.costKnown).toBe(false);
    expect(sale.boughtFor).toBeNull();
  });

  test('edit sale costs can turn uncosted sale into costed profit', async ({ page }) => {
    await gotoApp(page);
    await openTab(page, 'sold');
    await openSaleDetail(page, 'sold-uncosted');
    await page.locator('#modalBody [data-edit-sale-cost="sold-uncosted"]').click();
    await page.locator('#editSaleBoughtFor').fill('10');
    await page.locator('#editSaleFixUp').fill('0');
    await page.locator('#saveSaleCostBtn').click();
    await expect(page.locator('#toastMessage')).toContainText('Profit costs updated');
    await expect(page.locator('#kpiGrid')).toContainText('$75.00');
    const saved = await persistedState(page);
    expect(saved.sold.find((entry) => entry.id === 'sold-uncosted')).toMatchObject({ boughtFor: 10, costKnown: true });
  });

  test('delete sold offers Undo and restores sale', async ({ page }) => {
    await gotoApp(page);
    await openTab(page, 'sold');
    await openSaleDetail(page, 'sold-costed');
    await page.locator('#modalBody [data-del-sold="sold-costed"]').click();
    await expect(page.locator('#soldLedgerWrap')).not.toContainText('Costed Sold Camera');
    await page.locator('#toastActionBtn').click();
    await expect(page.locator('#soldLedgerWrap')).toContainText('Costed Sold Camera');
    expect((await persistedState(page)).sold.map((entry) => entry.id)).toContain('sold-costed');
  });

  test('stale listing suggested drop applies only after confirmation', async ({ page }) => {
    const state = makeState();
    state.active = [item({
      id: 'stale-item', name: 'Stale Regression Listing', askPrice: 100, targetPrice: 100,
      listedAt: Date.now() - 35 * 24 * 60 * 60 * 1000, platforms: ['FB Marketplace'],
    })];
    await gotoApp(page, { state });
    await openTab(page, 'active');
    await openListingsTools(page);
    await expect(page.locator('#stalePanel')).toContainText('Stale listing actions');
    await page.locator('#stalePanel summary').click();
    page.once('dialog', (dialog) => dialog.dismiss());
    await page.locator('#applyStaleDropsBtn').click();
    expect((await persistedState(page)).active[0].askPrice).toBe(100);

    page.once('dialog', (dialog) => dialog.accept());
    await page.locator('#applyStaleDropsBtn').click();
    await expect(page.locator('#toastMessage')).toContainText('Stale drops applied');
    expect((await persistedState(page)).active[0].askPrice).toBe(85);
  });

  test('sold sort modes persist and order oldest first', async ({ page }) => {
    await gotoApp(page);
    await openTab(page, 'sold');
    await page.locator('#profitMoreStats > summary').click();
    await page.locator('#soldSortTools [data-sort-kind="sold"]').selectOption('oldest');
    const names = await page.locator('#soldLedgerWrap .sale-card h4').allTextContents();
    expect(names).toEqual(['Uncosted Sold Bag', 'Costed Sold Camera']);
    expect(await page.evaluate(() => localStorage.getItem('flipscout_sold_sort_v1'))).toBe('oldest');
  });
});
