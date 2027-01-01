const { test, expect } = require('@playwright/test');
const fs = require('node:fs/promises');
const { gotoApp, makeState, openListingsTools, openTab, persistedState } = require('./helpers/app');

async function openImport(page) {
  await openTab(page, 'active');
  await openListingsTools(page);
  await page.locator('#importListingsBtn').click();
  await expect(page.locator('#modalTitle')).toHaveText('Import listings');
}

test.describe('import and export', () => {
  test('paste JSON import adds active and sold, dedupes by URL', { tag: '@smoke' }, async ({ page }) => {
    await gotoApp(page);
    await openImport(page);
    const payload = {
      listings: [
        { title: 'Imported Active Item', channel: 'eBay', price: 90, boughtFor: 30, status: 'live', url: 'https://example.com/item/imported-active' },
        { title: 'Imported Sold Item', channel: 'Poshmark', price: 70, boughtFor: null, status: 'sold', url: 'https://example.com/item/imported-sold' },
        { title: 'Duplicate Imported Active Item', channel: 'eBay', price: 95, boughtFor: 30, status: 'live', url: 'https://example.com/item/imported-active' },
      ],
    };
    await page.locator('#importModalPasteImport').fill(JSON.stringify(payload));
    await page.locator('#importModalPasteImportBtn').click();
    await expect(page.locator('#importModalPasteImportResult')).toContainText('Imported 2 listings');
    await expect(page.locator('#importModalPasteImportResult')).toContainText('1 sold to Profit');
    await expect(page.locator('#importModalPasteImportResult')).toContainText('Skipped 1 duplicate');

    const saved = await persistedState(page);
    expect(saved.active.some((entry) => entry.name === 'Imported Active Item' && entry.boughtFor === 30)).toBe(true);
    const sold = saved.sold.find((entry) => entry.name === 'Imported Sold Item');
    expect(sold.costKnown).toBe(false);
    expect(sold.boughtFor).toBeNull();
  });

  test('manual import adds listing with bought for and fix up', async ({ page }) => {
    await gotoApp(page);
    await openImport(page);
    await page.locator('#importTitle').fill('Manual Imported Listing');
    await page.locator('#importPrice').fill('125');
    await page.locator('#importBoughtFor').fill('45');
    await page.locator('#importFixUp').fill('5');
    await page.locator('#importStatus').selectOption('live');
    await page.locator('#importUrl').fill('https://example.com/item/manual-imported');
    await page.locator('#importManualBtn').click();
    await expect(page.locator('#importResult')).toContainText('Imported 1 listing');
    const saved = await persistedState(page);
    expect(saved.active.find((entry) => entry.name === 'Manual Imported Listing')).toMatchObject({
      askPrice: 125, boughtFor: 45, fixUpCost: 5, costKnown: true,
    });
  });

  test('pasted text import reads title price link and bought for', async ({ page }) => {
    await gotoApp(page);
    await openImport(page);
    await page.locator('#importPaste').fill('Pasted Text Listing $88\nhttps://example.com/item/pasted-text\nBought for $22');
    await page.locator('#importPasteBtn').click();
    await expect(page.locator('#importResult')).toContainText('Imported 1 listing');
    const saved = await persistedState(page);
    expect(saved.active.find((entry) => entry.askPrice === 88)).toMatchObject({ boughtFor: 22, listingUrl: 'https://example.com/item/pasted-text' });
  });

  test('CSV file import reads headers and sold status', async ({ page }) => {
    await gotoApp(page);
    await openImport(page);
    await page.locator('#importFileInput').setInputFiles({
      name: 'listings.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('title,price,boughtFor,channel,status,url\nCSV Imported Item,64,20,Mercari,live,https://example.com/item/csv-imported\n'),
    });
    await expect(page.locator('#importResult')).toContainText('Imported 1 listing');
    const saved = await persistedState(page);
    expect(saved.active.find((entry) => entry.name === 'CSV Imported Item')).toMatchObject({ askPrice: 64, boughtFor: 20 });
  });

  test('CSV export leaves uncosted cost profit and ROI blank', async ({ page }) => {
    await gotoApp(page);
    await openTab(page, 'sold');
    const downloadPromise = page.waitForEvent('download');
    await page.locator('#profitMoreStats > summary').click();
    await page.locator('#exportCsvBtn').click();
    const download = await downloadPromise;
    const csv = await fs.readFile(await download.path(), 'utf8');
    expect(csv).toContain('Date,Item,Category,Platform,Bought For,Sold Price');
    expect(csv).toContain('"Costed Sold Camera"');
    expect(csv).toContain('40.00,100.00,10.00,5.00,5.00,0,40.00');
    expect(csv).toContain('"Uncosted Sold Bag"');
    expect(csv).toContain(',,50.00,5.00,0.00,0.00,0,,,');
    expect(csv).toContain('Uncosted');
  });

  test('CSV and TSV exports neutralize spreadsheet formula cells', async ({ page, context }) => {
    const state = makeState();
    state.sold[0].name = '=SUM(A1:A2)';
    state.pro.haulItems[0].name = '=HYPERLINK("https://example.com")';
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://localhost:4173' });
    await gotoApp(page, { state });
    await openTab(page, 'sold');
    const downloadPromise = page.waitForEvent('download');
    await page.locator('#profitMoreStats > summary').click();
    await page.locator('#exportCsvBtn').click();
    const csv = await fs.readFile(await (await downloadPromise).path(), 'utf8');
    expect(csv).toContain('"\'=SUM(A1:A2)"');
    expect(csv).not.toContain(',"=SUM');

    await openTab(page, 'scan');
    await page.locator('#modeHaulBtn').click();
    await page.locator('#copyHaulDataBtn').click();
    const clipboard = await page.evaluate(() => navigator.clipboard.readText());
    expect(clipboard).toContain("'=HYPERLINK");
  });

  test('import rejects normal web link in Step 3 with clear guidance', async ({ page }) => {
    await gotoApp(page);
    await openImport(page);
    await page.locator('#importModalPasteImport').fill('https://example.com/not-an-import-link');
    await page.locator('#importModalPasteImportBtn').click();
    await expect(page.locator('#importModalPasteImportResult')).toContainText('not a FlipScout import link');
  });
});
