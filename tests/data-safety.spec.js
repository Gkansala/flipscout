const { test, expect } = require('@playwright/test');
const fs = require('node:fs/promises');
const { gotoApp, openTab, outboxRows, persistedState } = require('./helpers/app');

test.describe('storage, secrets, and sync outbox', () => {
  test('local save strips raw apiPhoto blobs but keeps local-only settings on device', async ({ page }) => {
    await gotoApp(page);

    // Applying a template is a normal save path and exercises sanitizeForStorage.
    await openTab(page, 'templates');
    await page.locator('#templateApplyItem').selectOption('queue|queue-racket');
    await page.locator('[data-template-apply="tpl-regression"]').click();
    await expect(page.locator('#toastMessage')).toContainText('Applied Regression template');

    const rawLocal = await page.evaluate(() => localStorage.getItem('flipscout_user_guest_data'));
    expect(rawLocal).not.toContain('apiPhoto');
    expect(rawLocal).not.toContain('RAW_API_PHOTO_SECRET');
    expect(rawLocal).toContain('TEST_GEMINI_SECRET_DO_NOT_EXPORT');

    const saved = await persistedState(page);
    expect(saved.queue[0].apiPhoto).toBeUndefined();
    expect(saved.sold[1].apiPhoto).toBeUndefined();
    expect(saved.pro.haulItems[0].apiPhoto).toBeUndefined();
  });

  test('backup export strips Gemini key, sync inbox, and raw apiPhoto data', { tag: '@smoke' }, async ({ page }) => {
    await gotoApp(page);
    await page.locator('.more-top-btn:visible').first().click();
    await page.locator('[data-more-action="settings"]').click();
    await expect(page.locator('#exportBackupBtn')).toBeVisible();

    const downloadPromise = page.waitForEvent('download');
    await page.locator('#exportBackupBtn').click();
    const download = await downloadPromise;
    const path = await download.path();
    const backup = await fs.readFile(path, 'utf8');

    expect(backup).toContain('flipscout.account_backup.v2');
    expect(backup).toContain('Queue Tennis Racket');
    expect(backup).not.toContain('TEST_GEMINI_SECRET_DO_NOT_EXPORT');
    expect(backup).not.toContain('FS-TEST-SYNC-SECRET');
    expect(backup).not.toContain('geminiApiKey');
    expect(backup).not.toContain('syncInbox');
    expect(backup).not.toContain('apiPhoto');
    expect(backup).not.toContain('RAW_API_PHOTO_SECRET');
  });

  test('guest outbox flush clears guest rows and preserves another account row', async ({ page }) => {
    await gotoApp(page);

    await page.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const open = indexedDB.open('flipscout-outbox', 2);
          open.onupgradeneeded = () => {
            const db = open.result;
            if (!db.objectStoreNames.contains('ops')) {
              db.createObjectStore('ops', { keyPath: 'id', autoIncrement: true });
            }
            if (!db.objectStoreNames.contains('apiPhotos')) {
              db.createObjectStore('apiPhotos', { keyPath: 'id' });
            }
          };
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const db = open.result;
            const tx = db.transaction('ops', 'readwrite');
            const store = tx.objectStore('ops');
            store.clear();
            store.add({ type: 'state-save', userId: 'guest', createdAt: Date.now() });
            store.add({ type: 'state-save', userId: 'other-cloud-user', createdAt: Date.now() });
            tx.oncomplete = () => {
              db.close();
              resolve();
            };
            tx.onerror = () => reject(tx.error);
          };
        }),
    );

    await page.evaluate(() => window.dispatchEvent(new Event('focus')));

    await expect
      .poll(async () => (await outboxRows(page)).map((row) => row.userId))
      .toEqual(['other-cloud-user']);
  });

  test('offline save stays queued, then flushes when connection returns', { tag: '@smoke' }, async ({ page, context }) => {
    await gotoApp(page);
    await openTab(page, 'templates');

    await context.setOffline(true);
    await page.locator('#templateApplyItem').selectOption('queue|queue-racket');
    await page.locator('[data-template-apply="tpl-regression"]').click();
    await expect(page.locator('#toastMessage')).toContainText('Applied Regression template');

    await expect
      .poll(async () => (await outboxRows(page)).filter((row) => row.userId === 'guest').length)
      .toBeGreaterThan(0);

    await context.setOffline(false);
    await page.evaluate(() => {
      window.dispatchEvent(new Event('online'));
      window.dispatchEvent(new Event('focus'));
    });

    await expect
      .poll(async () => (await outboxRows(page)).filter((row) => row.userId === 'guest').length)
      .toBe(0);
  });
});
