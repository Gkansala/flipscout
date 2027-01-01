const { test, expect } = require('@playwright/test');
const { gotoApp, makeState, item, openTab, persistedState } = require('./helpers/app');
const DAY = 24 * 60 * 60 * 1000;

function refreshState() {
  const state = makeState();
  state.active = [
    item({ id: 'af1', name: 'Nike Air Force 1 White Mens 8', category: 'Footwear', brand: 'Nike', size: 'Mens 8', askPrice: 72, targetPrice: 72, boughtFor: 20, buyPrice: 20, platforms: ['Poshmark'], channelStatus: { Poshmark: 'live' }, listedAt: Date.now() - 342 * DAY }),
    item({ id: 'fb1', name: 'Facebook Stale Shoes Mens 10', category: 'Footwear', askPrice: 55, targetPrice: 55, boughtFor: 15, buyPrice: 15, platforms: ['FB Marketplace'], channelStatus: { 'FB Marketplace': 'live' }, listedAt: Date.now() - 120 * DAY }),
  ];
  return state;
}

test.describe('v47 AI refresh approve once', () => {
  test('approve batch grants approval, shows queued feedback, repeats create no duplicates', async ({ page }) => {
    await gotoApp(page, { state: refreshState() });
    await expect(page.locator('[data-app-version]')).toHaveText('v48');
    await openTab(page, 'active');
    await page.locator('#aiRefreshStaleBtn').click();
    await page.locator('#aiRefreshApproveBtn').click();
    await expect(page.locator('#aiRefreshApproveBtn')).toContainText(/queued/i);
    await expect(page.locator('#aiRefreshStatus')).toContainText(/Queued/);
    await expect(page.locator('#aiRefreshStatus')).toBeInViewport();
    let saved = await persistedState(page);
    const jobs = saved.pro.agentJobs.filter(j => j.payload && j.payload.aiRefresh);
    expect(jobs.length).toBeGreaterThanOrEqual(2);
    for (const job of jobs) {
      expect(job.payload.approval && job.payload.approval.grantedAt, job.type + ' approval granted').toBeTruthy();
      expect(job.status).toBe('queued');
    }
    const countAfterFirst = saved.pro.agentJobs.length;
    // Pressing again in the same drawer and reopening five times adds nothing.
    await page.locator('#aiRefreshApproveBtn').click({ force: true }).catch(() => {});
    for (let i = 0; i < 5; i++) {
      await page.locator('#modalCloseBtn').click();
      await page.locator('#aiRefreshStaleBtn').click();
      await expect(page.locator('#modalBody')).toContainText(/already queued/i);
      const btn = page.locator('#aiRefreshApproveBtn');
      if (await btn.isEnabled()) await btn.click();
    }
    saved = await persistedState(page);
    expect(saved.pro.agentJobs.length).toBe(countAfterFirst);
  });

  test('stuck previous batch waiting approval can be approved once from drawer, duplicates superseded', async ({ page }) => {
    const state = refreshState();
    const stuck = (id, createdAt) => ({
      id, remoteId: '', type: 'relist_stale', itemId: 'af1',
      title: 'AI refresh repost 2 stagnant listings', platforms: ['Poshmark', 'FB Marketplace'],
      status: 'needs_approval', delivery: 'supabase', deliveryError: '', prompt: '',
      payload: { aiRefresh: true, approval: { requiredBeforePublish: true, grantedAt: null }, idempotencyKey: 'relist_stale:same-batch', items: [{ id: 'af1' }, { id: 'fb1' }], platforms: ['Poshmark', 'FB Marketplace'] },
      result: { platforms: { Poshmark: { status: 'needs_approval', price: 72 }, 'FB Marketplace': { status: 'needs_approval', price: 55 } } },
      error: '', pendingApprovalAt: null, createdAt, updatedAt: createdAt,
    });
    state.pro = state.pro || {};
    state.pro.agentJobs = [stuck('stuck-new', Date.now()), stuck('stuck-old', Date.now() - 60000)];
    await gotoApp(page, { state });
    await openTab(page, 'active');
    await page.locator('#aiRefreshStaleBtn').click();
    await expect(page.locator('#modalBody')).toContainText(/waiting for your approval/i);
    await page.locator('#aiRefreshApproveStuckBtn').click();
    await expect(page.locator('#aiRefreshStatus')).toContainText(/approved|queued/i);
    const saved = await persistedState(page);
    const byId = Object.fromEntries(saved.pro.agentJobs.map(j => [j.id, j]));
    expect(byId['stuck-new'].status).toBe('queued');
    expect(byId['stuck-new'].payload.approval.grantedAt).toBeTruthy();
    expect(byId['stuck-new'].result.approval.grantedAt).toBeTruthy();
    expect(byId['stuck-old'].status).not.toBe('queued');
    expect(byId['stuck-old'].status).not.toBe('needs_approval');
  });
});
