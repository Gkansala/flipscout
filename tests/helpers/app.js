const { expect } = require('@playwright/test');

const DAY = 24 * 60 * 60 * 1000;
const PHOTO =
  'data:image/svg+xml;charset=UTF-8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320"><rect width="320" height="320" fill="#222"/><text x="160" y="168" fill="#fff" font-size="28" text-anchor="middle">Test item</text></svg>',
  );

function item(overrides = {}) {
  const now = Date.now();
  return {
    id: 'item-test',
    name: 'Test Item',
    category: 'Sporting Goods',
    condition: 'Good',
    brand: 'Test Brand',
    model: 'Model 1',
    size: '',
    bulky: false,
    buyPrice: 25,
    boughtFor: 25,
    costKnown: true,
    fixUpCost: 0,
    askPrice: 100,
    targetPrice: 100,
    retailPrice: 180,
    demand: 'Fast',
    platforms: ['FB Marketplace', 'eBay'],
    channelStatus: {},
    photos: [PHOTO],
    description: 'Seeded regression item.',
    keywords: 'test regression',
    createdAt: now - 3 * DAY,
    listedAt: now - 2 * DAY,
    sku: 'FS-TES-1001',
    ...overrides,
  };
}

function makeState(overrides = {}) {
  const now = Date.now();
  const state = {
    passedCount: 0,
    pickupArea: 'SE Bend (near Reed Market)',
    geminiApiKey: 'TEST_GEMINI_SECRET_DO_NOT_EXPORT',
    geminiModel: 'gemini-3.5-flash-lite',
    geminiCustomModel: '',
    isDemoSeeded: false,
    updatedAt: now,
    queue: [
      item({
        id: 'queue-racket',
        name: 'Queue Tennis Racket',
        buyPrice: 30,
        boughtFor: 30,
        askPrice: 120,
        targetPrice: 120,
        sku: 'FS-SPO-1002',
        apiPhoto: 'RAW_API_PHOTO_SECRET_QUEUE',
      }),
    ],
    active: [
      item({
        id: 'active-costed',
        name: 'Costed Active Jacket',
        category: 'Apparel & Outerwear',
        brand: 'Patagonia',
        model: 'Better Sweater',
        size: 'Large',
        buyPrice: 40,
        boughtFor: 40,
        askPrice: 110,
        targetPrice: 110,
        platforms: ['Poshmark', 'FB Marketplace'],
        sku: 'FS-APP-1003',
      }),
      item({
        id: 'active-uncosted',
        name: 'Uncosted Active Shoes',
        category: 'Footwear',
        brand: 'Nike',
        model: 'Pegasus',
        size: 'Mens 11',
        buyPrice: null,
        boughtFor: null,
        costKnown: false,
        askPrice: 80,
        targetPrice: 80,
        platforms: ['Poshmark'],
        listedAt: now - DAY,
        sku: 'FS-FOO-1004',
      }),
    ],
    sold: [
      item({
        id: 'sold-costed',
        name: 'Costed Sold Camera',
        category: 'Electronics',
        brand: 'Canon',
        model: 'PowerShot',
        buyPrice: 40,
        boughtFor: 40,
        costKnown: true,
        soldPrice: 100,
        askPrice: 100,
        targetPrice: 100,
        fees: 10,
        shipping: 5,
        fixUpCost: 5,
        platform: 'eBay',
        channel: 'eBay',
        listedAt: now - 11 * DAY,
        soldAt: now - DAY,
        sku: 'FS-ELE-1005',
      }),
      item({
        id: 'sold-uncosted',
        name: 'Uncosted Sold Bag',
        category: 'Bags & Accessories',
        brand: 'Coach',
        model: 'Tote',
        buyPrice: null,
        boughtFor: null,
        costKnown: false,
        soldPrice: 50,
        askPrice: 50,
        targetPrice: 50,
        fees: 5,
        shipping: 0,
        fixUpCost: 0,
        platform: 'Poshmark',
        channel: 'Poshmark',
        listedAt: now - 6 * DAY,
        soldAt: now - 2 * DAY,
        sku: 'FS-BAG-1006',
        apiPhoto: 'RAW_API_PHOTO_SECRET_SOLD',
      }),
    ],
    pro: {
      assumptions: {
        packaging: 2,
        taxRate: 0,
        returnRate: 5,
        returnCost: 12,
        minutes: 35,
        laborRate: 0,
        storageDays: 21,
        storagePerDay: 0.05,
        targetProfit: 25,
        targetRoi: 100,
      },
      scanComps: [],
      offlineQueue: [],
      mileage: [],
      expenses: [],
      delistTasks: [],
      agentQueue: [],
      agentJobs: [],
      shelfScans: [],
      compCache: {},
      linkedAccounts: {
        'FB Marketplace': {
          status: 'not-linked',
          connectedAt: null,
          lastSyncedAt: null,
          importedCount: 0,
          storefront: '',
          disconnectedAt: now,
        },
        Poshmark: {
          status: 'not-linked',
          connectedAt: null,
          lastSyncedAt: null,
          importedCount: 0,
          storefront: '',
          disconnectedAt: now,
        },
      },
      marketplaceDefaults: {},
      haulItems: [
        {
          id: 'haul-selected',
          photo: PHOTO,
          apiPhoto: 'RAW_API_PHOTO_SECRET_HAUL',
          hasApiPhoto: true,
          name: 'Haul Selected Jacket',
          brand: 'Patagonia',
          model: 'Nano Puff',
          category: 'Apparel & Outerwear',
          condition: 'Good',
          size: 'Large',
          tagPrice: 25,
          compPrice: 120,
          targetPrice: 120,
          retailPrice: 229,
          demand: 'Fast',
          bulky: false,
          status: 'ready',
          selected: true,
          notes: 'Clean shell',
          createdAt: now - DAY,
        },
        {
          id: 'haul-unselected',
          photo: PHOTO,
          name: 'Haul Unselected Mug',
          brand: 'Test Brand',
          model: 'Mug',
          category: 'Home & Kitchen',
          condition: 'Good',
          size: '',
          tagPrice: 3,
          compPrice: 15,
          targetPrice: 15,
          retailPrice: 24,
          demand: 'Slow',
          bulky: false,
          status: 'ready',
          selected: false,
          notes: 'Leave behind',
          createdAt: now - DAY,
        },
      ],
      listingTemplates: [
        {
          id: 'tpl-regression',
          name: 'Regression template',
          category: 'Electronics',
          condition: 'Like New',
          platform: 'Mercari',
          targetPrice: 88,
          keywords: 'tested regression ready',
          description: 'Template description applied by regression test.',
          createdAt: now - DAY,
        },
      ],
      templatesSeeded: true,
      skuSeq: 2000,
      deletedListingKeys: {},
      syncInbox: {
        code: 'FS-TEST-SYNC-SECRET',
        createdAt: now - DAY,
      },
      workerPairingVerifiedAt: now,
      workerPairingFingerprint: '81ec',
    },
  };

  return {
    ...state,
    ...overrides,
    pro: {
      ...state.pro,
      ...(overrides.pro || {}),
    },
  };
}

async function gotoApp(page, options = {}) {
  const state = options.state || makeState(options.stateOverrides);
  if (options.bundledPayloads && !options.supabaseScript) {
    const rows = Object.entries(options.bundledPayloads).map(([channel, payload], i) => ({ id:'private-sync-'+i, channel, payload }));
    options = { ...options, supabaseScript: `
      window.__fakePrivateSyncRows = ${JSON.stringify(rows)};
      window.supabase = { createClient: function () { return {
        auth: { onAuthStateChange:function(){return {data:{subscription:{unsubscribe:function(){}}}};}, getSession:async function(){return {data:{session:null}};}, signOut:async function(){return {error:null};} },
        from:function(){ return { select:function(){return this;}, eq:function(){return this;}, maybeSingle:async function(){return {data:null,error:null};}, upsert:async function(){return {error:null};}, delete:function(){return this;} }; },
        rpc:async function(name,args){
          if(name==='flipscout_get_sync_imports') return {data:window.__fakePrivateSyncRows.slice(),error:null};
          if(name==='flipscout_ack_sync_imports'){ window.__fakePrivateSyncRows=window.__fakePrivateSyncRows.filter(r=>!(args.p_ids||[]).includes(r.id)); return {data:null,error:null}; }
          return {data:[],error:null};
        }
      }; } };
    ` };
  }

  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const isLocal = url.hostname === 'localhost' || url.hostname === '127.0.0.1';

    if (options.supabaseScript && url.hostname === 'cdn.jsdelivr.net') {
      await route.fulfill({ status: 200, contentType: 'application/javascript', body: options.supabaseScript });
      return;
    }

    if (url.hostname === 'generativelanguage.googleapis.com') {
      await route.fallback();
      return;
    }

    if (!isLocal) {
      await route.abort('blockedbyclient');
      return;
    }

    await route.continue();
  });

  await page.addInitScript(
    ({ seed, initialStorage, seedGuest }) => {
      if (sessionStorage.getItem('flipscout_playwright_seeded') === '1') return;
      localStorage.clear();
      sessionStorage.clear();
      if (seedGuest) {
        localStorage.setItem('flipscout_active_user_v1', 'guest');
        localStorage.setItem('flipscout_user_guest_data', JSON.stringify(seed));
      }
      Object.entries(initialStorage || {}).forEach(([key, value]) => {
        localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
      });
      sessionStorage.setItem('flipscout_playwright_seeded', '1');
    },
    { seed: state, initialStorage: options.initialStorage || {}, seedGuest: options.seedGuest !== false },
  );

  await page.goto('/');
  await expect(page.locator('.tabbar')).toBeVisible();
  if (options.expectAuthGate) {
    await expect(page.locator('#authGate')).toHaveClass(/open/);
  } else {
    await expect(page.locator('#authGate')).not.toHaveClass(/open/);
  }
  await expect(page.locator('[data-app-version]')).toHaveText(/^v\d+$/);
  return state;
}

async function openTab(page, tab) {
  if (tab === 'templates') {
    await page.locator('.more-top-btn:visible').first().click();
    await page.locator('[data-more-action="templates"]').click();
  } else {
    await page.locator(`.tab-btn[data-tab="${tab}"]`).click();
  }
  await expect(page.locator(`#view-${tab}`)).toHaveClass(/active/);
}

async function openSettings(page) {
  await page.locator('.more-top-btn:visible').first().click();
  await page.locator('[data-more-action="settings"]').click();
  await expect(page.locator('#modalBackdrop')).toHaveClass(/open/);
}

async function openListingsTools(page) {
  const panel = page.locator('#listingsTools');
  if (await panel.isHidden()) await page.locator('#listingsToolsBtn').click();
  await expect(panel).toBeVisible();
}

async function openQueueTools(page) {
  const panel = page.locator('#queueTools');
  if (await panel.isHidden()) await page.locator('#queueToolsBtn').click();
  await expect(panel).toBeVisible();
}

async function openListingDetail(page, id) {
  await page.locator(`[data-active-id="${id}"]`).click();
  await expect(page.locator('#modalBackdrop')).toHaveClass(/open/);
}

async function openQueueDetail(page, id) {
  await page.locator(`[data-queue-details="${id}"]`).click();
  await expect(page.locator('#modalBackdrop')).toHaveClass(/open/);
}

async function openSaleDetail(page, id) {
  await page.locator(`[data-sold-detail="${id}"]`).click();
  await expect(page.locator('#modalBackdrop')).toHaveClass(/open/);
}

async function enterSelectMode(page) {
  await openListingsTools(page);
  const btn = page.locator('#listingsSelectBtn');
  if ((await btn.getAttribute('aria-pressed')) !== 'true') await btn.click();
  await expect(btn).toHaveAttribute('aria-pressed', 'true');
}

async function persistedState(page) {
  return page.evaluate(() => { const uid = localStorage.getItem('flipscout_active_user_v1') || sessionStorage.getItem('flipscout_active_user_v1') || 'guest'; return JSON.parse(localStorage.getItem('flipscout_user_' + uid + '_data')); });
}

async function outboxRows(page) {
  return page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('flipscout-outbox', 2);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains('ops')) {
            db.close();
            resolve([]);
            return;
          }
          const tx = db.transaction('ops', 'readonly');
          const request = tx.objectStore('ops').getAll();
          request.onerror = () => reject(request.error);
          request.onsuccess = () => {
            const rows = request.result || [];
            db.close();
            resolve(rows);
          };
        };
      }),
  );
}

const ONE_PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=',
  'base64',
);

async function uploadPng(page, selector, name = 'regression.png') {
  await page.locator(selector).setInputFiles({ name, mimeType: 'image/png', buffer: ONE_PIXEL_PNG });
}

async function activate(page, selector, testInfo) {
  const locator = typeof selector === 'string' ? page.locator(selector) : selector;
  if (testInfo && testInfo.project.name === 'mobile-chromium') await locator.tap();
  else await locator.click();
}

async function mockGemini(page, responses) {
  const calls = [];
  const queue = Array.isArray(responses) ? responses.slice() : [responses];
  await page.route('https://generativelanguage.googleapis.com/**', async (route) => {
    const request = route.request();
    let body = {};
    try { body = request.postDataJSON(); } catch (e) {}
    calls.push({ url: request.url(), method: request.method(), headers: request.headers(), body });
    const next = queue.length > 1 ? queue.shift() : queue[0];
    if (typeof next === 'function') {
      await next(route, calls.length);
      return;
    }
    const status = next.status || 200;
    const payload = next.payload || {
      candidates: [{ content: { parts: [{ text: JSON.stringify(next.json || {}) }] } }],
    };
    await route.fulfill({
      status,
      contentType: 'application/json',
      headers: next.headers || {},
      body: typeof payload === 'string' ? payload : JSON.stringify(payload),
    });
  });
  return calls;
}

module.exports = {
  ONE_PIXEL_PNG,
  PHOTO,
  activate,
  gotoApp,
  item,
  makeState,
  mockGemini,
  enterSelectMode,
  openListingDetail,
  openListingsTools,
  openQueueDetail,
  openQueueTools,
  openSettings,
  openSaleDetail,
  openTab,
  outboxRows,
  persistedState,
  uploadPng,
};
