const { test, expect } = require('@playwright/test');
const { gotoApp, item, makeState, openTab, persistedState } = require('./helpers/app');

function enableBundled(state) {
  state.pro.linkedAccounts['FB Marketplace'].disconnectedAt = null;
  state.pro.linkedAccounts.Poshmark.disconnectedAt = null;
  return state;
}

const SOLD_URL = 'https://www.facebook.com/marketplace/item/777777777';
const bundledSold = {
  'FB Marketplace': {
    version: 'sold-tombstone-v1', syncedAt: new Date().toISOString(),
    listings: [{ title: 'Removed Sold Shoes', channel: 'FB Marketplace', price: 65, status: 'sold', url: SOLD_URL }],
  },
};

test.describe('v35 removed sold tombstones', () => {
  test('remove sold persists across reload and bundled sync, undo restores explicitly', { tag: '@smoke' }, async ({ page }) => {
    const state = enableBundled(makeState());
    state.sold = [item({ id: 'sold-removed', name: 'Removed Sold Shoes', soldPrice: 65, askPrice: 65, platform: 'FB Marketplace', channel: 'FB Marketplace', listingUrl: SOLD_URL, soldAt: Date.now() - 86400000 })];
    await gotoApp(page, { state, bundledPayloads: bundledSold });
    await openTab(page, 'sold');
    await page.locator('[data-sold-detail="sold-removed"]').click();
    await page.locator('[data-del-sold="sold-removed"]').click();
    await expect.poll(async () => (await persistedState(page)).sold.some((e) => e.id === 'sold-removed')).toBe(false);
    // Undo is the explicit restore path.
    await page.locator('#toastActionBtn').click();
    await expect.poll(async () => (await persistedState(page)).sold.some((e) => e.id === 'sold-removed')).toBe(true);
    // Remove again, reload: bundled sync must not resurrect it.
    await page.locator('[data-sold-detail="sold-removed"]').click();
    await page.locator('[data-del-sold="sold-removed"]').click();
    await page.waitForTimeout(300);
    await page.reload();
    await page.waitForTimeout(800);
    const saved = await persistedState(page);
    expect(saved.sold.some((e) => e.name === 'Removed Sold Shoes')).toBe(false);
    expect(saved.active.some((e) => e.name === 'Removed Sold Shoes')).toBe(false);
    expect(Object.keys(saved.pro.deletedListingKeys)).toContain('url:facebook:777777777');
  });

  test('sync inbox import respects sold tombstone but distinct relist new URL is allowed', async ({ page }) => {
    const state = enableBundled(makeState());
    state.sold = [];
    state.pro.deletedListingKeys = { 'url:facebook:777777777': Date.now() };
    const rpcScript = `
      window.__fakeSupabase = { rpcCalls: [] };
      window.supabase = { createClient: function () { return {
        auth: { onAuthStateChange: function () { return { data: { subscription: { unsubscribe: function () {} } } }; },
          getSession: async function () { return { data: { session: null } }; }, signOut: async function () { return { error: null }; } },
        from: function () { return { select: function () { return this; }, eq: function () { return this; },
          maybeSingle: async function () { return { data: null, error: null }; },
          upsert: async function () { return { error: null }; }, delete: function () { return this; } }; },
        rpc: async function (name, args) {
          window.__fakeSupabase.rpcCalls.push({ name: name, args: args });
          if (name === 'flipscout_get_sync_imports') return { data: [{ id: 'row-1', channel: 'FB Marketplace', payload: { listings: [
            { title: 'Removed Sold Shoes', channel: 'FB Marketplace', price: 65, status: 'sold', url: '${SOLD_URL}' },
            { title: 'Removed Sold Shoes', channel: 'FB Marketplace', price: 60, status: 'live', url: 'https://www.facebook.com/marketplace/item/888888888' },
          ] } }], error: null };
          return { data: null, error: null };
        },
      }; } };
    `;
    await gotoApp(page, { state, supabaseScript: rpcScript });
    await expect.poll(async () => (await persistedState(page)).active.some((e) => e.listingUrl && e.listingUrl.includes('888888888')), { timeout: 10000 }).toBe(true);
    const saved = await persistedState(page);
    expect(saved.sold.some((e) => e.name === 'Removed Sold Shoes')).toBe(false);
    expect(saved.active.filter((e) => e.name === 'Removed Sold Shoes')).toHaveLength(1);
  });

  test('no URL sold tombstone blocks title channel price reimport', async ({ page }) => {
    const state = enableBundled(makeState());
    state.sold = [item({ id: 'sold-nourl', name: 'No Url Sold Hat', soldPrice: 45, askPrice: undefined, platform: 'Poshmark', channel: 'Poshmark', listingUrl: '', soldAt: Date.now() - 86400000 })];
    await gotoApp(page, {
      state,
      bundledPayloads: {
        Poshmark: { version: 'nourl-v1', syncedAt: new Date().toISOString(), listings: [{ title: 'No Url Sold Hat', channel: 'Poshmark', price: 45, status: 'sold' }] },
      },
    });
    await openTab(page, 'sold');
    await page.locator('[data-sold-detail="sold-nourl"]').click();
    await page.locator('[data-del-sold="sold-nourl"]').click();
    await page.waitForTimeout(300);
    await page.reload();
    await page.waitForTimeout(800);
    const saved = await persistedState(page);
    expect(saved.sold.some((e) => e.name === 'No Url Sold Hat')).toBe(false);
    expect(saved.active.some((e) => e.name === 'No Url Sold Hat')).toBe(false);
  });
});

test('sign in cloud hydrate does not resurrect locally removed sold item', async ({ page }) => {
  const localState = makeState({ updatedAt: Date.now() - 60000 });
  localState.sold = [];
  localState.pro.deletedListingKeys = { 'url:facebook:777777777': Date.now() };
  const cloudState = makeState({ updatedAt: Date.now() });
  cloudState.sold = [item({ id: 'sold-cloud', name: 'Removed Sold Shoes', soldPrice: 65, askPrice: 65, platform: 'FB Marketplace', channel: 'FB Marketplace', listingUrl: SOLD_URL, soldAt: Date.now() - 86400000 })];
  cloudState.pro.deletedListingKeys = {};
  const session = { user: { id: 'cloud-user', email: 'cloud@example.com', user_metadata: { display_name: 'Cloud User' } } };
  const script = `
    window.supabase = { createClient: function () { return {
      auth: { onAuthStateChange: function () { return { data: { subscription: { unsubscribe: function () {} } } }; },
        getSession: async function () { return { data: { session: ${JSON.stringify(session)} } }; }, signOut: async function () { return { error: null }; } },
      from: function () { return { select: function () { return this; }, eq: function () { return this; },
        maybeSingle: async function () { return { data: { data: ${JSON.stringify(cloudState)}, updated_at: ${JSON.stringify(new Date().toISOString())} }, error: null }; },
        upsert: async function () { return { error: null }; }, delete: function () { return this; } }; },
      rpc: async function () { return { data: [], error: null }; },
    }; } };
  `;
  await gotoApp(page, { supabaseScript: script, initialStorage: { 'flipscout_user_cloud-user_data': localState } });
  await page.waitForTimeout(1200);
  const saved = await persistedState(page);
  expect(saved.sold.some((e) => e.name === 'Removed Sold Shoes')).toBe(false);
});
