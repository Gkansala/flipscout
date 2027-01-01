const { test, expect } = require('@playwright/test');
const { gotoApp, mockGemini, uploadPng } = require('./helpers/app');

const scanJson = {
  name: 'Canon PowerShot Camera', brand: 'Canon', model: 'PowerShot', size: '', category: 'Electronics',
  condition: 'Good', retailPrice: 399, compPrice: 180, soldLow: 160, soldHigh: 200,
  demand: 'Fast', bulky: false, notes: 'Check lens and battery.',
};

test.describe('AI scan network behavior', () => {
  test('successful Gemini scan fills identity, category, resale, and max pay', { tag: '@smoke' }, async ({ page }) => {
    const calls = await mockGemini(page, { json: scanJson });
    await gotoApp(page);
    await uploadPng(page, '#heroUploadInput', 'camera.png');

    await expect(page.locator('#hybridScanStatus')).toContainText('Identified: Canon PowerShot Camera');
    await expect(page.locator('#scanName')).toHaveValue('Canon PowerShot Camera');
    await expect(page.locator('#scanCategory')).toHaveValue('Electronics');
    await expect(page.locator('#scanCompPrice')).toHaveValue('180');
    await expect(page.locator('#maxPayPanel')).toContainText('Local max pay');
    await expect(page.locator('#maxPayPanel')).toContainText('Shipped max pay');
    expect(calls).toHaveLength(1);
    expect(calls[0].headers['x-goog-api-key']).toBe('TEST_GEMINI_SECRET_DO_NOT_EXPORT');
    expect(JSON.stringify(calls[0].body)).toContain('GENERAL:');
  });

  test('no AI key shows inline key prompt and keeps manual path available', async ({ page }) => {
    await gotoApp(page, { stateOverrides: { geminiApiKey: '' } });
    await uploadPng(page, '#heroUploadInput', 'no-key.png');
    await expect(page.locator('#inlineKeyPrompt')).toBeVisible();
    await expect(page.locator('#inlineKeyPrompt')).toContainText('Turn on 1-tap AI auto-scan');
    await page.locator('#manualDrawer > summary').click();
    await expect(page.locator('#scanName')).toBeVisible();
  });

  test('429 response retries and then succeeds', async ({ page }) => {
    const calls = await mockGemini(page, [
      { status: 429, payload: { error: { message: 'rate limited' } }, headers: { 'retry-after': '0' } },
      { json: scanJson },
    ]);
    await gotoApp(page);
    await uploadPng(page, '#heroUploadInput', 'retry.png');
    await expect(page.locator('#hybridScanStatus')).toContainText('AI scan complete', { timeout: 15000 });
    await expect(page.locator('#scanName')).toHaveValue('Canon PowerShot Camera');
    expect(calls).toHaveLength(2);
  });

  test('5xx retry exhaustion gives clear busy message and keeps photo', async ({ page }) => {
    const calls = await mockGemini(page, { status: 503, payload: { error: { message: 'busy' } } });
    await gotoApp(page);
    await uploadPng(page, '#heroUploadInput', 'busy.png');
    await expect(page.locator('#hybridScanStatus')).toContainText('AI is busy right now', { timeout: 30000 });
    await expect(page.locator('#scanPreviewBar')).toBeVisible();
    expect(calls.length).toBe(4);
  });

  test('malformed AI JSON falls back to manual entry message', async ({ page }) => {
    await mockGemini(page, { payload: { candidates: [{ content: { parts: [{ text: 'not json at all' }] } }] } });
    await gotoApp(page);
    await uploadPng(page, '#heroUploadInput', 'malformed.png');
    await expect(page.locator('#hybridScanStatus')).toBeVisible();
    await expect(page.locator('#scanPreviewBar')).toBeVisible();
    await page.locator('#manualDrawer > summary').click();
    await page.locator('#scanName').fill('Manual After Malformed AI');
    await page.locator('#scanCompPrice').fill('75');
    await expect(page.locator('#maxPayPanel')).toContainText('Local max pay');
  });

  test('empty AI candidate gives empty response guidance', async ({ page }) => {
    await mockGemini(page, { payload: { candidates: [] } });
    await gotoApp(page);
    await uploadPng(page, '#heroUploadInput', 'empty-ai.png');
    await expect(page.locator('#hybridScanStatus')).toContainText('AI scan returned an empty response');
    await expect(page.locator('#scanPreviewBar')).toBeVisible();
  });

  test('invalid AI key status explains key problem', async ({ page }) => {
    await mockGemini(page, { status: 403, payload: { error: { message: 'forbidden' } } });
    await gotoApp(page);
    await uploadPng(page, '#heroUploadInput', 'bad-key.png');
    await expect(page.locator('#hybridScanStatus')).toContainText('Your AI scan key looks invalid');
  });
});
