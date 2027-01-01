const { test, expect } = require('@playwright/test');
const { gotoApp, makeState, openSettings: openSettingsViaMore, openTab, persistedState } = require('./helpers/app');

async function openSettings(page) {
  await openSettingsViaMore(page);
  await expect(page.locator('#modalTitle')).toHaveText('Account & Settings');
}

test.describe('auth, guest mode, and settings', () => {
  test('fresh visit shows auth gate and guest entry stays local only', { tag: '@smoke' }, async ({ page }) => {
    await gotoApp(page, { seedGuest: false, expectAuthGate: true });
    await expect(page.locator('#gateGuestBtn')).toHaveText('Try without an account');
    await expect(page.locator('#authGate')).toContainText('Guest data stays on this device until you create an account or sign in');

    await page.locator('#gateGuestBtn').click();
    await expect(page.locator('#authGate')).not.toHaveClass(/open/);
    await page.locator('.more-top-btn:visible').first().click();
    await expect(page.locator('#moreSyncStatus')).toHaveText('Local only');
    await expect(page.locator('#modalBody')).toContainText('Guest');
    await page.locator('#modalCloseBtn').click();
    expect(await page.evaluate(() => localStorage.getItem('flipscout_active_user_v1'))).toBe('guest');
  });

  test('local profile creation from gate preserves guest inventory on this device', async ({ page }) => {
    await gotoApp(page, { seedGuest: false, expectAuthGate: true });
    await page.locator('#gateGuestBtn').click();
    await openSettings(page);
    await page.locator('#signOutBtn').click();
    await expect(page.locator('#authGate')).toHaveClass(/open/);

    await page.locator('#gateTabSignUp').click();
    await page.locator('#gateUpName').fill('Regression User');
    await page.locator('#gateUpEmail').fill('regression@example.com');
    await page.locator('#gateUpPin').fill('123456');
    await page.locator('#gateSignUpForm button[type="submit"]').click();

    await expect(page.locator('#authGate')).not.toHaveClass(/open/);
    await expect(page.locator('#toastMessage')).toContainText('Welcome, Regression User');
    await page.locator('.more-top-btn:visible').first().click();
    await expect(page.locator('#modalBody')).toContainText('Regression User');
    await page.locator('#modalCloseBtn').click();
    const accounts = await page.evaluate(() => JSON.parse(localStorage.getItem('flipscout_accounts_v1') || '[]'));
    expect(accounts).toHaveLength(1);
    expect(accounts[0]).toMatchObject({ displayName: 'Regression User', email: 'regression@example.com' });
    expect(accounts[0].pinHash).toBeTruthy();
    expect(JSON.stringify(accounts)).not.toContain('123456');
  });

  test('sign out returns to gate and local sign in rejects wrong password then accepts correct password', async ({ page }) => {
    await gotoApp(page, { seedGuest: false, expectAuthGate: true });
    await page.locator('#gateUpName').fill('Password User');
    await page.locator('#gateUpEmail').fill('password@example.com');
    await page.locator('#gateUpPin').fill('correct horse');
    await page.locator('#gateSignUpForm button[type="submit"]').click();
    await expect(page.locator('#authGate')).not.toHaveClass(/open/);

    await openSettings(page);
    await page.locator('#signOutBtn').click();
    await expect(page.locator('#authGate')).toHaveClass(/open/);
    await page.locator('#gateTabSignIn').click();
    await page.locator('#gateInEmail').fill('password@example.com');
    await page.locator('#gateInPin').fill('wrong password');
    await page.locator('#gateSignInForm button[type="submit"]').click();
    await expect(page.locator('#gateError')).toContainText('Incorrect password');
    await expect(page.locator('#authGate')).toHaveClass(/open/);

    await page.locator('#gateInPin').fill('correct horse');
    await page.locator('#gateSignInForm button[type="submit"]').click();
    await expect(page.locator('#authGate')).not.toHaveClass(/open/);
    await expect(page.locator('#toastMessage')).toContainText('Welcome back, Password User');
  });

  test('settings save pickup area and Gemini key locally', async ({ page }) => {
    await gotoApp(page, { stateOverrides: { geminiApiKey: '', pickupArea: '' } });
    await openSettings(page);
    await page.locator('#setPickup').fill('Downtown Bend public meetup');
    await page.locator('#setGeminiKey').fill('LOCAL_TEST_KEY_123');
    await page.locator('#setGeminiModel').selectOption('gemini-3.5-flash');
    await page.locator('#saveSettingsBtn').click();
    await expect(page.locator('#toastMessage')).toContainText('Settings saved for Guest');

    const saved = await persistedState(page);
    expect(saved.pickupArea).toBe('Downtown Bend public meetup');
    expect(saved.geminiApiKey).toBe('LOCAL_TEST_KEY_123');
    expect(saved.geminiModel).toBe('gemini-3.5-flash');
  });

  test('invalid backup import leaves current inventory untouched', async ({ page }) => {
    await gotoApp(page);
    page.once('dialog', (dialog) => dialog.accept());
    await openSettings(page);
    await page.locator('#importBackupInput').setInputFiles({
      name: 'broken-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{not valid json'),
    });
    await expect(page.locator('#toastMessage')).toContainText('Import failed: invalid backup JSON');
    const saved = await persistedState(page);
    expect(saved.queue.map((item) => item.id)).toEqual(['queue-racket']);
    expect(saved.active).toHaveLength(2);
  });

  test('valid backup import replaces inventory but preserves local Gemini key', async ({ page }) => {
    await gotoApp(page);
    const backupState = makeState({ geminiApiKey: 'BACKUP_KEY_SHOULD_NOT_WIN', pickupArea: 'Imported pickup' });
    backupState.queue = [{ ...backupState.queue[0], id: 'imported-queue', name: 'Imported Backup Item' }];
    backupState.active = [];
    backupState.sold = [];
    page.once('dialog', (dialog) => dialog.accept());
    await openSettings(page);
    await page.locator('#importBackupInput').setInputFiles({
      name: 'flipscout-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ schema: 'flipscout.account_backup.v2', data: backupState })),
    });
    await expect(page.locator('#toastMessage')).toContainText('Imported backup into Guest');

    const saved = await persistedState(page);
    expect(saved.queue.map((item) => item.name)).toEqual(['Imported Backup Item']);
    expect(saved.pickupArea).toBe('Imported pickup');
    expect(saved.geminiApiKey).toBe('TEST_GEMINI_SECRET_DO_NOT_EXPORT');
  });

  test('clear inventory removes queue listings and sold but keeps settings', async ({ page }) => {
    await gotoApp(page);
    await openSettings(page);
    await page.locator('#clearDemoBtn').click();
    await expect(page.locator('#toastMessage')).toContainText('Cleared data for Guest');

    const saved = await persistedState(page);
    expect(saved.queue).toEqual([]);
    expect(saved.active).toEqual([]);
    expect(saved.sold).toEqual([]);
    expect(saved.pickupArea).toBe('SE Bend (near Reed Market)');
    await openTab(page, 'queue');
    await expect(page.locator('#queueList')).toContainText('Nothing to post yet');
  });
});
