const { test, expect } = require('@playwright/test');
const { gotoApp, openTab } = require('./helpers/app');

test.describe('v33 top menu redesign', () => {
  test('no global header clutter, one navigation system, quiet mode actions', { tag: '@smoke' }, async ({ page }) => {
    await gotoApp(page);
    await expect(page.locator('.topbar')).toHaveCount(0);
    await expect(page.locator('#headerProfileChip')).toHaveCount(0);
    await expect(page.locator('#openSettingsBtn')).toHaveCount(0);
    await expect(page.locator('.mode-switch')).toHaveCount(0);
    await expect(page.locator('#scanModeHeading')).toHaveText('Thrift');
    await expect(page.locator('#scanModeMenuBtn')).toHaveCount(0);
    const actions = page.locator('.scan-mode-actions');
    await expect(actions).toBeVisible();
    for (const label of ['Item', 'Shelf', 'Haul', 'Closet']) {
      await expect(actions).toContainText(label);
    }
    const actionStyle = await page.locator('#modeThriftBtn').evaluate(el => {
      const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
      return { bg: cs.backgroundColor, border: cs.borderTopWidth, height: r.height, radius: cs.borderRadius };
    });
    expect(actionStyle.bg).not.toMatch(/rgba\(0, 0, 0, 0\)|transparent/); // v34 selected pill
    expect(actionStyle.border).toBe('0px');
    expect(actionStyle.height).toBeLessThanOrEqual(44);
    // Seeded user with items never sees the hint bar.
    await expect(page.locator('#firstScanHint')).toBeHidden();
    // Photo actions primary, no subtext clutter, barcode compact secondary.
    await expect(page.locator('#heroScanLabel')).toContainText('Take photo');
    await expect(page.locator('#heroScanLabel')).not.toContainText('Identify and price it');
    await expect(page.locator('#heroUploadLabel')).toContainText('Upload');
    await expect(page.locator('#heroUploadLabel')).not.toContainText('camera roll');
    const barcode = await page.locator('#barcodeQuickBtn').boundingBox();
    const capture = await page.locator('#heroScanLabel').boundingBox();
    expect(barcode.height).toBeLessThanOrEqual(48);
    expect(capture.height).toBeLessThanOrEqual(124);
    if (page.viewportSize().width <= 500) {
      expect(capture.y).toBeGreaterThan(page.viewportSize().height/2);
    }
    await expect(page.locator('[data-app-version]')).toHaveText('v40');
  });

  test('small secondary mode actions switch panels without menu look', async ({ page }) => {
    await gotoApp(page);
    await expect(page.locator('#modeThriftBtn')).toHaveAttribute('aria-selected', 'true');
    await page.locator('#modeShelfBtn').click();
    await expect(page.locator('#modeShelfBtn')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#scanModeHeading')).toHaveText('Shelf');
    await expect(page.locator('#shelfPanel')).toBeVisible();
    await expect(page.locator('#shelfPanel')).not.toContainText('Photograph a whole shelf');
    await page.locator('#modeHaulBtn').click();
    await expect(page.locator('#scanModeHeading')).toHaveText('Haul');
    await expect(page.locator('#haulPanel')).toBeVisible();
    await expect(page.locator('#haulPanel')).not.toContainText('Capture the whole haul first');
    await page.locator('#modeClosetBtn').click();
    await expect(page.locator('#scanModeHeading')).toHaveText('Closet');
    await expect(page.locator('#thriftTagPanel')).toBeHidden();
    await page.locator('#modeThriftBtn').click();
    await expect(page.locator('#scanModeHeading')).toHaveText('Thrift');
    await expect(page.locator('#heroScanLabel')).toBeVisible();
    // First time user: bottom tabs are the only navigation, all labeled.
    for (const label of ['Thrift', 'Queue', 'Listings', 'Profit', 'More']) {
      await expect(page.locator('.tabbar')).toContainText(label);
    }
  });

  test('tag price is one slim integrated row, not a giant card', async ({ page }) => {
    const { uploadPng } = require('./helpers/app');
    await gotoApp(page);
    await uploadPng(page, '#heroUploadInput');
    const panel = page.locator('#thriftTagPanel');
    await expect(panel).toBeVisible();
    await expect(panel).not.toContainText('THRIFT STORE PRICE');
    await expect(page.locator('#scanDecisionName')).toBeHidden();
    const box = await panel.boundingBox();
    expect(box.height).toBeLessThanOrEqual(76);
    await page.locator('#thriftTagPrice').fill('12');
    await expect(page.locator('#thriftTagPrice')).toHaveValue('12');
  });

  test('repeated Thrift guide is gone', async ({ page }) => {
    await gotoApp(page, { stateOverrides: { queue: [], active: [], sold: [], passedCount: 0 } });
    await expect(page.locator('#firstScanHint')).toHaveCount(0);
    await expect(page.locator('#view-scan')).not.toContainText(/Take a photo\. See max pay|Photo first/i);
    await page.reload();
    await expect(page.locator('#firstScanHint')).toHaveCount(0);
  });

  test('account and settings live in More, sync status visible there', async ({ page }) => {
    await gotoApp(page);
    await page.locator('#moreTabBtn').click();
    const sheet = page.locator('#modalBody');
    await expect(sheet).toContainText('Account');
    await expect(sheet.locator('[data-more-action="settings"]')).toContainText(/Account|Settings/);
    await sheet.locator('[data-more-action="settings"]').click();
    await expect(page.locator('#modalBody')).toContainText(/Settings|Account/);
  });

  test('every tab top is one slim title row, no duplicate headers', async ({ page }) => {
    await gotoApp(page);
    for (const tab of ['scan', 'queue', 'active', 'sold']) {
      await openTab(page, tab);
      const heads = page.locator('.view.active .view-head-compact');
      expect(await heads.count()).toBeGreaterThanOrEqual(1);
      const first = await heads.first().boundingBox();
      expect(first.height).toBeLessThanOrEqual(52);
      if (page.viewportSize().width <= 500) expect(first.y).toBeLessThan(120);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(1);
    }
    await openTab(page, 'templates');
    await expect(page.locator('#view-templates')).not.toContainText('Reusable listing presets');
  });
});

test.describe('v33 duplicate listing grouping', () => {
  const DAY = 86400000;
  function dupState() {
    const { makeState, item } = require('./helpers/app');
    const state = makeState();
    const fb = (id, days, urlId) => item({
      id, name: 'Jordan Reveal - Cement Grey (Size 12)', category: 'Footwear', brand: 'Jordan', size: '12',
      askPrice: 40, targetPrice: 40, boughtFor: null, buyPrice: null, costKnown: false,
      platforms: ['FB Marketplace'], channel: 'FB Marketplace', channelStatus: { 'FB Marketplace': 'live' },
      listingUrl: 'https://www.facebook.com/marketplace/item/' + urlId, listedAt: Date.now() - days * DAY,
    });
    state.active = [
      fb('jordan-new', 190, '1647944299652635'),
      fb('jordan-2', 197, '1731835741583422'),
      fb('jordan-3', 248, '988329636871493'),
      fb('jordan-old', 260, '1276709387291233'),
      item({ id: 'jordan-11', name: 'Jordan Reveal - Cement Grey (Size 11)', category: 'Footwear', size: '11', askPrice: 40, targetPrice: 40, platforms: ['FB Marketplace'], channelStatus: { 'FB Marketplace': 'live' }, listingUrl: 'https://www.facebook.com/marketplace/item/111', listedAt: Date.now() - 10 * DAY }),
      item({ id: 'jordan-posh', name: 'Jordan Reveal - Cement Grey (Size 12)', category: 'Footwear', size: '12', askPrice: 40, targetPrice: 40, platforms: ['Poshmark'], channelStatus: { Poshmark: 'live' }, listingUrl: 'https://poshmark.com/listing/jordan-reveal', listedAt: Date.now() - 20 * DAY }),
      item({ id: 'huarache-new', name: 'Nike Air Huarache Run Ultra Size 13', category: 'Footwear', size: '13', askPrice: 30, targetPrice: 30, platforms: ['FB Marketplace'], channelStatus: { 'FB Marketplace': 'live' }, listingUrl: 'https://www.facebook.com/marketplace/item/2095715991376020', listedAt: Date.now() - 190 * DAY }),
      item({ id: 'huarache-old', name: 'Nike Air Huarache Run Ultra Size 13', category: 'Footwear', size: '13', askPrice: 30, targetPrice: 30, platforms: ['FB Marketplace'], channelStatus: { 'FB Marketplace': 'live' }, listingUrl: 'https://www.facebook.com/marketplace/item/1492459462576681', listedAt: Date.now() - 223 * DAY }),
    ];
    return state;
  }

  test('same channel copies group into one card, distinct size and channel stay separate', async ({ page }) => {
    await gotoApp(page, { state: dupState() });
    await openTab(page, 'active');
    const cards = page.locator('#activeList .item-card');
    await expect(cards).toHaveCount(4);
    await expect(page.locator('#activeList')).toContainText('4 copies');
    await expect(page.locator('#activeList')).toContainText('2 copies');
    await expect(page.locator('#activeList')).toContainText('Size 11');
    await expect(page.locator('#activeList')).toContainText('Poshmark');
  });

  test('tap grouped card opens cleanup preview with every URL, keep newest, queue delist older', async ({ page }) => {
    await gotoApp(page, { state: dupState() });
    await openTab(page, 'active');
    await page.locator('#activeList .item-card').filter({ hasText: '4 copies' }).click();
    const drawer = page.locator('#modalBody');
    await expect(drawer).toContainText(/Duplicate cleanup/);
    await expect(drawer).toContainText('Keep newest');
    for (const id of ['1647944299652635', '1731835741583422', '988329636871493', '1276709387291233']) {
      await expect(drawer.locator('a[href*="' + id + '"]')).toHaveCount(1);
    }
    await expect(drawer).toContainText(/approval/i);
    await page.locator('#duplicateCleanupApproveBtn').click();
    await expect(drawer).toContainText(/queued/i);
    const { persistedState } = require('./helpers/app');
    const saved = await persistedState(page);
    const job = saved.pro.agentJobs.find(j => j.type === 'delist_everywhere');
    expect(job).toBeTruthy();
    expect(JSON.stringify(job)).toContain('1731835741583422');
    expect(JSON.stringify(job)).not.toContain('1647944299652635');
  });

  test('grid view groups duplicates too', async ({ page }) => {
    await gotoApp(page, { state: dupState(), initialStorage: { flipscout_inventory_layout_v1: 'grid' } });
    await openTab(page, 'active');
    await expect(page.locator('#activeList .grid-tile')).toHaveCount(4);
    await expect(page.locator('#activeList')).toContainText('4 copies');
  });
});

test.describe('v33 core flows north star', () => {
  test('photo first: tag row hidden until scan, Grab without tag saves uncosted', async ({ page }) => {
    const { persistedState, uploadPng } = require('./helpers/app');
    await gotoApp(page, { stateOverrides: { geminiApiKey: '' } });
    await expect(page.locator('#thriftTagPanel')).toBeHidden();
    await expect(page.locator('#heroScanLabel')).toBeVisible();
    await uploadPng(page, '#heroUploadInput');
    await expect(page.locator('#scanPreviewBar')).toBeVisible();
    await page.locator('#manualDrawer > summary').click();
    await page.locator('#scanName').fill('Core Flow Jacket');
    await page.locator('#scanCompPrice').fill('120');
    await expect(page.locator('#maxPayPanel')).toContainText('Local max pay');
    await expect(page.locator('#thriftTagPanel')).toBeVisible();
    await expect(page.locator('#grabBtn')).toBeVisible();
    await expect(page.locator('#passBtn')).toBeVisible();
    // No tag price entered: decision first, cost optional after.
    await page.locator('#grabBtn').click();
    await expect(page.locator('#toastMessage')).toContainText('Grabbed');
    const saved = await persistedState(page);
    expect(saved.queue[0].name).toBe('Core Flow Jacket');
    expect(saved.queue[0].costKnown).toBe(false);
    expect(saved.queue[0].boughtFor).toBeNull();
  });

  test('posting is two taps: Queue Prep, then Post everywhere already visible', async ({ page }) => {
    await gotoApp(page);
    await openTab(page, 'queue');
    await page.locator('[data-prep-queue-id="queue-racket"]').click();
    // No step navigation needed: prefilled, Post primary immediately.
    await expect(page.locator('#postEverywhereBtn')).toBeVisible();
    await expect(page.locator('#prepTitle')).toBeHidden();
    await page.locator('#postEverywhereBtn').click();
    await expect(page.locator('#toastMessage')).toContainText(/saved here|Posting/);
    const { persistedState } = require('./helpers/app');
    const saved = await persistedState(page);
    expect(saved.pro.agentJobs.some(j => j.type === 'post_everywhere')).toBe(true);
  });
});
