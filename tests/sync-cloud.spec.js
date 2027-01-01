const { test, expect } = require('@playwright/test');
const { gotoApp, item, makeState, openTab, outboxRows, persistedState } = require('./helpers/app');

function enableBundled(state) {
  state.pro.linkedAccounts['FB Marketplace'].disconnectedAt = null;
  state.pro.linkedAccounts.Poshmark.disconnectedAt = null;
  return state;
}

function fakeSupabaseScript({ session = null, cloudData = null, cloudUpdatedAt = new Date().toISOString(), upsertError = null, rpcRows = [] } = {}) {
  return `
    window.__fakeSupabase = { upserts: [], rpcCalls: [] };
    window.supabase = {
      createClient: function () {
        return {
          auth: {
            onAuthStateChange: function () { return { data: { subscription: { unsubscribe: function () {} } } }; },
            getSession: async function () { return { data: { session: ${JSON.stringify(session)} } }; },
            signOut: async function () { return { error: null }; }
          },
          from: function () {
            return {
              select: function () { return this; },
              eq: function () { return this; },
              maybeSingle: async function () {
                return { data: ${cloudData ? `{ data: ${JSON.stringify(cloudData)}, updated_at: ${JSON.stringify(cloudUpdatedAt)} }` : 'null'}, error: null };
              },
              upsert: async function (payload) {
                window.__fakeSupabase.upserts.push(payload);
                return { error: ${JSON.stringify(upsertError)} };
              },
              delete: function () { return this; }
            };
          },
          rpc: async function (name, args) {
            window.__fakeSupabase.rpcCalls.push({ name: name, args: args });
            if (name === 'flipscout_get_sync_imports') return { data: ${JSON.stringify(rpcRows)}, error: null };
            return { data: null, error: null };
          }
        };
      }
    };
  `;
}

const cloudSession = {
  user: { id: 'cloud-user', email: 'cloud@example.com', user_metadata: { display_name: 'Cloud User' } },
};

test.describe('bundled sync, cloud sync, outbox, and sync inbox', () => {
  test('bundled sync imports new listing once and records channel state', { tag: '@smoke' }, async ({ page }) => {
    const state = enableBundled(makeState());
    await gotoApp(page, {
      state,
      bundledPayloads: {
        'FB Marketplace': {
          version: 'test-v1', syncedAt: new Date().toISOString(),
          listings: [{ title: 'Bundled Sync Jacket', channel: 'FB Marketplace', price: 95, status: 'live', url: 'https://www.facebook.com/marketplace/item/123456789' }],
        },
      },
    });
    await expect.poll(async () => (await persistedState(page)).active.some((entry) => entry.name === 'Bundled Sync Jacket')).toBe(true);
    let saved = await persistedState(page);
    expect(saved.pro.privateSync.channels['FB Marketplace'].version).toBe('test-v1');
    await page.reload();
    await expect.poll(async () => (await persistedState(page)).active.filter((entry) => entry.name === 'Bundled Sync Jacket').length).toBe(1);
    saved = await persistedState(page);
    expect(saved.pro.linkedAccounts['FB Marketplace'].status).toBe('linked-via-muse');
  });

  test('bundled sync updates price and preserves bought for', async ({ page }) => {
    const state = enableBundled(makeState());
    state.active[0].listingUrl = 'https://www.facebook.com/marketplace/item/222222222';
    state.active[0].channel = 'FB Marketplace';
    await gotoApp(page, {
      state,
      bundledPayloads: {
        'FB Marketplace': {
          version: 'price-update', listings: [{ title: 'Costed Active Jacket Updated', channel: 'FB Marketplace', price: 99, status: 'live', url: 'https://www.facebook.com/marketplace/item/222222222' }],
        },
      },
    });
    await expect.poll(async () => (await persistedState(page)).active.find((entry) => entry.id === 'active-costed').askPrice).toBe(99);
    const jacket = (await persistedState(page)).active.find((entry) => entry.id === 'active-costed');
    expect(jacket.boughtFor).toBe(40);
    expect(jacket.fixUpCost).toBe(0);
  });

  test('bundled sync moves active to sold and sold back to active', async ({ page }) => {
    const state = enableBundled(makeState());
    state.active[0].listingUrl = 'https://www.facebook.com/marketplace/item/333333333';
    state.sold[0].listingUrl = 'https://www.facebook.com/marketplace/item/444444444';
    await gotoApp(page, {
      state,
      bundledPayloads: {
        'FB Marketplace': {
          version: 'status-flip',
          listings: [
            { title: 'Costed Active Jacket', channel: 'FB Marketplace', price: 105, status: 'sold', url: 'https://www.facebook.com/marketplace/item/333333333' },
            { title: 'Costed Sold Camera', channel: 'FB Marketplace', price: 115, status: 'live', url: 'https://www.facebook.com/marketplace/item/444444444' },
          ],
        },
      },
    });
    await expect.poll(async () => {
      const saved = await persistedState(page);
      return saved.sold.some((entry) => entry.id === 'active-costed') && saved.active.some((entry) => entry.id === 'sold-costed');
    }).toBe(true);
    const saved = await persistedState(page);
    expect(saved.sold.find((entry) => entry.id === 'active-costed')).toMatchObject({ soldPrice: 105, boughtFor: 40, costKnown: true });
    expect(saved.active.find((entry) => entry.id === 'sold-costed')).toMatchObject({ askPrice: 115, boughtFor: 40, costKnown: true });
  });

  test('disconnected bundled channels are respected on load', async ({ page }) => {
    await gotoApp(page, {
      bundledPayloads: {
        'FB Marketplace': { version: 'disconnect-test', listings: [{ title: 'Should Not Import', price: 50, status: 'live', url: 'https://www.facebook.com/marketplace/item/555555555' }] },
      },
    });
    await page.waitForTimeout(500);
    expect((await persistedState(page)).active.some((entry) => entry.name === 'Should Not Import')).toBe(false);
  });

  test('deleted listing tombstone prevents bundled resurrection', async ({ page }) => {
    const state = enableBundled(makeState());
    state.pro.deletedListingKeys = { 'url:facebook:666666666': Date.now() };
    await gotoApp(page, {
      state,
      bundledPayloads: {
        'FB Marketplace': { version: 'tombstone-test', listings: [{ title: 'Deleted Bundled Item', price: 50, status: 'live', url: 'https://www.facebook.com/marketplace/item/666666666' }] },
      },
    });
    await page.waitForTimeout(500);
    expect((await persistedState(page)).active.some((entry) => entry.name === 'Deleted Bundled Item')).toBe(false);
  });

  test('fake Supabase session hydrates cloud inventory', async ({ page }) => {
    const cloudState = makeState();
    cloudState.queue = [item({ id: 'cloud-queue', name: 'Cloud Queue Item' })];
    cloudState.active = [];
    cloudState.sold = [];
    await gotoApp(page, { supabaseScript: fakeSupabaseScript({ session: cloudSession, cloudData: cloudState }) });
    await page.locator('.more-top-btn:visible').first().click();
    await expect(page.locator('#modalBody')).toContainText('Cloud');
    await page.locator('#modalCloseBtn').click();
    await openTab(page, 'queue');
    await expect(page.locator('#queueList')).toContainText('Cloud Queue Item');
  });

  test('cloud upsert strips Gemini key sync inbox and raw apiPhoto', async ({ page }) => {
    const cloudState = makeState();
    await gotoApp(page, { supabaseScript: fakeSupabaseScript({ session: cloudSession, cloudData: cloudState }) });
    await page.locator('.more-top-btn:visible').first().click();
    await expect(page.locator('#modalBody')).toContainText('Cloud');
    await page.locator('#modalCloseBtn').click();
    await openTab(page, 'templates');
    await page.locator('#templateApplyItem').selectOption('queue|queue-racket');
    await page.locator('[data-template-apply="tpl-regression"]').click();
    await expect.poll(async () => page.evaluate(() => window.__fakeSupabase.upserts.length)).toBeGreaterThan(0);
    const payload = await page.evaluate(() => JSON.stringify(window.__fakeSupabase.upserts[window.__fakeSupabase.upserts.length - 1]));
    expect(payload).toContain('Queue Tennis Racket');
    expect(payload).not.toContain('TEST_GEMINI_SECRET_DO_NOT_EXPORT');
    expect(payload).not.toContain('FS-TEST-SYNC-SECRET');
    expect(payload).not.toContain('RAW_API_PHOTO_SECRET');
    expect(payload).not.toContain('apiPhoto');
  });

  test('cloud upsert failure retains outbox row for retry', async ({ page }) => {
    const cloudState = makeState();
    await gotoApp(page, {
      supabaseScript: fakeSupabaseScript({ session: cloudSession, cloudData: cloudState, upsertError: { message: 'cloud unavailable' } }),
    });
    await page.locator('.more-top-btn:visible').first().click();
    await expect(page.locator('#modalBody')).toContainText('Cloud');
    await page.locator('#modalCloseBtn').click();
    await openTab(page, 'templates');
    await page.locator('#templateApplyItem').selectOption('queue|queue-racket');
    await page.locator('[data-template-apply="tpl-regression"]').click();
    await expect.poll(async () => page.evaluate(() => window.__fakeSupabase.upserts.length)).toBeGreaterThan(0);
    await expect.poll(async () => (await outboxRows(page)).filter((row) => row.userId === 'cloud-user').length).toBeGreaterThan(0);
  });

  test('local newer cloud cache is preserved during sign in hydration', async ({ page }) => {
    const localState = makeState({ updatedAt: Date.now() + 60 * 1000 });
    localState.queue = [item({ id: 'local-newer', name: 'Local Newer Item' })];
    const cloudState = makeState({ updatedAt: Date.now() - 60 * 1000 });
    cloudState.queue = [item({ id: 'cloud-older', name: 'Cloud Older Item' })];
    await gotoApp(page, {
      supabaseScript: fakeSupabaseScript({ session: cloudSession, cloudData: cloudState, cloudUpdatedAt: new Date(Date.now() - 60000).toISOString() }),
      initialStorage: { 'flipscout_user_cloud-user_data': localState },
    });
    await page.locator('.more-top-btn:visible').first().click();
    await expect(page.locator('#modalBody')).toContainText('Cloud');
    await page.locator('#modalCloseBtn').click();
    await openTab(page, 'queue');
    await expect(page.locator('#queueList')).toContainText('Local Newer Item');
    await expect(page.locator('#queueList')).not.toContainText('Cloud Older Item');
  });

  test('sync inbox RPC imports payload and acknowledges row', async ({ page }) => {
    await gotoApp(page, {
      supabaseScript: fakeSupabaseScript({
        rpcRows: [{
          id: 'inbox-row-1', channel: 'Mercari',
          payload: { listings: [{ title: 'Sync Inbox Item', channel: 'Mercari', price: 66, status: 'live', url: 'https://example.com/item/sync-inbox' }] },
        }],
      }),
    });
    await expect.poll(async () => (await persistedState(page)).active.some((entry) => entry.name === 'Sync Inbox Item'), { timeout: 10000 }).toBe(true);
    const calls = await page.evaluate(() => window.__fakeSupabase.rpcCalls);
    expect(calls[0].name).toBe('flipscout_get_sync_imports');
    expect(calls[0].args.p_sync_code_hash).toHaveLength(64);
    expect(calls.some((call) => call.name === 'flipscout_ack_sync_imports' && call.args.p_ids.includes('inbox-row-1'))).toBe(true);
  });
});
