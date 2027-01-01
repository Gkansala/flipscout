const { test, expect } = require('@playwright/test');
const { gotoApp, makeState, mockGemini, persistedState } = require('./helpers/app');

function largeSvg(width = 2400, height = 1200) {
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="#334155"/><circle cx="1200" cy="600" r="420" fill="#f5f5f7"/><text x="1200" y="620" font-size="120" text-anchor="middle">Jacket</text></svg>`,
  );
}

const scanJson = {
  name: 'Patagonia Nano Puff Jacket',
  brand: 'Patagonia',
  model: 'Nano Puff',
  size: 'Large',
  category: 'Apparel & Outerwear',
  condition: 'Good',
  retailPrice: 229,
  compPrice: 120,
  soldLow: 100,
  soldHigh: 140,
  demand: 'Fast',
  bulky: false,
  confidence: 0.92,
  notes: 'Clean shell',
};

test.describe('AI usage savings', () => {
  test('AI payload caps image size, uses short structured prompt, and stores smaller thumbnail', { tag: '@smoke' }, async ({ page }) => {
    const calls = await mockGemini(page, { json: scanJson });
    await gotoApp(page);
    await page.locator('#heroUploadInput').setInputFiles({
      name: 'large-jacket.svg',
      mimeType: 'image/svg+xml',
      buffer: largeSvg(),
    });

    await expect(page.locator('#scanPreviewTitle')).toContainText('Patagonia Nano Puff Jacket');
    expect(calls).toHaveLength(1);
    const body = calls[0].body;
    const prompt = body.contents[0].parts[0].text;
    const imageData = body.contents[0].parts[1].inline_data.data;
    expect(prompt.length).toBeLessThan(1100);
    expect(prompt).toContain('ONLY JSON');
    expect(prompt).toContain('"confidence"');
    expect(imageData.length).toBeLessThan(900000);

    const dims = await page.evaluate(async (b64) => {
      const img = new Image();
      img.src = `data:image/jpeg;base64,${b64}`;
      await img.decode();
      return { width: img.naturalWidth, height: img.naturalHeight };
    }, imageData);
    expect(Math.max(dims.width, dims.height)).toBeLessThanOrEqual(1280);

    await page.locator('#thriftTagPrice').fill('25');
    await page.locator('#grabBtn').click();
    const saved = await persistedState(page);
    const photoRef = saved.queue[0].photos[0];
    expect(photoRef).toMatch(/^idb-photo:/);
    const photo = await page.evaluate(async (ref) => new Promise((resolve, reject) => {
      const open = indexedDB.open('flipscout-outbox', 2);
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const req = open.result.transaction('apiPhotos', 'readonly').objectStore('apiPhotos').get('photo:' + ref);
        req.onerror = () => reject(req.error);
        req.onsuccess = () => resolve(req.result && req.result.dataUrl);
      };
    }), photoRef);
    expect(photo.length).toBeLessThan(220000);
    const thumbDims = await page.evaluate(async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      return { width: img.naturalWidth, height: img.naturalHeight };
    }, photo);
    expect(Math.max(thumbDims.width, thumbDims.height)).toBeLessThanOrEqual(480);
  });

  test('identical photo scan hits cache and duplicate analyze taps do not duplicate calls', async ({ page }) => {
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    const calls = await mockGemini(page, async (route) => {
      await gate;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(scanJson) }] } }] }),
      });
    });
    await gotoApp(page);
    const file = { name: 'same-jacket.svg', mimeType: 'image/svg+xml', buffer: largeSvg(1200, 900) };
    await page.locator('#heroUploadInput').setInputFiles(file);
    await expect(page.locator('#scanLoadingBox')).toBeVisible();
    await page.evaluate(() => {
      document.getElementById('analyzeGeminiBtn').click();
      document.getElementById('analyzeGeminiBtn').click();
    });
    release();
    await expect(page.locator('#scanPreviewTitle')).toContainText('Patagonia Nano Puff Jacket');
    expect(calls).toHaveLength(1);

    await page.locator('#heroUploadInput').setInputFiles(file);
    await expect(page.locator('#hybridScanStatus')).toContainText('Cached scan');
    expect(calls).toHaveLength(1);
    const saved = await persistedState(page);
    expect(Object.keys(saved.pro.compCache).some((key) => key.startsWith('scan:'))).toBe(true);
  });

  test('barcode cache applies full scan result without an AI call', async ({ page }) => {
    const calls = await mockGemini(page, { json: scanJson });
    const state = makeState();
    state.pro.compCache = {
      'barcode:012345678905': {
        savedAt: Date.now(),
        name: scanJson.name,
        data: scanJson,
        comps: [{ source: 'eBay sold', date: '2026-12-20', price: 118, shipping: 0, condition: 'Good', url: '' }],
      },
    };
    await gotoApp(page, { state });
    await page.locator('#barcodeQuickBtn').click();
    await page.locator('#barcodeValue').fill('012345678905');
    await page.locator('#applyCodeBtn').click();
    await expect(page.locator('#scanName')).toHaveValue(scanJson.name);
    await expect(page.locator('#scanCompPrice')).toHaveValue('120');
    await expect(page.locator('#toastMessage')).toContainText('Cached barcode');
    expect(calls).toHaveLength(0);
  });

  test('cheap model runs first and low confidence escalates only when model config allows', async ({ page }) => {
    const calls = await mockGemini(page, [
      { json: { ...scanJson, confidence: 0.32, compPrice: 45, notes: 'Blurry tag' } },
      { json: scanJson },
    ]);
    const state = makeState();
    state.geminiModel = 'gemini-3.5-flash';
    state.geminiCustomModel = '';
    await gotoApp(page, { state });
    await page.locator('#heroUploadInput').setInputFiles({
      name: 'low-confidence.svg', mimeType: 'image/svg+xml', buffer: largeSvg(1000, 800),
    });
    await expect(page.locator('#scanPreviewTitle')).toContainText('Patagonia Nano Puff Jacket');
    await expect(page.locator('#scanCompPrice')).toHaveValue('120');
    expect(calls).toHaveLength(2);
    expect(calls[0].url).toContain('gemini-3.5-flash-lite');
    expect(calls[1].url).toContain('gemini-3.5-flash');
    expect(calls[1].url).not.toContain('flash-lite');
  });

  test('custom model is respected without cheap first escalation', async ({ page }) => {
    const calls = await mockGemini(page, { json: { ...scanJson, confidence: 0.2 } });
    const state = makeState();
    state.geminiModel = 'gemini-3.5-flash';
    state.geminiCustomModel = 'gemini-custom-owner-model';
    await gotoApp(page, { state });
    await page.locator('#heroUploadInput').setInputFiles({
      name: 'custom-model.svg', mimeType: 'image/svg+xml', buffer: largeSvg(900, 700),
    });
    await expect(page.locator('#scanPreviewTitle')).toContainText('Patagonia Nano Puff Jacket');
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toContain('gemini-custom-owner-model');
  });

  test('haul raw apiPhoto is deleted after analysis and routing stays local', async ({ page }) => {
    const calls = await mockGemini(page, { json: scanJson });
    const state = makeState();
    state.pro.haulItems = [
      state.pro.haulItems[0],
      {
      id: 'haul-ai-delete', photo: state.queue[0].photos[0], hasApiPhoto: true,
      name: '', category: 'Apparel & Outerwear', condition: 'Good', tagPrice: 25,
      compPrice: 0, status: 'pending', selected: true, createdAt: Date.now(),
      },
    ];
    await gotoApp(page, { state });
    await page.evaluate(async () => {
      const dataUrl = document.querySelector('#scanPreviewMainImg')?.src || '';
      const db = await new Promise((resolve, reject) => {
        const req = indexedDB.open('flipscout-outbox', 2);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      await new Promise((resolve, reject) => {
        const tx = db.transaction('apiPhotos', 'readwrite');
        tx.objectStore('apiPhotos').put({ id: 'haul-ai-delete', dataUrl: 'data:image/jpeg;base64,/9j/2Q==', savedAt: Date.now() });
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
      db.close();
      return dataUrl;
    });
    await page.locator('#modeHaulBtn').click();
    await expect(page.locator('#haulList')).toContainText('Recommended for Poshmark');
    expect(calls).toHaveLength(0);
    await page.locator('#haulAnalyzeBtn').click();
    await expect(page.locator('#haulList')).toContainText('Patagonia Nano Puff Jacket');
    const remaining = await page.evaluate(async () => new Promise((resolve, reject) => {
      const req = indexedDB.open('flipscout-outbox', 2);
      req.onsuccess = () => {
        const db = req.result;
        const get = db.transaction('apiPhotos', 'readonly').objectStore('apiPhotos').get('haul-ai-delete');
        get.onsuccess = () => { db.close(); resolve(get.result || null); };
        get.onerror = () => reject(get.error);
      };
      req.onerror = () => reject(req.error);
    }));
    expect(remaining).toBeNull();
    const saved = await persistedState(page);
    expect(saved.pro.haulItems.find((entry) => entry.id === 'haul-ai-delete').hasApiPhoto).toBe(false);
    expect(JSON.stringify(saved)).not.toContain('RAW_API_PHOTO_SECRET');
  });
});
