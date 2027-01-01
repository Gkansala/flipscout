const { test, expect } = require('@playwright/test');
const { gotoApp, makeState, openTab, persistedState } = require('./helpers/app');

const ONE_PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=',
  'base64',
);

test.describe('core scan and haul flows', () => {
  test('scan decision shows max pay before tag entry, then Grab saves to Queue', { tag: '@smoke' }, async ({ page }, testInfo) => {
    await gotoApp(page, {
      stateOverrides: { geminiApiKey: '' },
    });

    await expect(page.locator('.tabbar')).toHaveCount(1);
    await expect(page.locator('.tab-btn')).toHaveCount(5);
    await expect(page.locator('.topbar')).toHaveCount(0);

    await page.locator('#heroUploadInput').setInputFiles({
      name: 'regression-item.png',
      mimeType: 'image/png',
      buffer: ONE_PIXEL_PNG,
    });

    await expect(page.locator('#scanPreviewBar')).toBeVisible();
    await page.locator('#manualDrawer > summary').click();
    await page.locator('#scanName').fill('Regression Tennis Racket');
    await page.locator('#scanCategory').selectOption('Sporting Goods');
    await page.locator('#scanCompPrice').fill('120');

    await expect(page.locator('#maxPayPanel')).toBeVisible();
    await expect(page.locator('#maxPayPanel')).toContainText('Local max pay');
    await expect(page.locator('#maxPayPanel')).toContainText('Shipped max pay');
    await expect(page.locator('#scoreTier')).toHaveText('Enter tag price');
    await expect(page.locator('#grabBtn')).toBeVisible();
    await expect(page.locator('#passBtn')).toBeVisible();

    await page.locator('#thriftTagPrice').fill('25');
    await expect(page.locator('#dealScoreCard')).toBeVisible();
    await expect(page.locator('#scoreHeadline')).toContainText('est. net');
    await expect(page.locator('#scoreSub')).toContainText('Tag $25.00');
    await expect(page.locator('#scoreSub')).toContainText('Resale $120');

    if (testInfo.project.name === 'mobile-chromium') await page.locator('#grabBtn').tap();
    else await page.locator('#grabBtn').click();
    await expect(page.locator('#toastMessage')).toContainText('Grabbed');

    await openTab(page, 'queue');
    await expect(page.locator('#queueList')).toContainText('Regression Tennis Racket');

    const saved = await persistedState(page);
    expect(saved.queue[0]).toMatchObject({
      name: 'Regression Tennis Racket',
      boughtFor: 25,
      buyPrice: 25,
      costKnown: true,
      askPrice: 120,
    });
  });

  test('Copy Haul Data copies only selected items as TSV', { tag: '@smoke' }, async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], {
      origin: 'http://localhost:4173',
    });
    await gotoApp(page);

    await page.locator('#modeHaulBtn').click();
    await expect(page.locator('#haulPanel')).toBeVisible();
    await expect(page.locator('#haulStatus')).toContainText('2 haul items');
    await expect(page.locator('#haulStatus')).toContainText('1 selected');

    await page.locator('#copyHaulDataBtn').click();
    await expect(page.locator('#toastMessage')).toContainText('Copied 1 haul item as TSV');

    const clipboard = await page.evaluate(() => navigator.clipboard.readText());
    const lines = clipboard.trim().split('\n');
    expect(lines).toHaveLength(2);
    expect(lines[0].split('\t')).toEqual([
      'Name',
      'Brand',
      'Model',
      'Category',
      'Condition',
      'Size',
      'Tag Cost',
      'Resale Target',
      'Recommended Platform',
      'Routing Confidence',
      'Status',
      'Notes',
    ]);
    expect(lines[1]).toContain('Haul Selected Jacket\tPatagonia\tNano Puff');
    expect(lines[1]).toContain('\t25\t120\t');
    expect(clipboard).not.toContain('Haul Unselected Mug');
  });

  test('Copy Haul Data falls back when async clipboard write rejects', async ({ page }) => {
    await gotoApp(page);
    await page.locator('#modeHaulBtn').click();

    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: () => Promise.reject(new Error('clipboard denied in test')),
        },
      });
      window.__fallbackCopyText = '';
      document.execCommand = (command) => {
        if (command !== 'copy') return false;
        window.__fallbackCopyText = document.activeElement.value;
        return true;
      };
    });

    await page.locator('#copyHaulDataBtn').click();
    await expect(page.locator('#toastMessage')).toContainText('Copied 1 haul item as TSV');
    const fallback = await page.evaluate(() => window.__fallbackCopyText);
    expect(fallback).toContain('Name\tBrand\tModel');
    expect(fallback).toContain('Haul Selected Jacket');
  });

  test('templates can be created and applied to a Queue item', async ({ page }) => {
    await gotoApp(page);
    await openTab(page, 'templates');

    await expect(page.locator('#templateList')).toContainText('Regression template');
    await page.locator('#templateFormDetails > summary').click();
    await page.locator('#templateName').fill('Created in regression');
    await page.locator('#templateCategory').selectOption('Footwear');
    await page.locator('#templateCondition').selectOption('Like New');
    await page.locator('#templatePlatform').selectOption('Depop');
    await page.locator('#templateTargetPrice').fill('77');
    await page.locator('#templateKeywords').fill('created tested clean');
    await page.locator('#templateDescription').fill('Created template description.');
    await page.locator('#saveTemplateBtn').click();

    await expect(page.locator('#templateList')).toContainText('Created in regression');
    await page.locator('#templateApplyItem').selectOption('queue|queue-racket');
    await page
      .locator('[data-template-card]')
      .filter({ hasText: 'Created in regression' })
      .getByRole('button', { name: 'Apply template' })
      .click();
    await expect(page.locator('#toastMessage')).toContainText(
      'Applied Created in regression to Queue Tennis Racket',
    );

    const saved = await persistedState(page);
    expect(saved.queue[0]).toMatchObject({
      category: 'Footwear',
      condition: 'Like New',
      askPrice: 77,
      targetPrice: 77,
      routingOverride: 'Depop',
      description: 'Created template description.',
      keywords: 'created tested clean',
      templateName: 'Created in regression',
    });
    expect(saved.pro.listingTemplates.some((t) => t.name === 'Created in regression')).toBe(true);
  });

  test('empty haul hides dead controls', async ({ page }) => {
    const state = makeState();
    state.pro.haulItems = [];
    await gotoApp(page, { state });

    await page.locator('#modeHaulBtn').click();
    await expect(page.locator('#haulStatus')).toHaveText('No haul items yet.');
    await expect(page.locator('#haulCopyRow')).toBeHidden();
    await expect(page.locator('#haulActionRow')).toBeHidden();
  });
});
