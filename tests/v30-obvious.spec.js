const { test, expect } = require('@playwright/test');
const { gotoApp, item, makeState, mockGemini, openListingDetail, openListingsTools, openQueueDetail, openQueueTools, openTab, uploadPng } = require('./helpers/app');

function many(kind, count) {
  return Array.from({ length: count }, (_, i) => item({
    id: `${kind}-${i}`,
    name: `${kind} item ${i + 1}`,
    sku: `FS-TST-${1000 + i}`,
    askPrice: 100 - (i % 20),
    targetPrice: 100 - (i % 20),
    soldPrice: 100 - (i % 20),
    platform: 'eBay',
    channel: 'eBay',
    listedAt: Date.now() - (i + 2) * 86400000,
    soldAt: Date.now() - 86400000,
  }));
}

test.describe('v30 obvious user-facing friction', () => {
  test('zoom is allowed, photo inputs are keyboard reachable, and first scan path is clear', { tag: '@smoke' }, async ({ page }) => {
    await gotoApp(page, { stateOverrides: { geminiApiKey: '', queue: [], active: [], sold: [] } });

    const viewport = await page.locator('meta[name="viewport"]').getAttribute('content');
    expect(viewport).not.toContain('user-scalable=no');
    expect(viewport).not.toContain('maximum-scale=1');
    await expect(page.locator('#firstScanHint')).toHaveCount(0);
    await expect(page.locator('#heroScanLabel')).toContainText('Take photo');

    for (const selector of ['#heroCameraInput', '#heroUploadInput']) {
      const input = page.locator(selector);
      await expect(input).not.toHaveCSS('display', 'none');
      await input.focus();
      await expect(input).toBeFocused();
    }
    await page.locator('#modeShelfBtn').click();
    await expect(page.locator('#shelfUploadInput')).not.toHaveCSS('display', 'none');
    await page.locator('#shelfUploadInput').focus();
    await expect(page.locator('#shelfUploadInput')).toBeFocused();
    await page.locator('#modeHaulBtn').click();
    await expect(page.locator('#haulUploadInput')).not.toHaveCSS('display', 'none');
    await page.locator('#haulUploadInput').focus();
    await expect(page.locator('#haulUploadInput')).toBeFocused();
  });

  test('repeated inventory actions name their item and rerenders preserve focus', async ({ page }) => {
    await gotoApp(page);
    await openTab(page, 'queue');
    await expect(page.getByRole('button', { name: 'Prep listing for Queue Tennis Racket' })).toBeVisible();
    await openQueueDetail(page, 'queue-racket');
    await expect(page.getByRole('button', { name: 'Financials for Queue Tennis Racket' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'QR tag for Queue Tennis Racket' })).toBeVisible();
    await page.keyboard.press('Escape');

    await openTab(page, 'active');
    await openListingDetail(page, 'active-costed');
    await expect(page.locator('#modalBody [data-replies-id="active-costed"]')).toBeVisible();
    await expect(page.locator('#modalBody [data-sold-id="active-costed"]')).toBeVisible();
    await page.keyboard.press('Escape');
    await openListingsTools(page);
    const filter = page.locator('#activeChannelFilter');
    await filter.focus();
    await filter.selectOption('Poshmark');
    await expect(page.locator('#activeChannelFilter')).toBeFocused();
    await page.locator('#activeChannelFilter').blur();

    await openTab(page, 'scan');
    await page.locator('#modeHaulBtn').click();
    const haulToggle = page.locator('[data-haul-selected="0"]');
    await haulToggle.focus();
    await haulToggle.uncheck();
    await expect(page.locator('[data-haul-selected="0"]')).toBeFocused();
    await expect(page.locator('[data-haul-selected="0"]')).not.toBeChecked();
  });

  test('large row inventories render a first window and Show more keeps focus', { tag: '@smoke' }, async ({ page }) => {
    const state = makeState({ queue: many('queue', 81), active: many('active', 81), sold: many('sold', 81) });
    await gotoApp(page, { state });

    await openTab(page, 'queue');
    await expect(page.locator('#queueList .item-card')).toHaveCount(30);
    await expect(page.locator('[data-show-more="queue"]')).toContainText('30 of 81');
    await page.locator('[data-show-more="queue"]').click();
    await expect(page.locator('#queueList .item-card')).toHaveCount(60);
    await expect(page.locator('[data-show-more="queue"]')).toBeFocused();

    await openTab(page, 'active');
    await expect(page.locator('#activeList .item-card')).toHaveCount(30);
    await expect(page.locator('[data-show-more="active"]')).toContainText('30 of 81');

    await openTab(page, 'sold');
    await expect(page.locator('#soldLedgerWrap .sale-card')).toHaveCount(30);
    await expect(page.locator('[data-show-more="sold"]')).toContainText('30 of 81');
  });

  test('clustered shelf pins spread apart while boxes stay exact', async ({ page }) => {
    await mockGemini(page, {
      json: {
        items: [0, 1, 2, 3].map((i) => ({
          name: `Cluster item ${i + 1}`,
          category: 'Electronics',
          condition: 'Good',
          compPrice: 100 - i * 10,
          resaleLow: 80,
          resaleHigh: 120,
          demand: 'Fast',
          confidence: 0.9,
          verdict: 'win',
          bbox: { x: 0.45, y: 0.45, width: 0.10, height: 0.10, cx: 0.50, cy: 0.50 },
        })),
      },
    });
    await gotoApp(page);
    await page.locator('#modeShelfBtn').click();
    await uploadPng(page, '#shelfUploadInput', 'cluster-shelf.png');
    await expect(page.locator('[data-shelf-pin]')).toHaveCount(4);

    const centers = await page.locator('[data-shelf-pin]').evaluateAll((pins) => pins.map((pin) => {
      const r = pin.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }));
    for (let i = 0; i < centers.length; i++) {
      for (let j = i + 1; j < centers.length; j++) {
        const distance = Math.hypot(centers[i].x - centers[j].x, centers[i].y - centers[j].y);
        expect(distance).toBeGreaterThanOrEqual(40);
      }
    }
    const boxes = await page.locator('.shelf-box').evaluateAll((els) => els.map((el) => [el.style.left, el.style.top, el.style.width, el.style.height]));
    expect(boxes).toEqual(Array(4).fill(['45%', '45%', '10%', '10%']));
  });

  test('Queue can print a batch sheet of SKU labels', async ({ page }) => {
    const state = makeState({ queue: many('queue', 3), active: [], sold: [] });
    await gotoApp(page, { state });
    await openTab(page, 'queue');
    await openQueueTools(page);
    await page.locator('#queuePrintSkuBtn').click();
    await expect(page.locator('.sku-sheet .qr-label')).toHaveCount(3);
    await expect(page.locator('.sku-sheet')).toContainText('FS-TST-1000');
    await expect(page.locator('.sku-sheet')).toContainText('FS-TST-1002');
    await expect(page.locator('#printSkuSheetBtn')).toBeVisible();

    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('.sku-sheet')).toBeVisible();
    await expect(page.locator('#view-queue')).toBeHidden();
    await expect(page.locator('#printSkuSheetBtn')).toBeHidden();
  });

  test('fee estimates use current Depop Grailed eBay and shipped Facebook rates', async ({ page }) => {
    const queueItem = item({
      id: 'fee-check',
      name: 'Fee Check Jacket',
      category: 'Apparel & Outerwear',
      boughtFor: 0,
      buyPrice: 0,
      askPrice: 100,
      targetPrice: 100,
      platforms: ['Depop', 'Grailed', 'eBay', 'FB Marketplace'],
    });
    const state = makeState({ queue: [queueItem], active: [], sold: [] });
    state.pro.marketplaceDefaults = {
      'FB Marketplace': { priceAdjPct: 0, shipping: 'seller', shipCost: 10, handlingDays: 2, offers: true },
    };
    await gotoApp(page, { state });
    await openTab(page, 'queue');
    await page.locator('[data-prep-queue-id="fee-check"]').click();
    await page.locator('[data-prep-step-btn="3"]').click();

    const prep = page.locator('#modalBody');
    await expect(prep).toContainText('Depop ask $100, fees $3.75');
    await expect(prep).toContainText('Grailed ask $100, fees $9.98');
    await expect(prep).toContainText('eBay ask $105, fees $14.68');
    await expect(prep).toContainText('FB Marketplace ask $100, fees $11.00, shipping $10.00');
  });
});
