const { test, expect } = require('@playwright/test');
const { gotoApp, makeState, item, openTab, openListingsTools, persistedState } = require('./helpers/app');
const DAY = 86400000;

function listingsState() {
  const state = makeState();
  state.active = [
    item({ id:'bag', name:'Babolat Pure Aero RH12 Tennis Bag, New, 12 Pack', category:'Bags & Accessories', brand:'Babolat', askPrice:110, targetPrice:110, boughtFor:12, buyPrice:12, sku:'FS-BAG-1023', platforms:['FB Marketplace'], channelStatus:{'FB Marketplace':'live'}, listedAt:Date.now()-2*DAY }),
    item({ id:'jacket', name:'Patagonia Better Sweater Large', category:'Apparel & Outerwear', brand:'Patagonia', size:'Large', askPrice:85, targetPrice:85, boughtFor:18, buyPrice:18, platforms:['Poshmark'], channelStatus:{Poshmark:'live'}, listedAt:Date.now()-21*DAY }),
  ];
  return state;
}

test.describe('v32 ruthless declutter', () => {
  test('listings card shows only important info, items first above fold', { tag:'@smoke' }, async ({page}) => {
    await gotoApp(page, { state: listingsState() });
    await openTab(page, 'active');
    const card = page.locator('#activeList .item-card').first();
    await expect(card).toContainText('Babolat Pure Aero RH12');
    await expect(card).toContainText('Ask $110');
    await expect(card).toContainText('Bought $12');
    await expect(card).toContainText(/Profit \$\d+/);
    await expect(card).toContainText('FB Marketplace');
    await expect(card).toContainText('live');
    await expect(card).toContainText('2d');
    const text = await card.innerText();
    expect(text.match(/2d/g)).toHaveLength(1);
    for (const clutter of ['FS-BAG-1023','Manage channels','Buyer assistant','Financials','QR tag','Mark Sold','Remove','Select','confidence','Hold price','Est net after fees']) {
      expect(text).not.toContain(clutter);
    }
    await expect(card.locator('button')).toHaveCount(0);
    const box = await card.boundingBox();
    const vw = page.viewportSize().width;
    if (vw <= 500) {
      expect(box.y).toBeLessThan(340);
      expect(box.height).toBeLessThan(180);
    }
    await expect(page.locator('[data-app-version]')).toHaveText('v42');
  });

  test('listings top controls collapse into one compact toolbar row', async ({page}) => {
    await gotoApp(page, { state: listingsState() });
    await openTab(page, 'active');
    await expect(page.locator('#activeSearchInput')).toBeVisible();
    await expect(page.locator('#listingsToolsBtn')).toBeVisible();
    await expect(page.locator('#listingsSelectBtn')).toBeHidden();
    await expect(page.locator('#activeChannelFilter')).toBeHidden();
    await expect(page.locator('#savedViewSelect')).toBeHidden();
    await expect(page.locator('#saveActiveViewBtn')).toBeHidden();
    await expect(page.locator('#stalePanel')).toBeHidden();
    await expect(page.locator('#activeSortTools')).toBeHidden();
    const bar = await page.locator('#activeFilterPills').boundingBox();
    expect(bar.height).toBeLessThan(70);
    await page.locator('#listingsToolsBtn').click();
    await expect(page.locator('#activeChannelFilter')).toBeVisible();
    await expect(page.locator('#savedViewSelect')).toBeVisible();
    await expect(page.locator('#stalePanel')).toBeVisible();
    await expect(page.locator('#activeSortTools')).toBeVisible();
  });

  test('tap listing opens detail drawer with every secondary action', async ({page}) => {
    await gotoApp(page, { state: listingsState() });
    await openTab(page, 'active');
    await page.locator('#activeList .item-card').first().click();
    const drawer = page.locator('#modalBody');
    await expect(page.locator('#modalBackdrop')).toHaveClass(/open/);
    for (const label of ['FS-BAG-1023','Manage channels','Buyer assistant','Financials','QR tag','Mark Sold','Remove']) {
      await expect(drawer).toContainText(label);
    }
    await expect(drawer).toContainText(/confidence/i);
    await drawer.locator('[data-sold-id="bag"]').click();
    await expect(page.locator('#confirmSaleBtn')).toBeVisible();
  });

  test('bulk select only appears in select mode', async ({page}) => {
    await gotoApp(page, { state: listingsState() });
    await openTab(page, 'active');
    await expect(page.locator('[data-bulk-select="bag"]')).toHaveCount(0);
    await openListingsTools(page);
    await page.locator('#listingsSelectBtn').click();
    await page.locator('[data-bulk-select="bag"]').check();
    await expect(page.locator('#bulkListingsBar')).toContainText('1 selected');
    await page.locator('#bulkPriceSyncBtn').click();
    const saved = await persistedState(page);
    expect(saved.pro.agentJobs.some(j=>j.type==='price_sync')).toBe(true);
  });

  test('queue card is minimal, prep primary, depth in drawer, jobs compact', async ({page}) => {
    await gotoApp(page);
    await openTab(page, 'queue');
    const card = page.locator('#queueList .item-card').first();
    await expect(card).toContainText('Queue Tennis Racket');
    await expect(card).toContainText('Ask $120');
    await expect(card.locator('[data-prep-queue-id="queue-racket"]')).toBeVisible();
    const text = await card.innerText();
    for (const clutter of ['FS-SPO-1002','Financials','QR tag','Remove','confidence','photo']) {
      expect(text).not.toContain(clutter);
    }
    const jobsBox = await page.locator('#activityPanel').boundingBox();
    expect(jobsBox.height).toBeLessThan(90);
    await expect(page.locator('#queuePrintSkuBtn')).toBeHidden();
    await expect(page.locator('#queueTemplatesBtn')).toBeHidden();
    await card.locator('[data-queue-details="queue-racket"]').click();
    const drawer = page.locator('#modalBody');
    for (const label of ['FS-SPO-1002','Financials','QR tag','Remove']) {
      await expect(drawer).toContainText(label);
    }
  });

  test('profit front is spent versus profited, chart and sale actions on tap', async ({page}) => {
    await gotoApp(page);
    await openTab(page, 'sold');
    await expect(page.locator('#kpiGrid')).toContainText('Profited');
    await expect(page.locator('#profitChart')).toBeHidden();
    const card = page.locator('.sale-card').first();
    const text = await card.innerText();
    for (const clutter of ['Edit costs','Delete','Financials','Return','Costs']) {
      expect(text).not.toContain(clutter);
    }
    await card.click();
    const drawer = page.locator('#modalBody');
    await expect(drawer).toContainText('Edit costs');
    await expect(drawer).toContainText('Delete');
    await expect(drawer).toContainText('Financials');
  });

  test('thrift front has no hint wall, photo and tag price primary', async ({page}) => {
    await gotoApp(page);
    await expect(page.locator('#view-scan')).not.toContainText('Photo first. FlipScout shows max pay');
    await expect(page.locator('#view-scan')).not.toContainText('Compare the tag with max pay');
    await expect(page.locator('#thriftTagPanel')).toBeHidden();
  });

  test('more hub depth starts collapsed', async ({page}) => {
    await gotoApp(page);
    await page.locator('#moreTabBtn').click();
    const modal = page.locator('#modalBody');
    await expect(modal.locator('details[open]')).toHaveCount(0);
    await expect(page.locator('#exportInventoryCsvBtn')).toBeHidden();
    await expect(modal).toContainText('Analytics');
    await expect(modal).toContainText('Notifications');
  });

  test('prep price step collapses math, sections, and copy blocks', async ({page}) => {
    await gotoApp(page);
    await openTab(page, 'queue');
    await page.locator('[data-prep-queue-id="queue-racket"]').click();
    await page.locator('[data-prep-step-btn="3"]').click();
    await expect(page.locator('#postEverywhereBtn')).toBeVisible();
    await expect(page.locator('#prepAutoSummary')).toContainText('Ships about');
    const summaryVisible = await page.locator('#prepAutoSummary').evaluate(el=>el.innerText);
    expect(summaryVisible).not.toContain('net $');
    await expect(page.locator('#prepAutoSummary details')).not.toHaveAttribute('open','');
    await expect(page.locator('#sectionTools')).toBeHidden();
    await expect(page.locator('#prepCopyBlocks [data-copy-idx]').first()).toBeHidden();
  });

  test('bottom tab bar is flush full width opaque safe area', { tag:'@smoke' }, async ({page}) => {
    await gotoApp(page, { state: listingsState() });
    await openTab(page, 'active');
    const geo = await page.evaluate(() => {
      const bar = document.querySelector('.tabbar');
      const r = bar.getBoundingClientRect();
      const cs = getComputedStyle(bar);
      window.scrollTo(0, 600);
      const el = document.elementFromPoint(window.innerWidth/2, window.innerHeight-4);
      return { x:r.x, y:r.y, width:r.width, bottom:r.bottom, vw:window.innerWidth, vh:window.innerHeight,
        bg:cs.backgroundColor, radius:cs.borderRadius, hit: !!(el && el.closest('.tabbar')) };
    });
    expect(geo.x).toBe(0);
    expect(geo.width).toBe(geo.vw);
    expect(Math.round(geo.bottom)).toBe(geo.vh);
    expect(geo.bg).not.toMatch(/rgba\([^)]*,\s*0\.\d+\)/);
    expect(geo.radius).toBe('0px');
    expect(geo.hit).toBe(true);
  });

  test('no horizontal overflow on any tab at phone width', async ({page}) => {
    test.skip(page.viewportSize().width > 500, 'phone only');
    await gotoApp(page, { state: listingsState() });
    for (const tab of ['scan','queue','active','sold']) {
      await openTab(page, tab);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(1);
    }
  });
});

test.describe('v32 AI refresh stagnant listings', () => {
  function refreshState() {
    const state = makeState();
    state.active = [
      item({ id:'af1', name:'Nike Air Force 1 White Mens 8', category:'Footwear', brand:'Nike', size:'Mens 8', askPrice:65, targetPrice:65, boughtFor:20, buyPrice:20, platforms:['Poshmark'], channelStatus:{Poshmark:'live'}, listedAt:Date.now()-342*DAY }),
      item({ id:'jordan-a', name:'Jordan Reveal Mens 10', category:'Footwear', brand:'Jordan', size:'Mens 10', askPrice:90, targetPrice:90, boughtFor:30, buyPrice:30, platforms:['FB Marketplace'], channelStatus:{'FB Marketplace':'live'}, listedAt:Date.now()-40*DAY }),
      item({ id:'jordan-b', name:'Jordan Reveal Mens 10', category:'Footwear', brand:'Jordan', size:'Mens 10', askPrice:90, targetPrice:90, boughtFor:30, buyPrice:30, platforms:['FB Marketplace'], channelStatus:{'FB Marketplace':'live'}, listedAt:Date.now()-38*DAY }),
      item({ id:'cooldown', name:'Cooldown Jacket Large', category:'Apparel & Outerwear', brand:'Patagonia', size:'Large', askPrice:80, targetPrice:80, boughtFor:25, buyPrice:25, platforms:['eBay'], channelStatus:{eBay:'live'}, listedAt:Date.now()-60*DAY, priceDroppedAt:Date.now()-3*DAY }),
      item({ id:'floor', name:'At Floor Shoes Mens 9', category:'Footwear', brand:'Nike', size:'Mens 9', askPrice:50, targetPrice:50, boughtFor:44, buyPrice:44, estFees:5, estShip:5, platforms:['Mercari'], channelStatus:{Mercari:'live'}, listedAt:Date.now()-60*DAY }),
      item({ id:'fresh', name:'Fresh Listing', askPrice:40, targetPrice:40, boughtFor:10, buyPrice:10, platforms:['eBay'], channelStatus:{eBay:'live'}, listedAt:Date.now()-2*DAY }),
    ];
    return state;
  }

  test('one clear button opens preview with age, repost plus slight drop, dedupe flag, guardrail skips', async ({page}) => {
    await gotoApp(page, { state: refreshState() });
    await openTab(page, 'active');
    const btn = page.locator('#aiRefreshStaleBtn');
    await expect(btn).toBeVisible();
    await expect(btn).toContainText('Old listings');
    await btn.click();
    const drawer = page.locator('#modalBody');
    await expect(drawer).toContainText('342d');
    await expect(drawer).toContainText('Nike Air Force 1');
    await expect(drawer).toContainText(/Repost \+ drop/);
    await expect(drawer).toContainText('$65 → $55');
    await expect(drawer).toContainText(/Duplicate/);
    await expect(drawer).toContainText('Jordan Reveal');
    await expect(drawer).toContainText(/cooldown/i);
    await expect(drawer).toContainText(/floor/i);
    await expect(drawer).not.toContainText('Fresh Listing');
    await expect(page.locator('#aiRefreshApproveBtn')).toBeVisible();
  });

  test('approve batch queues price sync, relist, and dedupe delist with status results', async ({page}) => {
    await gotoApp(page, { state: refreshState() });
    await openTab(page, 'active');
    await page.locator('#aiRefreshStaleBtn').click();
    await page.locator('#aiRefreshApproveBtn').click();
    const drawer = page.locator('#modalBody');
    await expect(drawer).toContainText(/Queued/);
    await expect(drawer).toContainText(/Update prices/i);
    await expect(drawer).toContainText(/Relist listings/i);
    const saved = await persistedState(page);
    expect(saved.active.find(i=>i.id==='af1').askPrice).toBe(55);
    expect(saved.active.find(i=>i.id==='cooldown').askPrice).toBe(80);
    expect(saved.active.find(i=>i.id==='floor').askPrice).toBe(50);
    expect(saved.pro.agentJobs.some(j=>j.type==='price_sync')).toBe(true);
    expect(saved.pro.agentJobs.some(j=>j.type==='relist_stale')).toBe(true);
    expect(saved.pro.agentJobs.some(j=>j.type==='delist_everywhere')).toBe(true);
  });

  test('strategy choice repost only does not drop prices', async ({page}) => {
    await gotoApp(page, { state: refreshState() });
    await openTab(page, 'active');
    await page.locator('#aiRefreshStaleBtn').click();
    await page.locator('[data-refresh-strategy="repost"]').check();
    await expect(page.locator('#modalBody')).not.toContainText('$65 → $55');
    await page.locator('#aiRefreshApproveBtn').click();
    const saved = await persistedState(page);
    expect(saved.active.find(i=>i.id==='af1').askPrice).toBe(65);
    expect(saved.pro.agentJobs.some(j=>j.type==='relist_stale')).toBe(true);
    expect(saved.pro.agentJobs.some(j=>j.type==='price_sync')).toBe(false);
  });

  test('grid uncosted is a tiny dot, detail in drawer', async ({page}) => {
    await gotoApp(page);
    await openTab(page, 'active');
    await page.locator('#listingsToolsBtn').click();
    await page.locator('#view-active [data-layout="grid"]').click();
    const tile = page.locator('[data-grid-id="active-uncosted"]');
    await expect(tile.locator('.grid-uncosted-dot')).toHaveCount(1);
    const tileText = await tile.innerText();
    expect(tileText).not.toContain('Uncosted\n');
    expect(tileText).not.toMatch(/\nUncosted$/);
    await tile.click();
    await expect(page.locator('#financialProfit')).toHaveText('Uncosted');
  });
});
