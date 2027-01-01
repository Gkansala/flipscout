const { test, expect } = require('@playwright/test');
const { gotoApp, openTab } = require('./helpers/app');
const { rgb, styleOf, expectNeutral } = require('./helpers/style');

function expectLight(style, label) {
  expectNeutral(style, label);
  expect(Math.min(...rgb(style.bg)), label + ' light').toBeGreaterThan(225);
  expect(Math.max(...rgb(style.color)), label + ' black text').toBeLessThan(45);
}
function expectDark(style, label) {
  expectNeutral(style, label);
  expect(Math.max(...rgb(style.bg)), label + ' dark').toBeLessThan(55);
  expect(Math.min(...rgb(style.color)), label + ' white text').toBeGreaterThan(225);
}

test.describe('v47 neutral clean room theme (shipped v44)', () => {
  test('light off white gray black pill controls floating nav photo first cards', async ({ page }) => {
    test.skip(page.viewportSize().width > 500, 'phone geometry');
    await gotoApp(page, { initialStorage: { flipscout_theme_v1: 'light' } });
    await expect(page.locator('[data-app-version]')).toHaveText('v52');
    expectLight(await styleOf(page, 'body'), 'body');
    const capture = await styleOf(page, '#heroScanLabel');
    expectNeutral(capture, 'capture');
    expect(Math.min(...rgb(capture.bg))).toBeGreaterThan(225);
    expect(Math.max(...rgb(capture.color))).toBeLessThan(45);
    expect(capture.radius).toBeGreaterThanOrEqual(18);
    for (const selector of ['#heroUploadLabel', '#barcodeQuickBtn', '.scan-mode-actions .mode-btn.active']) {
      const s = await styleOf(page, selector);
      expectNeutral(s, selector);
      expect(s.radius, selector + ' pill').toBeGreaterThanOrEqual(28);
    }
    const activeMode = await styleOf(page, '.scan-mode-actions .mode-btn.active');
    expect(Math.min(...rgb(activeMode.bg))).toBeGreaterThan(215);
    expect(Math.max(...rgb(activeMode.bg))).toBeLessThan(245);

    const nav = await styleOf(page, '.tabbar');
    expectNeutral(nav, 'nav');
    expect(nav.box.left).toBeGreaterThanOrEqual(10);
    expect(page.viewportSize().width - nav.box.right).toBeGreaterThanOrEqual(10);
    expect(page.viewportSize().height - nav.box.bottom).toBeGreaterThanOrEqual(8);
    expect(nav.radius).toBeGreaterThanOrEqual(28);
    const activeTab = await styleOf(page, '.tab-btn.active');
    expectNeutral(activeTab, 'active tab');
    expect(Math.min(...rgb(activeTab.bg))).toBeGreaterThan(215);
    expect(Math.max(...rgb(activeTab.bg))).toBeLessThan(245);
    expect(activeTab.radius).toBeGreaterThanOrEqual(24);

    await openTab(page, 'active');
    const card = await styleOf(page, '.minimal-card');
    expectLight(card, 'listing card');
    expect(card.borderWidth).toBeLessThanOrEqual(1);
    const thumb = await page.locator('.minimal-card .minimal-thumb').first().evaluate(el => {
      const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
      return { width: r.width, height: r.height, radius: parseFloat(cs.borderTopLeftRadius) };
    });
    expect(thumb.width).toBeGreaterThanOrEqual(76);
    expect(thumb.height).toBeGreaterThanOrEqual(76);
    expect(thumb.radius).toBeGreaterThanOrEqual(14);
    const search = await styleOf(page, '.compact-toolbar .input');
    expect(search.radius).toBeGreaterThanOrEqual(22);
    await page.locator('[data-active-id="active-costed"]').click();
    expectLight(await styleOf(page, '.modal-sheet'), 'modal');
    const primary = await styleOf(page, '#modalBody .btn-grab');
    expectNeutral(primary, 'primary');
    expect(Math.max(...rgb(primary.bg))).toBeLessThan(35);
    expect(Math.min(...rgb(primary.color))).toBeGreaterThan(245);
    expect(primary.radius).toBeGreaterThanOrEqual(24);
  });

  test('dark neutral black gray white no dark blue every page', async ({ page }) => {
    await gotoApp(page, { initialStorage: { flipscout_theme_v1: 'dark' } });
    await expect(page.locator('[data-app-version]')).toHaveText('v52');
    expectDark(await styleOf(page, 'body'), 'body');
    expectDark(await styleOf(page, '#heroScanLabel'), 'capture');
    expectDark(await styleOf(page, '#heroUploadLabel'), 'upload');
    expectDark(await styleOf(page, '#barcodeQuickBtn'), 'barcode');
    expectDark(await styleOf(page, '.tabbar'), 'nav');
    const activeTab = await styleOf(page, '.tab-btn.active');
    expectNeutral(activeTab, 'active tab');
    expect(Math.min(...rgb(activeTab.bg))).toBeGreaterThan(32);
    expect(Math.max(...rgb(activeTab.bg))).toBeLessThan(72);
    await openTab(page, 'queue');
    expectDark(await styleOf(page, '.queue-card-front, .card'), 'queue');
    await openTab(page, 'active');
    expectDark(await styleOf(page, '.minimal-card'), 'listings');
    await page.locator('[data-active-id="active-costed"]').click();
    expectDark(await styleOf(page, '.modal-sheet'), 'modal');
    const primary = await styleOf(page, '#modalBody .btn-grab');
    expectNeutral(primary, 'primary');
    expect(Math.min(...rgb(primary.bg))).toBeGreaterThan(235);
    expect(Math.max(...rgb(primary.color))).toBeLessThan(35);
    await page.locator('#modalCloseBtn').click();
    await openTab(page, 'sold');
    expectDark(await styleOf(page, '.card, .minimal-card'), 'profit');
    await page.locator('.more-top-btn:visible').first().click();
    expectDark(await styleOf(page, '.more-sheet, .modal-sheet'), 'more');
  });

  test('capture modes remain uniform above floating nav', async ({ page }) => {
    test.skip(page.viewportSize().width > 500, 'phone geometry');
    await gotoApp(page, { initialStorage: { flipscout_theme_v1: 'light' } });
    const modes = [
      ['#modeThriftBtn', '#heroScanLabel', '#heroUploadLabel', '#barcodeQuickBtn'],
      ['#modeShelfBtn', '#shelfPanel .shelf-take', '#shelfPanel .shelf-upload', '#shelfBarcodeBtn'],
      ['#modeHaulBtn', '#haulPanel .shelf-take', '#haulPanel .shelf-upload', '#haulBarcodeBtn'],
      ['#modeClosetBtn', '#heroScanLabel', '#heroUploadLabel', '#barcodeQuickBtn'],
    ];
    const boxes = [];
    for (const [mode, primary, upload, barcode] of modes) {
      await page.locator(mode).click();
      const measured = await page.evaluate(({ primary, upload, barcode }) => {
        const box = s => { const r = document.querySelector(s).getBoundingClientRect(); return { top:r.top,bottom:r.bottom,left:r.left,right:r.right,width:r.width,height:r.height }; };
        return { primary:box(primary), upload:box(upload), barcode:box(barcode), nav:box('.tabbar'), scrollW:document.documentElement.scrollWidth, w:innerWidth };
      }, { primary, upload, barcode });
      expect(measured.scrollW).toBeLessThanOrEqual(measured.w + 1);
      expect(measured.upload.bottom).toBeLessThanOrEqual(measured.nav.top + 1);
      expect(measured.barcode.bottom).toBeLessThanOrEqual(measured.nav.top + 1);
      boxes.push(measured);
    }
    for (const m of boxes.slice(1)) {
      for (const part of ['primary','upload','barcode']) {
        for (const key of ['top','bottom','left','right','width','height']) {
          expect(Math.abs(m[part][key] - boxes[0][part][key])).toBeLessThanOrEqual(1);
        }
      }
    }
  });
});
