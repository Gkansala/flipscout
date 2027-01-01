const { test, expect } = require('@playwright/test');
const { gotoApp, item, makeState, openListingDetail, openQueueDetail, openQueueTools, openSaleDetail, openTab, persistedState } = require('./helpers/app');

const DAY = 24 * 60 * 60 * 1000;

test.describe('v29 data truth, safety, economics, and UX simplification', () => {
  test('malformed inventory is normalized instead of bricking startup', { tag: '@smoke' }, async ({ page }) => {
    const state = makeState();
    state.queue = [
      { id: 'dup', name: 'Broken Queue', platforms: 'eBay', channelStatus: 'live', photos: 'bad', boughtFor: 'not money', costKnown: true, askPrice: '75' },
      { id: 'dup', name: 'Duplicate Queue', platforms: ['eBay', 'Bogus', 'eBay'], channelStatus: { eBay: 'bogus', Poshmark: 'live' }, boughtFor: -5, costKnown: true, askPrice: 50 },
    ];
    state.active = [
      { id: 'dup', name: 'Broken Active', platforms: null, channelStatus: [], boughtFor: 'oops', costKnown: true, askPrice: 100, listedAt: 'bad date' },
    ];
    state.sold = [
      { id: 'sold-bad', name: 'Broken Sold', platforms: 42, channelStatus: null, boughtFor: 'free?', costKnown: true, soldPrice: 60, listedAt: null, soldAt: null },
    ];
    state.pro.haulItems = [{ id: 'haul-bad', name: 'Haul Bad', selected: 'yes', tagPrice: 'bad', compPrice: 'bad' }];
    state.pro.listingTemplates = [{ id: 'tpl-bad', name: 'Bad Template', targetPrice: 'bad' }];

    await gotoApp(page, { state });
    await openTab(page, 'queue');
    await expect(page.locator('#queueList')).toContainText('Broken Queue');
    await expect(page.locator('#queueList')).toContainText('Duplicate Queue');
    await openTab(page, 'active');
    await expect(page.locator('#activeList')).toContainText('Broken Active');

    const saved = await persistedState(page);
    const ids = [...saved.queue, ...saved.active, ...saved.sold].map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(saved.queue[0].platforms).toEqual([]);
    expect(saved.queue[0].channelStatus).toEqual({});
    expect(saved.queue[0].boughtFor).toBeNull();
    expect(saved.queue[0].costKnown).toBe(false);
    expect(saved.queue[1].platforms).toEqual(['eBay']);
    expect(saved.queue[1].channelStatus).toEqual({ Poshmark: 'live' });
    expect(saved.active[0].boughtFor).toBeNull();
    expect(saved.sold[0].boughtFor).toBeNull();
  });

  test('invalid Prep cost stays uncosted instead of becoming fake free', async ({ page }) => {
    await gotoApp(page);
    await openTab(page, 'queue');
    await page.locator('[data-prep-queue-id="queue-racket"]').click();
    await page.locator('[data-prep-step-btn="3"]').click();
    await page.locator('#prepBoughtFor').fill('');
    await page.locator('#prepBoughtFor').dispatchEvent('input');
    let saved = await persistedState(page);
    expect(saved.queue[0].boughtFor).toBeNull();
    expect(saved.queue[0].costKnown).toBe(false);

    await page.locator('#prepBoughtFor').fill('0');
    await page.locator('#prepBoughtFor').dispatchEvent('input');
    saved = await persistedState(page);
    expect(saved.queue[0].boughtFor).toBe(0);
    expect(saved.queue[0].costKnown).toBe(true);
  });

  test('sold average days excludes sales without trustworthy dates', async ({ page }) => {
    const state = makeState();
    state.sold = [
      item({ id: 'dated-sale', name: 'Dated Sale', soldPrice: 100, listedAt: Date.now() - 11 * DAY, soldAt: Date.now() - DAY }),
      item({ id: 'undated-sale', name: 'Undated Sale', soldPrice: 50, listedAt: null, soldAt: null }),
    ];
    await gotoApp(page, { state });
    await openTab(page, 'sold');
    await expect(page.locator('#kpiGridMore')).toContainText('Avg Days to Sell');
    await expect(page.locator('#kpiGridMore')).toContainText('10.0d');
    await expect(page.locator('#kpiGridMore')).toContainText('1 dated sale');
    await openSaleDetail(page, 'undated-sale');
    await expect(page.locator('#modalBody')).toContainText('Date unknown');
  });

  test('stale drops respect cooldown, floor, cost, and live status', async ({ page }) => {
    const state = makeState();
    state.active = [
      item({ id: 'stale-live', name: 'Stale Live', askPrice: 100, targetPrice: 100, boughtFor: 80, buyPrice: 80, listedAt: Date.now() - 70 * DAY, platforms: ['FB Marketplace'], channelStatus: { 'FB Marketplace': 'live' } }),
      item({ id: 'stale-cooldown', name: 'Stale Cooldown', askPrice: 100, targetPrice: 100, boughtFor: 10, buyPrice: 10, listedAt: Date.now() - 70 * DAY, priceDroppedAt: Date.now() - DAY, platforms: ['FB Marketplace'], channelStatus: { 'FB Marketplace': 'live' } }),
      item({ id: 'stale-paused', name: 'Stale Paused', askPrice: 100, targetPrice: 100, boughtFor: 10, buyPrice: 10, listedAt: Date.now() - 70 * DAY, platforms: ['FB Marketplace'], channelStatus: { 'FB Marketplace': 'paused' } }),
    ];
    await gotoApp(page, { state });
    await openTab(page, 'active');
    await page.locator('#listingsToolsBtn').click();
    await expect(page.locator('#stalePanel')).toContainText('Stale Live');
    await expect(page.locator('#stalePanel')).not.toContainText('Stale Cooldown');
    await expect(page.locator('#stalePanel')).not.toContainText('Stale Paused');
    await page.locator('#stalePanel summary').click();
    page.once('dialog', (dialog) => dialog.accept());
    await page.locator('#applyStaleDropsBtn').click();
    const saved = await persistedState(page);
    expect(saved.active.find((entry) => entry.id === 'stale-live').askPrice).toBeGreaterThanOrEqual(88);
    expect(saved.active.find((entry) => entry.id === 'stale-cooldown').askPrice).toBe(100);
    expect(saved.active.find((entry) => entry.id === 'stale-paused').askPrice).toBe(100);
  });

  test('buyer scam language hard stops accept replies and offer parsing', async ({ page }) => {
    await gotoApp(page);
    await openTab(page, 'active');
    await openListingDetail(page, 'active-costed');
    await page.locator('#modalBody [data-replies-id="active-costed"]').click();
    await page.locator('#buyerOffer').fill('200');
    await page.locator('#buyerMessage').fill('I will pay $200 with a gift card, send the verification code');
    await page.locator('#analyzeOfferBtn').click();
    await expect(page.locator('#offerAdvice')).toContainText('Scam warning');
    await expect(page.locator('#offerAdvice')).toContainText('Do not accept');
    await expect(page.locator('#offerAdvice')).not.toContainText('That works');

    await page.locator('#buyerOffer').fill('');
    await page.locator('#buyerMessage').fill('Shipping is $25, can you do $100?');
    await page.locator('#analyzeOfferBtn').click();
    await expect(page.locator('#offerAdvice')).toContainText('Counter or accept');
  });

  test('floor guardrail recalculates above break even when costs change', async ({ page }) => {
    const state = makeState();
    state.active = [item({
      id: 'floor-item', name: 'Floor Item', askPrice: 100, targetPrice: 100,
      boughtFor: 90, buyPrice: 90, fixUpCost: 10, floorPrice: 85,
      platforms: ['FB Marketplace'], channelStatus: { 'FB Marketplace': 'live' },
    })];
    await gotoApp(page, { state });
    await openTab(page, 'active');
    await openListingDetail(page, 'floor-item');
    await page.locator('#modalBody [data-replies-id="floor-item"]').click();
    await expect(page.locator('#modalBody')).toContainText('Floor guardrail: $110');
    await page.locator('#buyerOffer').fill('100');
    await page.locator('#buyerMessage').fill('Would you take $100?');
    await page.locator('#analyzeOfferBtn').click();
    await expect(page.locator('#offerAdvice')).toContainText('Below floor');
    await expect(page.locator('#offerAdvice')).toContainText('My lowest is $110');
  });

  test('routing uses word boundaries, bulky local, empty no recommendation, and confidence words', async ({ page }) => {
    const state = makeState();
    state.queue = [
      item({ id: 'route-substring', name: 'Chairish Catalog', category: 'Other', brand: '', model: '', keywords: 'catalog chairish', askPrice: 40, targetPrice: 40 }),
      item({ id: 'route-bulky', name: 'Leather Couch', category: 'Furniture / Decor', bulky: true, askPrice: 300, targetPrice: 300 }),
      item({ id: 'route-empty', name: '', category: '', brand: '', model: '', keywords: '', askPrice: 0, targetPrice: 0 }),
    ];
    await gotoApp(page, { state });
    await openTab(page, 'queue');
    const queueText = await page.locator('#queueList').innerText();
    expect(queueText).not.toMatch(/\d+% confidence/);
    expect(queueText).not.toMatch(/confidence/);
    await openQueueDetail(page, 'route-bulky');
    await expect(page.locator('#modalBody')).toContainText('FB Marketplace');
    await expect(page.locator('#modalBody')).toContainText(/High confidence|Medium confidence|Low confidence/);
    await page.keyboard.press('Escape');
    await openQueueDetail(page, 'route-empty');
    await expect(page.locator('#modalBody')).toContainText('No recommendation');
  });

  test('bulky laptop still ships with padded box economics and channel defaults copy agrees', async ({ page }) => {
    const state = makeState();
    state.queue = [item({
      id: 'laptop-queue', name: 'Apple MacBook Pro Laptop', category: 'Electronics',
      bulky: true, askPrice: 500, targetPrice: 500, boughtFor: 250, buyPrice: 250,
      platforms: ['eBay', 'Poshmark'],
    })];
    state.pro.marketplaceDefaults = {
      eBay: { priceAdjPct: 10, shipping: 'seller', shipCost: 18, handlingDays: 3, offers: false },
      Poshmark: { priceAdjPct: 20, shipping: 'buyer', shipCost: '', handlingDays: 2, offers: true },
    };
    await gotoApp(page, { state });
    await openTab(page, 'queue');
    await page.locator('[data-prep-queue-id="laptop-queue"]').click();
    await page.locator('[data-prep-step-btn="3"]').click();
    await expect(page.locator('#prepAutoSummary')).toContainText('padded box');
    await expect(page.locator('#prepAutoSummary')).not.toContainText('Local pickup only');
    await expect(page.locator('#prepCopyBlocks')).toContainText('eBay · $550');
    await expect(page.locator('#prepCopyBlocks')).toContainText('PRICE: $550');
    await expect(page.locator('#prepCopyBlocks')).toContainText('Poshmark · $600');
    await expect(page.locator('#prepCopyBlocks')).toContainText('Price: $600');
  });

  test('Listings items come first and tools stay collapsed until requested', { tag: '@smoke' }, async ({ page }, testInfo) => {
    await gotoApp(page);
    await expect(page.locator('#activeList')).toBeHidden();
    await openTab(page, 'active');
    await expect(page.locator('#activeList')).toBeVisible();
    await expect(page.locator('#listingsTools')).toBeHidden();
    await expect(page.locator('#activeList')).toContainText('Costed Active Jacket');
    const positions = await page.evaluate(() => ({
      itemTop: document.querySelector('#activeList .item-card').getBoundingClientRect().top + window.scrollY,
      toolsHidden: document.querySelector('#listingsTools').hidden,
    }));
    expect(positions.toolsHidden).toBe(true);
    if (testInfo.project.name === 'mobile-chromium') expect(positions.itemTop).toBeLessThan(420);
    await page.locator('#listingsToolsBtn').click();
    await expect(page.locator('#listingsTools')).toBeVisible();
    await expect(page.locator('#linkedAccountsPanel')).toBeVisible();
    await expect(page.locator('#importListingsBtn')).toBeVisible();
  });

  test('bottom bar is core only and Templates opens from More and Queue', async ({ page }) => {
    await gotoApp(page);
    await expect(page.locator('.tab-btn')).toHaveCount(5);
    await expect(page.locator('.tabbar')).toContainText('Thrift');
    await expect(page.locator('.tabbar')).toContainText('Queue');
    await expect(page.locator('.tabbar')).toContainText('Listings');
    await expect(page.locator('.tabbar')).toContainText('Profit');
    await expect(page.locator('.tabbar')).toContainText('Inbox');
    await expect(page.locator('.tabbar')).not.toContainText('Templates');

    await openTab(page, 'queue');
    await openQueueTools(page);
    await page.locator('#queueTemplatesBtn').click();
    await expect(page.locator('#view-templates')).toHaveClass(/active/);
    await page.locator('.tab-btn[data-tab="scan"]').click();
    await page.locator('.more-top-btn:visible').first().click();
    await page.locator('[data-more-action="templates"]').click();
    await expect(page.locator('#view-templates')).toHaveClass(/active/);
  });

  test('Queue row does not repeat cost editor information', async ({ page }) => {
    await gotoApp(page);
    await openTab(page, 'queue');
    const card = page.locator('[data-queue-id="queue-racket"]');
    await expect(card).toContainText('Ask');
    await expect(card).not.toContainText('Bought for');
    await expect(card.locator('[data-cost-edit], .cost-edit')).toHaveCount(0);
  });

  test('Prep has quiet sections, summary, and sticky Post everywhere', { tag: '@smoke' }, async ({ page }) => {
    await gotoApp(page);
    await openTab(page, 'queue');
    await page.locator('[data-prep-queue-id="queue-racket"]').click();
    await expect(page.locator('[data-prep-step-btn="1"]')).toContainText('Photos');
    await expect(page.locator('[data-prep-step-btn="2"]')).toContainText('Details');
    await expect(page.locator('[data-prep-step-btn="3"]')).toContainText('Price');
    await expect(page.locator('#prepSummary')).toContainText('Queue Tennis Racket');
    await expect(page.locator('#postEverywhereBtn')).toBeVisible();
    await expect(page.locator('[data-prep-step-panel="1"]')).toBeVisible();
    await expect(page.locator('[data-prep-step-panel="2"]')).toBeHidden();
    await expect(page.locator('#moveToActiveBtn')).toBeVisible();
    const sticky = await page.locator('.prep-sticky-actions').evaluate((el) => getComputedStyle(el).position);
    expect(sticky).toBe('sticky');
    await page.locator('[data-prep-step-btn="2"]').click();
    await expect(page.locator('#prepTitle')).toBeVisible();
    await page.locator('[data-prep-step-btn="3"]').click();
    await expect(page.locator('#prepAsk')).toBeVisible();
    await page.locator('details:has(#prepCopyBlocks) > summary').click();
    await expect(page.locator('#prepCopyBlocks')).toBeVisible();
  });

  test('scan decision keeps photo name max pay Grab Pass visible with details collapsed', async ({ page }) => {
    await gotoApp(page, { stateOverrides: { geminiApiKey: '' } });
    await page.locator('#heroUploadInput').setInputFiles({
      name: 'decision.png', mimeType: 'image/png',
      buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=', 'base64'),
    });
    await page.locator('#manualDrawer > summary').click();
    await page.locator('#scanName').fill('Decision Jacket');
    await page.locator('#scanCategory').selectOption('Apparel & Outerwear');
    await page.locator('#scanCompPrice').fill('120');
    await expect(page.locator('#scanPreviewBar')).toBeVisible();
    await expect(page.locator('#scanDecisionName')).toContainText('Decision Jacket');
    await expect(page.locator('#maxPayPanel')).toContainText('Local max pay');
    await expect(page.locator('#grabBtn')).toBeVisible();
    await expect(page.locator('#passBtn')).toBeVisible();
    await expect(page.locator('#scoreDetails')).not.toHaveAttribute('open', '');
    await expect(page.locator('#manualDrawer')).not.toHaveAttribute('open', '');
  });

  test('haul Grab ready respects selection', async ({ page }) => {
    await gotoApp(page);
    await page.locator('#modeHaulBtn').click();
    await page.locator('#haulGrabAllBtn').click();
    await expect(page.locator('#haulList')).toContainText('Haul Unselected Mug');
    await expect(page.locator('#haulList')).not.toContainText('Haul Selected Jacket');
    const saved = await persistedState(page);
    expect(saved.queue.map((entry) => entry.name)).toContain('Haul Selected Jacket');
    expect(saved.queue.map((entry) => entry.name)).not.toContain('Haul Unselected Mug');
  });

  test('templates require explicit target and preserve chosen target after rerender', async ({ page }) => {
    await gotoApp(page);
    await openTab(page, 'templates');
    await expect(page.locator('#templateApplyItem')).toHaveValue('');
    await page.locator('[data-template-apply="tpl-regression"]').click();
    await expect(page.locator('#toastMessage')).toContainText('Choose a Queue or Listings item first');
    await page.locator('#templateApplyItem').selectOption('active|active-costed');
    await page.locator('[data-template-duplicate="tpl-regression"]').first().click();
    await expect(page.locator('#templateApplyItem')).toHaveValue('active|active-costed');
  });

  test('SKU print view contains only the label', async ({ page }) => {
    await gotoApp(page);
    await openTab(page, 'queue');
    await openQueueDetail(page, 'queue-racket');
    await page.locator('#modalBody [data-sku-queue-id="queue-racket"]').click();
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('.qr-label')).toBeVisible();
    await expect(page.locator('.tabbar')).toBeHidden();
    await expect(page.locator('#modalCloseBtn')).toBeHidden();
    await expect(page.locator('#printSkuBtn')).toBeHidden();
  });

  test('row channel management is behind one button instead of many selects', async ({ page }) => {
    await gotoApp(page);
    await openTab(page, 'active');
    const card = page.locator('#activeList .item-card').filter({ hasText: 'Costed Active Jacket' });
    await expect(card.locator('select[data-channel-status]')).toHaveCount(0);
    await openListingDetail(page, 'active-costed');
    await page.locator('#modalBody [data-channel-manage="active-costed"]').click();
    await expect(page.locator('#modalBody [data-channel-status="active-costed|eBay"]')).toBeVisible();
    await page.locator('#modalBody [data-channel-status="active-costed|eBay"]').selectOption('live');
    const saved = await persistedState(page);
    expect(saved.active.find((entry) => entry.id === 'active-costed').channelStatus.eBay).toBe('live');
  });

  test('drawer traps Tab, Escape restores focus, and sort rerender keeps focus', async ({ page }) => {
    await gotoApp(page);
    await openTab(page, 'active');
    await page.locator('#listingsToolsBtn').click();
    const sort = page.locator('#activeSortTools [data-sort-kind="active"]');
    await sort.focus();
    await sort.selectOption('price-low');
    await expect(sort).toBeFocused();

    await openListingDetail(page, 'active-costed');
    await page.locator('#modalBody [data-financial-kind="active"][data-financial-id="active-costed"]').click();
    await expect(page.locator('#financialCloseBtn')).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    const insideDrawer = await page.evaluate(() => document.getElementById('financialDrawer').contains(document.activeElement));
    expect(insideDrawer).toBe(true);
    await page.keyboard.press('Escape');
    await expect(page.locator('#financialBackdrop')).not.toHaveClass(/open/);
  });

  test('form controls avoid iOS zoom sizing and shelf stage stays visible after pin select', async ({ page }) => {
    const state = makeState();
    state.pro.shelfScans = [{
      id: 'shelf-v29', photo: state.queue[0].photos[0], createdAt: Date.now(), selectedItemId: 'shelf-one',
      items: [
        { id: 'shelf-one', rank: 1, name: 'Shelf One', category: 'Electronics', compPrice: 100, demand: 'Fast', verdict: 'win', status: 'open', bbox: { x: 10, y: 10, width: 35, height: 45, cx: 27, cy: 32 } },
        { id: 'shelf-two', rank: 2, name: 'Shelf Two', category: 'Apparel & Outerwear', compPrice: 80, demand: 'Medium', verdict: 'closer', status: 'open', bbox: { x: 55, y: 15, width: 35, height: 45, cx: 72, cy: 37 } },
      ],
    }];
    await gotoApp(page, { state });
    const fontSize = await page.locator('#thriftTagPrice').evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    expect(fontSize).toBeGreaterThanOrEqual(16);
    await page.locator('#modeShelfBtn').click();
    await page.locator('[data-shelf-pin="shelf-two"]').click();
    await page.waitForTimeout(250);
    const stage = await page.locator('.shelf-stage').boundingBox();
    expect(stage).not.toBeNull();
    expect(stage.y).toBeLessThan(500);
    expect(stage.y + stage.height).toBeGreaterThan(80);
  });

  test('recommended marketplaces are sensible multi select with background Muse job and checklist', async ({ page }) => {
    await gotoApp(page);
    await openTab(page, 'queue');
    await page.locator('[data-prep-queue-id="queue-racket"]').click();
    await page.locator('[data-prep-step-btn="2"]').click();
    await expect(page.locator('#prepPlatforms')).toContainText('Recommended marketplaces');
    const recommended = await page.locator('#prepPlatforms [data-recommended-platform]').evaluateAll((els) => els.map((el) => el.value));
    expect(recommended).toEqual(expect.arrayContaining(['FB Marketplace', 'eBay', 'Mercari']));
    expect(recommended).not.toContain('Poshmark');
    expect(recommended).not.toContain('Depop');
    expect(recommended).not.toContain('StockX');

    await page.locator('[data-prep-step-btn="3"]').click();
    await page.locator('#postEverywhereBtn').click();
    await expect(page.locator('#postChecklist')).toContainText('FB Marketplace');
    await expect(page.locator('#postChecklist')).toContainText('eBay');
    await expect(page.locator('#postChecklist')).toContainText('queued');
    await expect(page.locator('#toastMessage')).toContainText(/saved here|Posting/);
    const saved = await persistedState(page);
    expect(saved.pro.agentJobs[0].platforms).toEqual(expect.arrayContaining(['FB Marketplace', 'eBay', 'Mercari']));
    expect(saved.pro.agentJobs[0].payload.platformListings.eBay.price).toBe(126);
    expect(saved.pro.agentJobs[0].payload.platformListings.eBay.copy).toContain('Queue Tennis Racket');
    expect(saved.pro.agentJobs[0].payload.approval.requiredBeforePublish).toBe(true);
    expect(saved.queue[0].postChecklist.eBay.status).toBe('queued');
  });
});
