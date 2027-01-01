const { test, expect } = require('@playwright/test');
const { gotoApp, makeState, item, openSettings, persistedState } = require('./helpers/app');

function rgb(value) {
  const match = String(value).match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  return match ? match.slice(1).map(Number) : null;
}

function expectDarkBlueCard(style) {
  const bg = rgb(style.backgroundColor);
  const border = rgb(style.borderColor);
  const text = rgb(style.color);
  expect(bg, JSON.stringify(style)).not.toBeNull();
  expect(Math.max(...bg)).toBeLessThan(80);
  expect(bg[2]).toBeGreaterThan(bg[0]);
  expect(border[2]).toBeGreaterThan(180);
  expect(border[2]).toBeGreaterThan(border[0] + 80);
  expect(text).toEqual([255, 255, 255]);
  expect(style.borderStyle).toBe('solid');
  expect(parseFloat(style.borderWidth)).toBeGreaterThanOrEqual(1);
  expect(style.iconColor).toBe('rgb(255, 255, 255)');
}

async function captureStyle(page, selector) {
  return page.locator(selector).evaluate(el => {
    const cs = getComputedStyle(el);
    const icon = el.querySelector('svg');
    const r = el.getBoundingClientRect();
    return {
      backgroundColor: cs.backgroundColor,
      backgroundImage: cs.backgroundImage,
      borderColor: cs.borderColor,
      borderStyle: cs.borderStyle,
      borderWidth: cs.borderTopWidth,
      color: cs.color,
      iconColor: icon ? getComputedStyle(icon).color : null,
      width: r.width,
      height: r.height,
      left: r.left,
      top: r.top,
    };
  });
}

test.describe('v42 dark capture card', () => {
  test('dark Take photo is dark blue card with blue border white icon text', async ({ page }) => {
    await gotoApp(page, { initialStorage: { flipscout_theme_v1: 'dark' } });
    await expect(page.locator('[data-app-version]')).toHaveText('v42');
    expectDarkBlueCard(await captureStyle(page, '#heroScanLabel'));

    await page.locator('#modeClosetBtn').click();
    expectDarkBlueCard(await captureStyle(page, '#heroScanLabel'));

    await page.locator('#modeShelfBtn').click();
    await expect(page.locator('#shelfPanel .shelf-take')).toContainText('Take photo');
    expectDarkBlueCard(await captureStyle(page, '#shelfPanel .shelf-take'));

    await page.locator('#modeHaulBtn').click();
    await expect(page.locator('#haulPanel .shelf-take')).toContainText('Take photo');
    expectDarkBlueCard(await captureStyle(page, '#haulPanel .shelf-take'));
  });

  test('light capture and layout size stay unchanged', async ({ page }) => {
    test.skip(page.viewportSize().width > 500, 'phone geometry');
    await gotoApp(page, { initialStorage: { flipscout_theme_v1: 'dark' } });
    const dark = await captureStyle(page, '#heroScanLabel');
    await page.evaluate(() => localStorage.setItem('flipscout_theme_v1', 'light'));
    await page.reload();
    await page.waitForSelector('#heroScanLabel');
    const light = await captureStyle(page, '#heroScanLabel');
    expect(Math.abs(light.width - dark.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(light.height - dark.height)).toBeLessThanOrEqual(1);
    expect(Math.abs(light.left - dark.left)).toBeLessThanOrEqual(1);
    expect(Math.abs(light.top - dark.top)).toBeLessThanOrEqual(1);
    expect(rgb(light.borderColor)[2]).toBeLessThan(80);
  });

  for (const theme of ['dark', 'light']) {
    test(`all four capture modes are truly uniform in ${theme}`, async ({ page }) => {
      test.skip(page.viewportSize().width > 500, 'phone geometry');
      await gotoApp(page, { initialStorage: { flipscout_theme_v1: theme } });
      const modes = [
        ['Item', '#modeThriftBtn', '#heroScanLabel', '#thriftNext', '#heroUploadLabel', '#barcodeQuickBtn'],
        ['Shelf', '#modeShelfBtn', '#shelfPanel .shelf-take', '#shelfNext', '#shelfPanel .shelf-upload', '#shelfBarcodeBtn'],
        ['Haul', '#modeHaulBtn', '#haulPanel .shelf-take', '#haulNext', '#haulPanel .shelf-upload', '#haulBarcodeBtn'],
        ['Closet', '#modeClosetBtn', '#heroScanLabel', '#thriftNext', '#heroUploadLabel', '#barcodeQuickBtn'],
      ];
      const measured = [];
      for (const [name, modeBtn, primary, next, upload, barcode] of modes) {
        await page.locator(modeBtn).click();
        await expect(page.locator(primary)).toBeVisible();
        await expect(page.locator(primary)).toContainText('Take photo');
        await expect(page.locator(upload)).toContainText('Upload');
        await expect(page.locator(barcode)).toContainText('Barcode');
        const m = await page.evaluate(({ primary, next, upload, barcode }) => {
          const box = el => { const r = el.getBoundingClientRect(); return { top:r.top, bottom:r.bottom, left:r.left, right:r.right, width:r.width, height:r.height }; };
          const part = selector => {
            const el = document.querySelector(selector);
            const icon = el.querySelector('svg');
            const title = el.querySelector('.capture-title') || el.querySelector('span');
            const cs = getComputedStyle(title);
            return { ...box(el), icon: icon ? box(icon) : null, title: title ? box(title) : null,
              fontSize: cs.fontSize, fontWeight: cs.fontWeight, lineHeight: cs.lineHeight,
              gap: icon && title ? box(title).top - box(icon).bottom : null, text: el.textContent.trim().replace(/\s+/g, ' ') };
          };
          return { primary: part(primary), next: part(next), upload: part(upload), barcode: part(barcode),
            tabs: box(document.querySelector('.tabbar')), scrollW: document.documentElement.scrollWidth, w: innerWidth };
        }, { primary, next, upload, barcode });
        expect(m.scrollW, name).toBeLessThanOrEqual(m.w + 1);
        expect(m.upload.bottom, name).toBeLessThanOrEqual(m.tabs.top + 1);
        expect(m.barcode.bottom, name).toBeLessThanOrEqual(m.tabs.top + 1);
        expect(m.tabs.top - m.upload.bottom, name).toBeGreaterThanOrEqual(0);
        expect(m.tabs.top - m.upload.bottom, name).toBeLessThanOrEqual(24);
        measured.push([name, m]);
      }
      const base = measured[0][1];
      for (const [name, m] of measured.slice(1)) {
        for (const partName of ['primary', 'next', 'upload', 'barcode']) {
          for (const key of ['top', 'bottom', 'left', 'right', 'width', 'height']) {
            expect(Math.abs(m[partName][key] - base[partName][key]), `${name} ${partName} ${key}`).toBeLessThanOrEqual(1);
          }
          expect(m[partName].fontSize, `${name} ${partName} font`).toBe(base[partName].fontSize);
          expect(m[partName].fontWeight, `${name} ${partName} weight`).toBe(base[partName].fontWeight);
          if (base[partName].icon) {
            expect(m[partName].icon, `${name} ${partName} icon`).not.toBeNull();
            expect(Math.abs(m[partName].icon.width - base[partName].icon.width), `${name} ${partName} icon width`).toBeLessThanOrEqual(1);
            expect(Math.abs(m[partName].icon.height - base[partName].icon.height), `${name} ${partName} icon height`).toBeLessThanOrEqual(1);
            expect(Math.abs(m[partName].icon.left - base[partName].icon.left), `${name} ${partName} icon left`).toBeLessThanOrEqual(1);
            expect(Math.abs(m[partName].icon.top - base[partName].icon.top), `${name} ${partName} icon top`).toBeLessThanOrEqual(1);
          }
        }
        expect(Math.abs(m.primary.gap - base.primary.gap), `${name} primary gap`).toBeLessThanOrEqual(1);
        expect(m.primary.text).toBe(base.primary.text);
        expect(m.upload.text).toBe(base.upload.text);
        expect(m.barcode.text).toBe(base.barcode.text);
        expect(m.next.text).toBe(base.next.text);
      }
    });
  }
});

function graysonGuestState() {
  const state = makeState();
  state.queue = [];
  state.active = Array.from({ length: 15 }, (_, i) => item({
    id: `grayson-active-${i}`, name: `Grayson Listing ${i + 1}`,
    listingUrl: `https://www.facebook.com/marketplace/item/${100000000000000 + i}/`,
    channel: 'FB Marketplace', platforms: ['FB Marketplace'],
  }));
  state.sold = Array.from({ length: 59 }, (_, i) => item({
    id: `grayson-sold-${i}`, name: `Grayson Sold ${i + 1}`,
    listingUrl: `https://www.facebook.com/marketplace/item/${200000000000000 + i}/`,
    channel: 'FB Marketplace', platforms: ['FB Marketplace'], soldPrice: 50 + i, soldAt: Date.now() - i * 86400000,
  }));
  return state;
}

test.describe('v42 guest data recovery', () => {
  test('creating local Grayson account moves 15 listings and 59 sold', async ({ page }) => {
    await gotoApp(page, { state: graysonGuestState() });
    await openSettings(page);
    await expect(page.locator('#modalBody')).toContainText('15 listings');
    await expect(page.locator('#modalBody')).toContainText('59 sold');
    await page.locator('#toggleCreateAcctBtn').click();
    await page.locator('#newAcctName').fill('Grayson');
    await page.locator('#newAcctEmail').fill('grayson');
    await page.locator('#createAcctConfirmBtn').click();
    await expect.poll(async () => {
      const saved = await persistedState(page);
      return [saved.active.length, saved.sold.length];
    }).toEqual([15, 59]);
    const guest = await page.evaluate(() => JSON.parse(localStorage.getItem('flipscout_user_guest_data') || '{}'));
    expect(guest.active || []).toHaveLength(0);
    expect(guest.sold || []).toHaveLength(0);
    expect(guest.pro.migratedToAccountId).toBeTruthy();
  });

  test('next load auto recovers guest 15 listings and 59 sold into empty Grayson account', async ({ page }) => {
    const empty = makeState(); empty.queue = []; empty.active = []; empty.sold = [];
    await gotoApp(page, {
      state: graysonGuestState(),
      initialStorage: {
        flipscout_accounts_v1: [{ id: 'u_grayson', displayName: 'Grayson', email: 'grayson', pinHash: '', createdAt: Date.now() }],
        flipscout_active_user_v1: 'u_grayson',
        flipscout_user_u_grayson_data: empty,
      },
    });
    await expect.poll(async () => {
      const saved = await persistedState(page);
      return [saved.active.length, saved.sold.length];
    }).toEqual([15, 59]);
    await expect(page.locator('#toastMessage')).toContainText(/recovered|moved/i);
    const guest = await page.evaluate(() => JSON.parse(localStorage.getItem('flipscout_user_guest_data') || '{}'));
    expect(guest.active || []).toHaveLength(0);
    expect(guest.sold || []).toHaveLength(0);
    expect(guest.pro.migratedToAccountId).toBe('u_grayson');
  });
});

test.describe('v42 account polish', () => {
  test('new user default is System Default and label is clear', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await gotoApp(page);
    expect(await page.evaluate(() => document.documentElement.dataset.themePref)).toBe('system');
    await page.locator('#moreTabBtn').click();
    await expect(page.locator('[data-theme-choice="system"]')).toHaveText('System Default');
    await expect(page.locator('[data-theme-choice="system"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.appearance-row')).toContainText('System Default');
  });

  test('guest data will move card appears once', async ({ page }) => {
    await gotoApp(page, { state: graysonGuestState() });
    await openSettings(page);
    await expect(page.locator('#modalBody .alert-title', { hasText: 'Guest data will move' })).toHaveCount(1);
  });

  test('all account password fields allow letters and symbols', async ({ page }) => {
    await gotoApp(page);
    await openSettings(page);
    const fields = await page.evaluate(() => ['gateInPin','gateUpPin','pinPromptInput','newAcctPin','signInPin'].map(id => {
      const el = document.getElementById(id);
      return { id, type: el.type, inputmode: el.getAttribute('inputmode'), autocomplete: el.getAttribute('autocomplete'), pattern: el.getAttribute('pattern') };
    }));
    expect(fields).toEqual([
      { id:'gateInPin', type:'password', inputmode:null, autocomplete:'current-password', pattern:null },
      { id:'gateUpPin', type:'password', inputmode:null, autocomplete:'new-password', pattern:null },
      { id:'pinPromptInput', type:'password', inputmode:null, autocomplete:'current-password', pattern:null },
      { id:'newAcctPin', type:'password', inputmode:null, autocomplete:'new-password', pattern:null },
      { id:'signInPin', type:'password', inputmode:null, autocomplete:'current-password', pattern:null },
    ]);
    await page.locator('#toggleCreateAcctBtn').click();
    await page.locator('#newAcctPin').fill('Abc!234');
    await expect(page.locator('#newAcctPin')).toHaveValue('Abc!234');
  });
});
