const { test, expect } = require('@playwright/test');
const { gotoApp, makeState, item, openTab, persistedState } = require('./helpers/app');

function rgb(value) {
  const m = String(value).match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  return m ? m.slice(1).map(Number) : null;
}
async function styleOf(page, selector) {
  return page.locator(selector).first().evaluate(el => {
    const cs = getComputedStyle(el);
    return { bg: cs.backgroundColor, image: cs.backgroundImage, border: cs.borderTopColor, color: cs.color };
  });
}
function expectDarkBlue(style, label, checkBorder = true) {
  const bg = rgb(style.bg), border = rgb(style.border), color = rgb(style.color);
  expect(bg, label + JSON.stringify(style)).not.toBeNull();
  expect(Math.max(...bg), label + ' dark').toBeLessThan(90);
  expect(bg[2], label + ' blue surface').toBeGreaterThan(bg[0] + 8);
  if (checkBorder) expect(border[2], label + ' blue border').toBeGreaterThan(border[0] + 25);
  expect(Math.min(...color), label + ' white text').toBeGreaterThan(210);
}
function expectLightBlue(style, label, checkBorder = true) {
  const bg = rgb(style.bg), border = rgb(style.border), color = rgb(style.color);
  expect(Math.min(...bg), label + ' light').toBeGreaterThan(210);
  expect(bg[2], label + ' blue tint').toBeGreaterThanOrEqual(bg[0]);
  if (checkBorder) expect(border[2], label + ' blue border').toBeGreaterThan(border[0] + 10);
  expect(Math.max(...color), label + ' dark text').toBeLessThan(90);
}

test.describe('v43 whole app blue theme', () => {
  test('dark blue surfaces borders white text every page', async ({ page }) => {
    await gotoApp(page, { initialStorage: { flipscout_theme_v1: 'dark' } });
    await expect(page.locator('[data-app-version]')).toHaveText('v43');
    expectDarkBlue(await styleOf(page, 'body'), 'body', false);
    expectDarkBlue(await styleOf(page, '#heroScanLabel'), 'capture');
    expectDarkBlue(await styleOf(page, '#heroUploadLabel'), 'upload');
    expectDarkBlue(await styleOf(page, '.tabbar'), 'tabbar', false);
    await openTab(page, 'queue');
    expectDarkBlue(await styleOf(page, '.queue-card-front, .card'), 'queue card');
    await openTab(page, 'active');
    expectDarkBlue(await styleOf(page, '.minimal-card'), 'listing card');
    await page.locator('[data-active-id="active-costed"]').click();
    await expect(page.locator('#modalBackdrop')).toHaveClass(/open/);
    expectDarkBlue(await styleOf(page, '.modal-sheet'), 'modal', false);
    await page.locator('#modalBody [data-financial-kind="active"]').click();
    expectDarkBlue(await styleOf(page, '#financialTarget'), 'financial input');
    await page.locator('#financialDoneBtn').click();
    const primary = await page.locator('#modalBody .btn-primary, #modalBody .btn-grab').evaluateAll(els => els.map(el => {
      const cs = getComputedStyle(el); return { bg: cs.backgroundColor, border: cs.borderTopColor, color: cs.color };
    }));
    expect(primary.length).toBeGreaterThan(0);
    primary.forEach((s, i) => expectDarkBlue(s, 'modal primary ' + i));
    await page.locator('#modalCloseBtn').click();
    await openTab(page, 'sold');
    expectDarkBlue(await styleOf(page, '.card, .minimal-card'), 'profit card');
    await page.locator('#moreTabBtn').click();
    expectDarkBlue(await styleOf(page, '.more-sheet, .modal-sheet'), 'more');
    expectDarkBlue(await styleOf(page, '[data-more-action="settings"]'), 'more primary');
  });

  test('light mode is coherent blue tint not plain gray white', async ({ page }) => {
    await gotoApp(page, { initialStorage: { flipscout_theme_v1: 'light' } });
    expectLightBlue(await styleOf(page, 'body'), 'body', false);
    expectLightBlue(await styleOf(page, '#heroUploadLabel'), 'upload');
    expectLightBlue(await styleOf(page, '.tabbar'), 'tabbar', false);
    await openTab(page, 'active');
    expectLightBlue(await styleOf(page, '.minimal-card'), 'listing card');
    await page.locator('[data-active-id="active-costed"]').click();
    expectLightBlue(await styleOf(page, '.modal-sheet'), 'modal', false);
    const primary = await styleOf(page, '#modalBody .btn-grab');
    const bg = rgb(primary.bg), color = rgb(primary.color);
    expect(bg[2]).toBeGreaterThan(bg[0] + 40);
    expect(Math.min(...color)).toBeGreaterThan(240);
  });
});

function bigPhoto(seed) {
  // Valid tiny JPEG header is unnecessary for storage/render src checks; app accepts data image strings.
  return 'data:image/jpeg;base64,' + Buffer.from(String(seed).repeat(Math.ceil(18000 / String(seed).length))).toString('base64');
}
function photoHeavyState() {
  const state = makeState();
  state.queue = [];
  state.active = Array.from({ length: 14 }, (_, i) => item({
    id: 'photo-active-' + i, name: 'Photo Listing ' + i,
    listingUrl: 'https://www.facebook.com/marketplace/item/' + (300000000000000 + i) + '/',
    channel: 'FB Marketplace', platforms: ['FB Marketplace'], photos: [bigPhoto('a' + i + '-')],
  }));
  state.sold = Array.from({ length: 59 }, (_, i) => item({
    id: 'photo-sold-' + i, name: 'Photo Sold ' + i,
    listingUrl: 'https://www.facebook.com/marketplace/item/' + (400000000000000 + i) + '/',
    channel: 'FB Marketplace', platforms: ['FB Marketplace'], soldPrice: 40 + i,
    soldAt: Date.now() - i * 86400000, photos: [bigPhoto('s' + i + '-')],
  }));
  // Duplicate photo payloads in jobs are part of the real quota blowup.
  state.pro.agentJobs = [{ id:'job-photo-dup', type:'inventory_sync', title:'Sync', status:'done', platforms:['FB Marketplace'], payload:{ items: state.active.map(x => ({ id:x.id, photos:x.photos })) }, result:null, createdAt:Date.now(), updatedAt:Date.now() }];
  return state;
}

test.describe('v43 storage migration', () => {
  test('photo heavy account migrates photos to IndexedDB, counts and photos survive reload, no storage toast', async ({ page }) => {
    const heavy = photoHeavyState();
    await gotoApp(page, {
      seedGuest: false,
      initialStorage: {
        flipscout_theme_v1: 'dark',
        flipscout_accounts_v1: [{ id:'u_grayson', displayName:'Grayson', email:'grayson', pinHash:'', createdAt:Date.now() }],
        flipscout_active_user_v1: 'u_grayson',
        flipscout_user_u_grayson_data: heavy,
        // Guest duplicate copy left from transfer; identical records must be cleaned only after account verifies.
        flipscout_user_guest_data: heavy,
      },
    });
    await expect.poll(async () => page.evaluate(() => {
      let total = 0;
      for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); total += k.length + (localStorage.getItem(k) || '').length; }
      return total;
    }), { timeout: 15000 }).toBeLessThan(600000);
    await expect(page.locator('#toastMessage')).not.toContainText('Storage almost full');
    let saved = await persistedState(page);
    expect([saved.active.length, saved.sold.length]).toEqual([14, 59]);
    expect(JSON.stringify(saved)).not.toContain('data:image/jpeg;base64,');
    expect(saved.active[0].photos[0]).toMatch(/^idb-photo:/);
    const guestRaw = await page.evaluate(() => localStorage.getItem('flipscout_user_guest_data') || '');
    expect(guestRaw.length).toBeLessThan(200000);
    expect(guestRaw).not.toContain('data:image/jpeg;base64,');

    await openTab(page, 'active');
    await expect.poll(async () => page.locator('[data-active-id="photo-active-0"] img').getAttribute('src')).toMatch(/^data:image\/jpeg;base64,/);
    await page.locator('[data-active-id="photo-active-0"]').click();
    await expect(page.locator('#modalBackdrop')).toHaveClass(/open/);
    await page.locator('#modalBody [data-financial-kind="active"]').click();
    await page.locator('#financialTarget').fill('51');
    await page.locator('#financialDoneBtn').click();
    await expect(page.locator('#toastMessage')).not.toContainText('Storage almost full');

    await page.reload();
    await expect(page.locator('.tabbar')).toBeVisible();
    await expect.poll(async () => {
      const s = await persistedState(page);
      return [s.active.length, s.sold.length];
    }).toEqual([14, 59]);
    await openTab(page, 'active');
    await expect.poll(async () => page.locator('[data-active-id="photo-active-0"] img').getAttribute('src')).toMatch(/^data:image\/jpeg;base64,/);
    await expect(page.locator('#toastMessage')).not.toContainText('Storage almost full');
  });

  test('guest recovery with photo heavy data preserves 15 and 59 after migration', async ({ page }) => {
    const heavy = photoHeavyState();
    heavy.active.push(item({ id:'photo-active-14', name:'Photo Listing 14', listingUrl:'https://www.facebook.com/marketplace/item/300000000000014/', channel:'FB Marketplace', platforms:['FB Marketplace'], photos:[bigPhoto('a14-')] }));
    const empty = makeState(); empty.queue = []; empty.active = []; empty.sold = [];
    await gotoApp(page, {
      state: heavy,
      initialStorage: {
        flipscout_accounts_v1: [{ id:'u_grayson', displayName:'Grayson', email:'grayson', pinHash:'', createdAt:Date.now() }],
        flipscout_active_user_v1: 'u_grayson',
        flipscout_user_u_grayson_data: empty,
      },
    });
    await expect.poll(async () => {
      const s = await persistedState(page);
      return [s.active.length, s.sold.length];
    }, { timeout: 15000 }).toEqual([15, 59]);
    await expect.poll(async () => page.evaluate(() => (localStorage.getItem('flipscout_user_guest_data') || '').length)).toBeLessThan(200000);
    await expect(page.locator('#toastMessage')).not.toContainText('Storage almost full');
  });
});
