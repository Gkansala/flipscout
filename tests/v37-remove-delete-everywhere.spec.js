const { test, expect } = require('@playwright/test');
const { gotoApp, makeState, openTab, openListingDetail, persistedState } = require('./helpers/app');

const FB_URL = 'https://www.facebook.com/marketplace/item/5555555555/';
const POSH_URL = 'https://poshmark.com/listing/Delete-Jacket-5555';

function deleteState() {
  const state = makeState();
  state.active = [Object.assign({}, state.active[0], {
    id: 'delete-sync', name: 'Delete Sync Jacket', askPrice: 110,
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

async function openRemove(page) {
  await openTab(page, 'active');
  await openListingDetail(page, 'delete-sync');
  await page.locator('#modalBody [data-remove-active-id="delete-sync"]').click();
  await expect(page.locator('#deleteEverywhereBtn')).toBeVisible();
  await expect(page.locator('#removeAppOnlyBtn')).toBeVisible();
}

test.describe('v37 remove deletes marketplace everywhere', () => {
  test('Delete everywhere is primary, queues approved delete job every channel with URLs, tombstones instantly', { tag: '@smoke' }, async ({ page }) => {
    await gotoApp(page, { state: deleteState() });
    await openRemove(page);
    await expect(page.locator('#modalBody')).toContainText(/FB Marketplace/);
    await expect(page.locator('#modalBody')).toContainText(/Poshmark/);
    await expect(page.locator('#modalBody')).toContainText(/irreversible|cannot be undone/i);
    await page.locator('#deleteEverywhereBtn').click();
    const saved = await persistedState(page);
    const job = saved.pro.agentJobs.find((j) => j.type === 'delist_everywhere');
    expect(job).toBeTruthy();
    expect(job.platforms).toEqual(expect.arrayContaining(['FB Marketplace', 'Poshmark']));
    expect(job.payload.action).toBe('delete_everywhere');
    expect(job.payload.approval.grantedAt).toBeTruthy();
    expect(job.payload.approval.source).toBe('remove_delete_everywhere_user_action');
    expect(job.payload.platformListings['FB Marketplace'].url).toBe(FB_URL);
    expect(job.payload.platformListings['FB Marketplace'].externalAction).toMatch(/delete exact listing/i);
    expect(job.payload.platformListings['FB Marketplace'].externalAction).toMatch(/verify/i);
    expect(job.payload.platformListings.Poshmark.url).toBe(POSH_URL);
    expect(job.payload.platformListings.Poshmark.externalAction).toMatch(/delete|deactivate/i);
    expect(saved.active.some((i) => i.id === 'delete-sync')).toBe(false);
    expect(Object.keys(saved.pro.deletedListingKeys || {})).toContain('url:facebook:5555555555');
    await expect(page.locator('#toastMessage')).toContainText(/delete everywhere|background/i);
  });

  test('App only removes local, queues no external delete, warns marketplace stays live', async ({ page }) => {
    await gotoApp(page, { state: deleteState() });
    await openRemove(page);
    await page.locator('#removeAppOnlyBtn').click();
    const saved = await persistedState(page);
    expect(saved.active.some((i) => i.id === 'delete-sync')).toBe(false);
    expect(saved.pro.agentJobs.filter((j) => j.type === 'delist_everywhere')).toHaveLength(0);
    await expect(page.locator('#toastMessage')).toContainText(/app only|marketplace.*live/i);
  });

  test('cancel keeps listing and queues nothing', async ({ page }) => {
    await gotoApp(page, { state: deleteState() });
    await openRemove(page);
    await page.locator('#cancelRemoveBtn').click();
    const saved = await persistedState(page);
    expect(saved.active.some((i) => i.id === 'delete-sync')).toBe(true);
    expect(saved.pro.agentJobs).toHaveLength(0);
  });

  test('still live marketplace sync never respawns delete everywhere item after reload', async ({ page }) => {
    const bundled = {
      'FB Marketplace': { version: 'still-live-del-v1', syncedAt: new Date().toISOString(), listings: [{ title: 'Delete Sync Jacket', channel: 'FB Marketplace', price: 110, status: 'live', url: FB_URL }] },
      Poshmark: { version: 'still-live-del-v1', syncedAt: new Date().toISOString(), listings: [{ title: 'Delete Sync Jacket', channel: 'Poshmark', price: 110, status: 'live', url: POSH_URL }] },
    };
    await gotoApp(page, { state: deleteState(), bundledPayloads: bundled });
    await openRemove(page);
    await page.locator('#deleteEverywhereBtn').click();
    await page.reload();
    await page.waitForTimeout(900);
    const saved = await persistedState(page);
    expect(saved.active.some((i) => i.name === 'Delete Sync Jacket')).toBe(false);
    expect(saved.queue.some((i) => i.name === 'Delete Sync Jacket')).toBe(false);
  });

  test('undo restores local only and warns external delete is irreversible', async ({ page }) => {
    await gotoApp(page, { state: deleteState() });
    await openRemove(page);
    await page.locator('#deleteEverywhereBtn').click();
    await page.locator('#toastActionBtn').click();
    await expect(page.locator('#toastMessage')).toContainText(/irreversible|already be deleted/i);
    const saved = await persistedState(page);
    expect(saved.active.some((i) => i.id === 'delete-sync')).toBe(true);
  });

  test('failed delete channel retries failed only with approval preserved', async ({ page }) => {
    const state = deleteState();
    state.pro.agentJobs = [{ id: 'job-delete-failed', type: 'delist_everywhere', itemId: 'delete-sync', title: 'Delete everywhere', platforms: ['FB Marketplace', 'Poshmark'], status: 'failed', delivery: 'supabase', createdAt: Date.now() - 1000, updatedAt: Date.now() - 500, payload: { action: 'delete_everywhere', approval: { grantedAt: Date.now() - 1000, source: 'remove_delete_everywhere_user_action' }, item: { id: 'delete-sync', name: 'Delete Sync Jacket' }, platforms: ['FB Marketplace', 'Poshmark'], platformListings: { 'FB Marketplace': { url: FB_URL }, Poshmark: { url: POSH_URL } } }, result: { platforms: { 'FB Marketplace': { status: 'failed', error: 'connector approval' }, Poshmark: { status: 'delisted', url: POSH_URL } } } }];
    await gotoApp(page, { state });
    await openTab(page, 'queue');
    await page.locator('#activityPanel > summary').click();
    await page.locator('[data-agent-retry="job-delete-failed"]').click();
    const saved = await persistedState(page);
    const retry = saved.pro.agentJobs.find((j) => j.id !== 'job-delete-failed');
    expect(retry.platforms).toEqual(['FB Marketplace']);
    expect(retry.payload.action).toBe('delete_everywhere');
    expect(retry.payload.approval.grantedAt).toBeTruthy();
  });
});
