const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { gotoApp, makeState, openTab, persistedState } = require('./helpers/app');

test.describe('v40 privacy and Claude feedback', () => {
  test('public sync snapshots are gone from repo app and service worker', async ({ page, request }) => {
    expect(fs.existsSync(path.join(process.cwd(), 'data/sync'))).toBe(false);
    const index = fs.readFileSync(path.join(process.cwd(), 'index.html'), 'utf8');
    const sw = fs.readFileSync(path.join(process.cwd(), 'sw.js'), 'utf8');
    expect(index).not.toContain('data/sync/');
    expect(sw).not.toContain('data/sync/');
    expect((await request.get('/data/sync/facebook.json')).status()).toBe(404);
    expect((await request.get('/data/sync/poshmark.json')).status()).toBe(404);
    await gotoApp(page);
    await expect(page.locator('[data-app-version]')).toHaveText('v41');
  });

  test('private sync inbox imports updates removals and strips Title prefix', async ({ page }) => {
    const state = makeState();
    state.pro.linkedAccounts['FB Marketplace'].disconnectedAt = null;
    state.active.push({ ...state.active[0], id:'remove-me', name:'Title: Remove Me', title:'Title: Remove Me', listingUrl:'https://www.facebook.com/marketplace/item/999999999', channel:'FB Marketplace', platforms:['FB Marketplace'] });
    await gotoApp(page, { state, bundledPayloads: {
      'FB Marketplace': { version:'private-v40', syncedAt:new Date().toISOString(), removedUrls:['https://www.facebook.com/marketplace/item/999999999'], listings:[
        { title:'Title: Babolat Pure Aero Lite Tennis Racquet', channel:'FB Marketplace', price:150, status:'live', url:'https://www.facebook.com/marketplace/item/2923768701338184', photoUrl:'data/sync/photos/fb-2923768701338184.jpg' }
      ] }
    }});
    await expect.poll(async () => {
      const saved = await persistedState(page);
      return saved.active.some(x => x.name === 'Babolat Pure Aero Lite Tennis Racquet') && !saved.active.some(x => x.id === 'remove-me');
    }).toBe(true);
    const saved = await persistedState(page);
    const imported = saved.active.find(x => x.name === 'Babolat Pure Aero Lite Tennis Racquet');
    expect(JSON.stringify(imported.photos)).not.toContain('data/sync/');
    expect(saved.active.some(x => /^Title:/i.test(x.name))).toBe(false);
  });

  test('existing Title prefix is cleaned on load', async ({ page }) => {
    const state = makeState();
    state.active[0].name = 'Title: Selkirk Pickleball Paddles';
    state.active[0].title = 'Title: Selkirk Pickleball Paddles';
    await gotoApp(page, { state });
    await openTab(page, 'active');
    await expect(page.locator('#activeList')).toContainText('Selkirk Pickleball Paddles');
    await expect(page.locator('#activeList')).not.toContainText('Title: Selkirk');
  });

  test('Thrift has no repeated guide and camera controls sit just above tabs', async ({ page }) => {
    await gotoApp(page);
    await expect(page.locator('#view-scan')).not.toContainText('Take a photo. See max pay. Grab or Pass.');
    await expect(page.locator('#view-scan')).not.toContainText('Photo first');
    const geo = await page.evaluate(() => {
      const r = s => document.querySelector(s).getBoundingClientRect();
      return { h:innerHeight, hero:r('#heroScanLabel'), upload:r('#heroUploadLabel'), barcode:r('#barcodeQuickBtn'), tabs:r('.tabbar') };
    });
    if (page.viewportSize().width <= 500) {
      expect(geo.hero.height).toBeGreaterThan(geo.h * 0.35);
      expect(geo.upload.top).toBeGreaterThan(geo.h * 0.75);
      expect(geo.tabs.top - geo.barcode.bottom).toBeLessThan(24);
      expect(geo.barcode.bottom).toBeLessThanOrEqual(geo.tabs.top + 1);
    }
  });

  test('Profit shows total sales instead of fake zero when every sale lacks cost', async ({ page }) => {
    const state = makeState();
    state.sold = state.sold.map((s, i) => ({ ...s, id:'uncosted-'+i, buyPrice:null, boughtFor:null, costKnown:false, soldPrice:i ? 50 : 100 }));
    await gotoApp(page, { state });
    await openTab(page, 'sold');
    await expect(page.locator('#kpiGrid')).toContainText('Total sales');
    await expect(page.locator('#kpiGrid')).toContainText('$150.00');
    await expect(page.locator('#kpiGrid')).toContainText(/add costs/i);
    await expect(page.locator('#kpiGrid')).not.toContainText('$0.00');
  });
});
