const { test, expect } = require('@playwright/test');
const { gotoApp, makeState, openTab, openListingDetail, persistedState } = require('./helpers/app');

const FB_URL = 'https://www.facebook.com/marketplace/item/4242424242/';
const POSH_URL = 'https://poshmark.com/listing/Test-Jacket-4242';

function soldState() {
  const state = makeState();
  state.active = [Object.assign({}, state.active[0], {
    id: 'sold-sync', name: 'Sold Sync Jacket', askPrice: 110,
    platforms: ['FB Marketplace', 'Poshmark'],
    channelStatus: { 'FB Marketplace': 'live', Poshmark: 'live' },
    channelUrls: { 'FB Marketplace': FB_URL, Poshmark: POSH_URL },
    listingUrl: FB_URL,
  })];
  state.sold = [];
  state.pro.linkedAccounts['FB Marketplace'].disconnectedAt = null;
  state.pro.linkedAccounts.Poshmark.disconnectedAt = null;
  return state;
}

async function markSold(page) {
  await openTab(page, 'active');
  await openListingDetail(page, 'sold-sync');
  await page.locator('#modalBody [data-sold-id="sold-sync"]').click();
  await expect(page.locator('#doubleSellBox')).toContainText(/FlipScout will mark sold|background/i);
  await expect(page.locator('.delist-chk')).toHaveCount(0);
  await page.locator('#confirmSaleBtn').click();
}

test.describe('v36 mark sold external sync', () => {
  test('mark sold queues every live channel including sold channel with approval and URLs', { tag: '@smoke' }, async ({ page }) => {
    await gotoApp(page, { state: soldState() });
    await markSold(page);
    const saved = await persistedState(page);
    const job = saved.pro.agentJobs.find((j) => j.type === 'delist_everywhere');
    expect(job).toBeTruthy();
    expect(job.platforms).toEqual(expect.arrayContaining(['FB Marketplace', 'Poshmark']));
    expect(job.payload.action).toBe('mark_sold_everywhere');
    expect(job.payload.soldChannel).toBe('FB Marketplace');
    expect(job.payload.approval.grantedAt).toBeTruthy();
    expect(job.payload.approval.source).toBe('mark_sold_user_action');
    expect(job.payload.platformListings['FB Marketplace'].url).toBe(FB_URL);
    expect(job.payload.platformListings['FB Marketplace'].externalAction).toMatch(/mark sold|delete/i);
    expect(job.payload.platformListings.Poshmark.url).toBe(POSH_URL);
    expect(saved.active.some((i) => i.id === 'sold-sync')).toBe(false);
    expect(saved.sold.some((i) => i.name === 'Sold Sync Jacket')).toBe(true);
    expect(Object.keys(saved.pro.soldListingKeys || {})).toContain('url:facebook:4242424242');
    await expect(page.locator('#toastMessage')).toContainText(/background|delist|mark sold/i);
  });

  test('still live marketplace sync never respawns marked sold item after reload', async ({ page }) => {
    const bundled = {
      'FB Marketplace': { version: 'still-live-v1', syncedAt: new Date().toISOString(), listings: [{ title: 'Sold Sync Jacket', channel: 'FB Marketplace', price: 110, status: 'live', url: FB_URL }] },
      Poshmark: { version: 'still-live-v1', syncedAt: new Date().toISOString(), listings: [{ title: 'Sold Sync Jacket', channel: 'Poshmark', price: 110, status: 'live', url: POSH_URL }] },
    };
    await gotoApp(page, { state: soldState(), bundledPayloads: bundled });
    await markSold(page);
    await page.reload();
    await page.waitForTimeout(900);
    const saved = await persistedState(page);
    expect(saved.active.some((i) => i.name === 'Sold Sync Jacket')).toBe(false);
    expect(saved.queue.some((i) => i.name === 'Sold Sync Jacket')).toBe(false);
    expect(saved.sold.filter((i) => i.name === 'Sold Sync Jacket')).toHaveLength(1);
  });

  test('undo restores local listing and warns external may already be sold or delisted', async ({ page }) => {
    await gotoApp(page, { state: soldState() });
    await markSold(page);
    await page.locator('#toastActionBtn').click();
    await expect(page.locator('#toastMessage')).toContainText(/external|marketplace/i);
    const saved = await persistedState(page);
    expect(saved.active.some((i) => i.id === 'sold-sync')).toBe(true);
    expect(saved.sold.some((i) => i.name === 'Sold Sync Jacket')).toBe(false);
    expect(Object.keys(saved.pro.soldListingKeys || {})).not.toContain('url:facebook:4242424242');
  });

  test('failed mark sold channel can retry failed only', async ({ page }) => {
    const state = soldState();
    state.pro.agentJobs = [{ id: 'job-sold-failed', type: 'delist_everywhere', itemId: 'sold-sync', title: 'Mark sold everywhere', platforms: ['FB Marketplace', 'Poshmark'], status: 'failed', delivery: 'supabase', createdAt: Date.now() - 1000, updatedAt: Date.now() - 500, payload: { action: 'mark_sold_everywhere', soldChannel: 'FB Marketplace', approval: { grantedAt: Date.now() - 1000, source: 'mark_sold_user_action' }, item: { id: 'sold-sync', name: 'Sold Sync Jacket' }, platforms: ['FB Marketplace', 'Poshmark'], platformListings: { 'FB Marketplace': { url: FB_URL }, Poshmark: { url: POSH_URL } } }, result: { platforms: { 'FB Marketplace': { status: 'failed', error: 'connector approval' }, Poshmark: { status: 'delisted', url: POSH_URL } } } }];
    await gotoApp(page, { state });
    await openTab(page, 'queue');
    await page.locator('#activityPanel > summary').click();
    await page.locator('[data-agent-retry="job-sold-failed"]').click();
    const saved = await persistedState(page);
    const retry = saved.pro.agentJobs.find((j) => j.id !== 'job-sold-failed');
    expect(retry.platforms).toEqual(['FB Marketplace']);
    expect(retry.payload.action).toBe('mark_sold_everywhere');
    expect(retry.payload.approval.grantedAt).toBeTruthy();
  });
});
