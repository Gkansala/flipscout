const { test, expect } = require('@playwright/test');
const { gotoApp, openTab } = require('./helpers/app');

test.describe('PWA shell and offline behavior', () => {
  test('visible version matches service worker cache version', { tag: '@smoke' }, async ({ page, request }) => {
    await gotoApp(page, { allowBundledSync: true });

    const visibleVersion = (await page.locator('[data-app-version]').textContent()).trim();
    const swResponse = await request.get('/sw.js');
    expect(swResponse.ok()).toBe(true);
    const swText = await swResponse.text();
    expect(swText).toContain(`flipscout-cache-${visibleVersion}`);
  });

  test('app reloads offline from the service worker with seeded local data', { tag: '@smoke' }, async ({ page, context }) => {
    await gotoApp(page, { allowBundledSync: true });

    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.reload();
    await expect(page.locator('.tabbar')).toBeVisible();
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) {
        await new Promise((resolve) => {
          navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true });
          setTimeout(resolve, 3000);
        });
      }
    });

    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('.tabbar')).toBeVisible();
    await expect(page.locator('#authGate')).not.toHaveClass(/open/);

    await openTab(page, 'queue');
    await expect(page.locator('#queueList')).toContainText('Queue Tennis Racket');
    await context.setOffline(false);
  });

  test('mobile shell has one bottom bar and no horizontal overflow', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile-chromium', 'Mobile-only shell assertion');
    await gotoApp(page);

    await expect(page.locator('.tabbar')).toHaveCount(1);
    await expect(page.locator('.thumb-dock')).toHaveCount(0);
    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      // v46: nav clearance lives in the version footer top margin so the
      // version ends just under the floating nav; body tail stays small.
      versionMarginTop: getComputedStyle(document.querySelector('.app-version')).marginTop,
      bodyPaddingBottom: getComputedStyle(document.body).paddingBottom,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth);
    expect(parseFloat(overflow.versionMarginTop)).toBeGreaterThanOrEqual(78);
    expect(parseFloat(overflow.bodyPaddingBottom)).toBeLessThanOrEqual(24);
  });
});
