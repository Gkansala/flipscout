const { test, expect } = require('@playwright/test');
const { gotoApp, makeState, openQueueDetail, openTab, persistedState } = require('./helpers/app');

test.describe('queue and listing prep', () => {
  test('Queue row opens Prep with title ask condition platforms and copy blocks', { tag: '@smoke' }, async ({ page }) => {
    await gotoApp(page);
    await openTab(page, 'queue');
    await expect(page.locator('#queueList')).toContainText('Queue Tennis Racket');
    await page.locator('[data-prep-queue-id="queue-racket"]').click();

    await expect(page.locator('#modalTitle')).toContainText('Post listing');
    await expect(page.locator('#prepSummary')).toContainText('Queue Tennis Racket');
    await expect(page.locator('#postEverywhereBtn')).toBeVisible();
    await page.locator('[data-prep-step-btn="2"]').click();
    await expect(page.locator('#prepTitle')).toHaveValue('Queue Tennis Racket');
    await expect(page.locator('#prepCond')).toHaveValue('Good');
    await page.locator('[data-prep-step-btn="3"]').click();
    await expect(page.locator('#prepAsk')).toHaveValue('120');
    await expect(page.locator('#prepAutoSummary')).toContainText('Ships about');
    await expect(page.locator('#prepCopyBlocks')).toContainText('FB Marketplace');
    await expect(page.locator('#prepCopyBlocks')).toContainText('Queue Tennis Racket');
    await expect(page.locator('#moveToActiveBtn')).toHaveText('Move to Listings');
  });

  test('Prep edits flaws extra info and section approval persist', async ({ page }) => {
    await gotoApp(page);
    await openTab(page, 'queue');
    await page.locator('[data-prep-queue-id="queue-racket"]').click();
    await page.locator('[data-prep-step-btn="2"]').click();
    await page.locator('#prepTitle').fill('Queue Tennis Racket Ready');
    await page.locator('#prepFlaws').fill('Light scuff on frame');
    await page.locator('#prepExtra').fill('Fresh grip installed');
    await page.locator('[data-prep-step-btn="3"]').click();
    await page.locator('#prepAsk').fill('135');
    await page.locator('details:has(#sectionTools) > summary').click();
    await page.locator('[data-section-approve="title"]').click();
    await expect(page.locator('#sectionStatus')).toContainText('1 of');

    const saved = await persistedState(page);
    expect(saved.queue[0]).toMatchObject({
      name: 'Queue Tennis Racket Ready',
      askPrice: 135,
      flaws: 'Light scuff on frame',
      extraInfo: 'Fresh grip installed',
    });
    expect(saved.queue[0].sectionApprovals.title).toBe(true);
  });

  test('Prep copy block copies listing text', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://localhost:4173' });
    await gotoApp(page);
    await openTab(page, 'queue');
    await page.locator('[data-prep-queue-id="queue-racket"]').click();
    await page.locator('[data-prep-step-btn="3"]').click();
    await page.locator('details:has(#prepCopyBlocks) > summary').click();
    await page.locator('#prepCopyBlocks [data-copy-idx]').first().click();
    await expect(page.locator('#toastMessage')).toContainText('Copied');
    const clipboard = await page.evaluate(() => navigator.clipboard.readText());
    expect(clipboard).toContain('Queue Tennis Racket');
    expect(clipboard).toContain('$120');
  });

  test('Move to Listings removes from Queue and creates live channel status', async ({ page }) => {
    await gotoApp(page);
    await openTab(page, 'queue');
    await page.locator('[data-prep-queue-id="queue-racket"]').click();
    await page.locator('#moveToActiveBtn').click();
    await expect(page.locator('#view-active')).toHaveClass(/active/);
    await expect(page.locator('#activeList')).toContainText('Queue Tennis Racket');

    const saved = await persistedState(page);
    expect(saved.queue.map((item) => item.id)).not.toContain('queue-racket');
    const moved = saved.active.find((item) => item.id === 'queue-racket');
    expect(moved.channelStatus['FB Marketplace']).toBe('live');
    expect(moved.channelStatus.eBay).toBe('live');
  });

  test('Queue remove offers Undo and restores item', async ({ page }) => {
    await gotoApp(page);
    await openTab(page, 'queue');
    await openQueueDetail(page, 'queue-racket');
    await page.locator('#modalBody [data-remove-queue-id="queue-racket"]').click();
    await expect(page.locator('#queueList')).not.toContainText('Queue Tennis Racket');
    await expect(page.locator('#toastMessage')).toContainText('Removed');
    await page.locator('#toastActionBtn').click();
    await expect(page.locator('#queueList')).toContainText('Queue Tennis Racket');
    expect((await persistedState(page)).queue.map((item) => item.id)).toContain('queue-racket');
  });

  test('QR tag renders local SVG with SKU and no external QR image', async ({ page }) => {
    const external = [];
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (!['localhost', '127.0.0.1'].includes(url.hostname)) external.push(request.url());
    });
    await gotoApp(page);
    await openTab(page, 'queue');
    await openQueueDetail(page, 'queue-racket');
    await page.locator('#modalBody [data-sku-queue-id="queue-racket"]').click();
    await expect(page.locator('#modalTitle')).toContainText('SKU tag');
    await expect(page.locator('#modalBody')).toContainText('FS-SPO-1002');
    await expect(page.locator('#modalBody svg.sku-qr')).toHaveCount(1);
    await expect(page.locator('#modalBody img')).toHaveCount(0);
    expect(external.filter((url) => /qr|chart|api\.qrserver/i.test(url))).toEqual([]);
  });

  test('empty Queue shows scanner call to action', async ({ page }) => {
    const state = makeState();
    state.queue = [];
    await gotoApp(page, { state });
    await openTab(page, 'queue');
    await expect(page.locator('#queueList')).toContainText('Nothing to post yet');
    await page.locator('#emptyScanBtn').click();
    await expect(page.locator('#view-scan')).toHaveClass(/active/);
  });
});
