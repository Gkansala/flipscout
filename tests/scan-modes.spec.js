const { test, expect } = require('@playwright/test');
const { gotoApp, makeState, mockGemini, openTab, persistedState, uploadPng } = require('./helpers/app');

async function manualScan(page, { name = 'Manual Regression Item', category = 'Sporting Goods', comp = '120', tag = '25' } = {}) {
  await uploadPng(page, '#heroUploadInput');
  await expect(page.locator('#scanPreviewBar')).toBeVisible();
  await page.locator('#manualDrawer > summary').click();
  await page.locator('#scanName').fill(name);
  await page.locator('#scanCategory').selectOption(category);
  await page.locator('#scanCompPrice').fill(comp);
  if (tag !== null) await page.locator('#thriftTagPrice').fill(tag);
}

test.describe('scan, shelf, haul, closet, and barcode modes', () => {
  test('Pass increments passed count and Undo restores the scan', async ({ page }) => {
    await gotoApp(page, { stateOverrides: { geminiApiKey: '' } });
    await manualScan(page, { name: 'Pass Then Undo Item' });
    await expect(page.locator('#passBtn')).toBeVisible();
    await page.locator('#passBtn').click();
    await expect(page.locator('#toastMessage')).toContainText('Passed');
    expect((await persistedState(page)).passedCount).toBe(1);

    await page.locator('#toastActionBtn').click();
    await expect(page.locator('#scanName')).toHaveValue('Pass Then Undo Item');
    expect((await persistedState(page)).passedCount).toBe(0);
  });

  test('correction from Powerbeats Pro to Pro 2 visibly reprices', { tag: '@smoke' }, async ({ page }) => {
    await gotoApp(page, { stateOverrides: { geminiApiKey: '' } });
    await manualScan(page, { name: 'Beats Powerbeats Pro', category: 'Electronics', comp: '70', tag: '35' });
    await page.locator('#correctItemBtn').click();
    await expect(page.locator('#correctionHeading')).toHaveText('What is it actually?');
    await page.locator('#correctName').fill('Beats Powerbeats Pro 2');
    await page.locator('#applyCorrectionBtn').click();

    await expect(page.locator('#scanName')).toHaveValue('Beats Powerbeats Pro 2');
    await expect(page.locator('#scanCompPrice')).toHaveValue('150');
    await expect(page.locator('#correctionStatus')).toContainText('Updated resale estimate from $70 to $150');
    await expect(page.locator('#maxPayPanel')).toContainText('Local max pay');
  });

  test('Closet Grab saves explicit zero cost as costed', async ({ page }) => {
    await gotoApp(page, { stateOverrides: { geminiApiKey: '' } });
    await page.locator('#modeClosetBtn').click();
    await expect(page.locator('#scanModeHeading')).toHaveText('Closet');
    await manualScan(page, { name: 'Closet Regression Jacket', category: 'Apparel & Outerwear', comp: '90', tag: null });
    await expect(page.locator('#thriftTagPanel')).toBeHidden();
    await page.locator('#grabBtn').click();
    await expect(page.locator('#toastMessage')).toContainText('Grabbed');

    const saved = await persistedState(page);
    expect(saved.queue[0]).toMatchObject({
      name: 'Closet Regression Jacket',
      boughtFor: 0,
      buyPrice: 0,
      costKnown: true,
      tagPrice: 0,
      sourceMode: 'closet',
    });
  });

  test('Shelf AI renders ranked pins and cards, hides skips, then Grab and Pass work', { tag: '@smoke' }, async ({ page }) => {
    const calls = await mockGemini(page, {
      json: {
        items: [
          {
            name: 'Shelf Skip Mug', brand: 'Test', model: 'Mug', category: 'Home & Kitchen', condition: 'Good',
            compPrice: 12, resaleLow: 8, resaleHigh: 16, demand: 'Slow', confidence: 0.8, verdict: 'skip',
            bbox: { x: 70, y: 20, width: 18, height: 30, cx: 79, cy: 35 },
          },
          {
            name: 'Shelf Win Jacket', brand: 'Patagonia', model: 'Nano Puff', size: 'Large', category: 'Apparel & Outerwear', condition: 'Good',
            compPrice: 120, resaleLow: 100, resaleHigh: 140, demand: 'Fast', confidence: 0.92, verdict: 'win', channelFit: 'Both',
            bbox: { x: 8, y: 15, width: 30, height: 55, cx: 23, cy: 42 },
          },
          {
            name: 'Shelf Closer Shoes', brand: 'Nike', model: 'Pegasus', size: 'Mens 11', category: 'Footwear', condition: 'Good',
            compPrice: 80, resaleLow: 65, resaleHigh: 95, demand: 'Medium', confidence: 0.62, verdict: 'closer',
            closerPhoto: 'Take a close photo of the size tag.', bbox: { x: 42, y: 25, width: 22, height: 40, cx: 53, cy: 45 },
          },
        ],
      },
    });
    await gotoApp(page);
    await page.locator('#modeShelfBtn').click();
    await uploadPng(page, '#shelfUploadInput', 'shelf.png');

    await expect(page.locator('#shelfStatus')).toContainText('Shelf scanned');
    await expect(page.locator('[data-shelf-card]')).toHaveCount(2);
    await expect(page.locator('[data-shelf-pin]')).toHaveCount(2);
    await expect(page.locator('[data-shelf-card]').first()).toContainText('Shelf Win Jacket');
    await expect(page.locator('#shelfResults')).not.toContainText('Shelf Skip Mug');
    expect(calls).toHaveLength(1);
    expect(JSON.stringify(calls[0].body)).toContain('Shelf resale scan');

    const winCard = page.locator('[data-shelf-card]').filter({ hasText: 'Shelf Win Jacket' });
    await winCard.locator('[data-shelf-tag]').fill('25');
    await expect(winCard.locator('[data-shelf-decision]')).not.toHaveText('Enter tag');
    await winCard.locator('[data-shelf-grab]').click();
    await expect(page.locator('#toastMessage')).toContainText('Grabbed Shelf Win Jacket to Queue');

    const closerCard = page.locator('[data-shelf-card]').filter({ hasText: 'Shelf Closer Shoes' });
    await expect(closerCard).toContainText('Closer look');
    await closerCard.locator('[data-shelf-pass]').click();
    await expect(page.locator('#toastMessage')).toContainText('Passed Shelf Closer Shoes');

    await page.locator('#shelfShowSkip').check();
    await expect(page.locator('[data-shelf-card]')).toHaveCount(3);
    await expect(page.locator('#shelfResults')).toContainText('Shelf Skip Mug');

    const saved = await persistedState(page);
    expect(saved.queue[0]).toMatchObject({ name: 'Shelf Win Jacket', boughtFor: 25, costKnown: true, source: 'Shelf Scan' });
    expect(saved.pro.shelfScans[0].items.find((item) => item.name === 'Shelf Closer Shoes').status).toBe('passed');
  });

  test('Shelf Grab without tag price saves uncosted, cost optional after decision', async ({ page }) => {
    await mockGemini(page, {
      json: { items: [{ name: 'Shelf No Tag Item', category: 'Electronics', compPrice: 100, confidence: 0.9, verdict: 'win', bbox: { x: 10, y: 10, width: 40, height: 50, cx: 30, cy: 35 } }] },
    });
    await gotoApp(page);
    await page.locator('#modeShelfBtn').click();
    await uploadPng(page, '#shelfUploadInput', 'shelf-no-tag.png');
    await expect(page.locator('[data-shelf-card]')).toHaveCount(1);
    await page.locator('[data-shelf-grab]').click();
    await expect(page.locator('#toastMessage')).toContainText('Grabbed');
    const shelfSaved = (await persistedState(page)).queue.find((item) => item.name === 'Shelf No Tag Item');
    expect(shelfSaved).toBeTruthy();
    expect(shelfSaved.costKnown).toBe(false);
    expect(shelfSaved.boughtFor).toBeNull();
  });

  test('Haul select all, clear selection, Grab, and Pass update state', async ({ page }) => {
    await gotoApp(page);
    await page.locator('#modeHaulBtn').click();
    await expect(page.locator('#haulStatus')).toContainText('1 selected');
    await page.locator('#haulSelectAllBtn').click();
    await expect(page.locator('#haulStatus')).toContainText('2 selected');
    await expect(page.locator('#haulSelectAllBtn')).toHaveText('Clear selection');
    await page.locator('#haulSelectAllBtn').click();
    await expect(page.locator('#haulStatus')).toContainText('0 selected');

    await page.locator('[data-haul-grab="0"]').click();
    await expect(page.locator('#toastMessage')).toContainText('Grabbed Haul Selected Jacket');
    await expect(page.locator('#haulList')).not.toContainText('Haul Selected Jacket');
    await page.locator('[data-haul-pass="0"]').click();
    await expect(page.locator('#haulStatus')).toHaveText('No haul items yet.');

    const saved = await persistedState(page);
    expect(saved.queue[0]).toMatchObject({ name: 'Haul Selected Jacket', boughtFor: 25, costKnown: true });
    expect(saved.pro.haulItems).toEqual([]);
    expect(saved.passedCount).toBe(1);
  });

  test('Haul analyze uses each item category preset and marks item ready', async ({ page }) => {
    const state = makeState();
    state.pro.haulItems = [{
      ...state.pro.haulItems[0], id: 'haul-pending-shoes', name: '', category: 'Footwear', status: 'pending', compPrice: 0, tagPrice: 18, selected: true,
    }];
    const calls = await mockGemini(page, {
      json: {
        name: 'Nike Pegasus Running Shoes', brand: 'Nike', model: 'Pegasus', size: 'Mens 11', category: 'Footwear',
        condition: 'Good', retailPrice: 140, compPrice: 85, soldLow: 70, soldHigh: 100, demand: 'Fast', bulky: false, notes: 'Check tread.',
      },
    });
    await gotoApp(page, { state });
    await page.locator('#modeHaulBtn').click();
    await page.locator('#haulAnalyzeBtn').click();
    await expect(page.locator('#haulList')).toContainText('Nike Pegasus Running Shoes');
    await expect(page.locator('#haulStatus')).toContainText('1 ready');
    expect(calls).toHaveLength(1);
    expect(JSON.stringify(calls[0].body)).toContain('FOOTWEAR:');
  });

  test('barcode manual code applies tag text and validates bad code', async ({ page }) => {
    await gotoApp(page, { stateOverrides: { geminiApiKey: '' } });
    await page.locator('#barcodeQuickBtn').click();
    await expect(page.locator('#capturePanel')).toContainText('Barcode, tag, and offline capture');
    await expect(page.locator('#barcodeValue')).toBeVisible();
    await page.locator('#barcodeValue').fill('bad<script>');
    await page.locator('#applyCodeBtn').click();
    await expect(page.locator('#toastMessage')).toContainText('That code does not look valid');

    await page.locator('#barcodeValue').fill('012345678905');
    await page.locator('#tagText').fill('Barcode Regression Item');
    await page.locator('#applyCodeBtn').click();
    await expect(page.locator('#scanName')).toHaveValue('Barcode Regression Item');
  });

  test('BarcodeDetector mock captures a code through camera stream mock', async ({ page }) => {
    await gotoApp(page, { stateOverrides: { geminiApiKey: '' } });
    await page.evaluate(() => {
      window.BarcodeDetector = class {
        async detect() { return [{ rawValue: 'FS-SPO-1002' }]; }
      };
      const canvas = document.createElement('canvas');
      canvas.width = 64; canvas.height = 64;
      const stream = canvas.captureStream();
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: { getUserMedia: async () => stream },
      });
      HTMLMediaElement.prototype.play = async function play() {};
    });
    await page.locator('#barcodeQuickBtn').click();
    await expect(page.locator('#barcodeValue')).toHaveValue('FS-SPO-1002', { timeout: 10000 });
    await expect(page.locator('#toastMessage')).toContainText('Barcode captured');
  });

  test('mode switcher exposes selected state for Item Shelf Haul Closet', async ({ page }) => {
    await gotoApp(page);
    for (const [button, heading] of [
      ['#modeShelfBtn', 'Shelf'],
      ['#modeHaulBtn', 'Haul'],
      ['#modeClosetBtn', 'Closet'],
      ['#modeThriftBtn', 'Thrift'],
    ]) {
      await page.locator(button).click();
      await expect(page.locator(button)).toHaveAttribute('aria-selected', 'true');
      await expect(page.locator('#scanModeHeading')).toHaveText(heading);
    }
    await openTab(page, 'queue');
    await expect(page.locator('#queueList')).toContainText('Queue Tennis Racket');
  });
});
