const { test, expect } = require('@playwright/test');
const { gotoApp } = require('./helpers/app');

const MODES = [
  ['Item', '#modeThriftBtn', '#heroScanLabel', '#heroUploadLabel', '#barcodeQuickBtn'],
  ['Shelf', '#modeShelfBtn', '#shelfPanel .shelf-take', '#shelfPanel .shelf-upload', '#shelfBarcodeBtn'],
  ['Haul', '#modeHaulBtn', '#haulPanel .shelf-take', '#haulPanel .shelf-upload', '#haulBarcodeBtn'],
  ['Closet', '#modeClosetBtn', '#heroScanLabel', '#heroUploadLabel', '#barcodeQuickBtn'],
];

async function simulateSafeAreas(page, top, bottom) {
  await page.addStyleTag({ content: `:root{--safe-top:${top}px!important;--safe-bottom:${bottom}px!important}` });
  await page.evaluate(() => window.scrollTo(0, 0));
}

async function measure(page, primary, upload, barcode) {
  return page.evaluate(({ primary, upload, barcode }) => {
    const box = s => {
      const r = document.querySelector(s).getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height };
    };
    return {
      primary: box(primary), upload: box(upload), barcode: box(barcode),
      nav: box('.tabbar'), version: box('.app-version'),
      scrollY: window.scrollY, innerHeight: window.innerHeight,
      docHeight: document.documentElement.scrollHeight,
    };
  }, { primary, upload, barcode });
}

test.describe('v46 capture fits viewport', () => {
  for (const theme of ['dark', 'light']) {
    test(`upload and barcode fully above floating nav on load, all modes uniform, ${theme}`, async ({ page }) => {
      test.skip(page.viewportSize().width > 500, 'phone geometry');
      await gotoApp(page, { initialStorage: { flipscout_theme_v1: theme } });
      await expect(page.locator('[data-app-version]')).toHaveText('v46');
      // iPhone with Dynamic Island / home indicator safe areas.
      await simulateSafeAreas(page, 59, 34);
      const boxes = [];
      for (const [name, modeBtn, primary, upload, barcode] of MODES) {
        await page.locator(modeBtn).click();
        await page.evaluate(() => window.scrollTo(0, 0));
        const m = await measure(page, primary, upload, barcode);
        expect(m.scrollY, name + ' no scroll on load').toBe(0);
        expect(m.upload.bottom, name + ' upload above nav').toBeLessThanOrEqual(m.nav.top - 6);
        expect(m.barcode.bottom, name + ' barcode above nav').toBeLessThanOrEqual(m.nav.top - 6);
        expect(m.nav.top - m.upload.bottom, name + ' upload close above nav').toBeLessThanOrEqual(24);
        expect(m.upload.top, name + ' upload visible').toBeGreaterThanOrEqual(0);
        boxes.push(m);
      }
      for (const m of boxes.slice(1)) {
        for (const part of ['primary', 'upload', 'barcode']) {
          for (const key of ['top', 'bottom', 'left', 'right', 'width', 'height']) {
            expect(Math.abs(m[part][key] - boxes[0][part][key]), part + ' ' + key).toBeLessThanOrEqual(1);
          }
        }
      }
    });
  }

  test('fits shorter and taller iPhone heights with safe areas', async ({ page }) => {
    test.skip(page.viewportSize().width > 500, 'phone geometry');
    await gotoApp(page, { initialStorage: { flipscout_theme_v1: 'dark' } });
    const heights = [
      { width: 375, height: 667, top: 20, bottom: 0 },
      { width: 390, height: 844, top: 47, bottom: 34 },
      { width: 393, height: 852, top: 59, bottom: 34 },
      { width: 430, height: 932, top: 59, bottom: 34 },
    ];
    for (const h of heights) {
      await page.setViewportSize({ width: h.width, height: h.height });
      await simulateSafeAreas(page, h.top, h.bottom);
      const m = await measure(page, '#heroScanLabel', '#heroUploadLabel', '#barcodeQuickBtn');
      expect(m.upload.bottom, h.height + ' upload above nav').toBeLessThanOrEqual(m.nav.top - 6);
      expect(m.barcode.bottom, h.height + ' barcode above nav').toBeLessThanOrEqual(m.nav.top - 6);
      expect(m.nav.top - m.upload.bottom, h.height + ' gap').toBeLessThanOrEqual(24);
      expect(m.primary.height, h.height + ' primary usable').toBeGreaterThanOrEqual(140);
    }
  });

  test('page end version fits just under floating nav at max scroll', async ({ page }) => {
    test.skip(page.viewportSize().width > 500, 'phone geometry');
    await gotoApp(page, { initialStorage: { flipscout_theme_v1: 'dark' } });
    await simulateSafeAreas(page, 59, 34);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(150);
    const m = await measure(page, '#heroScanLabel', '#heroUploadLabel', '#barcodeQuickBtn');
    expect(m.version.top, 'version below nav').toBeGreaterThanOrEqual(m.nav.bottom + 2);
    expect(m.version.bottom, 'version inside viewport').toBeLessThanOrEqual(m.innerHeight - 4);
    expect(m.innerHeight - m.version.bottom, 'no blank tail after version').toBeLessThanOrEqual(24);
    // Scrolling to the end is a short nudge, not a long blank page.
    expect(m.scrollY, 'short scroll to page end').toBeLessThanOrEqual(160);
  });
});
