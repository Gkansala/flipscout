const { test, expect } = require('@playwright/test');
const { gotoApp, makeState, item, openTab, openListingDetail, openListingsTools, enterSelectMode, persistedState, PHOTO } = require('./helpers/app');
const DAY = 86400000;

async function openPrep(page, id='queue-racket') {
  await openTab(page, 'queue');
  await page.locator(`[data-prep-queue-id="${id}"]`).click();
  await page.locator('[data-prep-step-btn="3"]').click();
}

test.describe('v31 cross posting parity', () => {
  test('channel readiness blocks incomplete channels and queues only ready channels with honest routes', { tag:'@smoke' }, async ({page}) => {
    const state=makeState();
    Object.assign(state.queue[0], {category:'Apparel & Outerwear', brand:'', size:'', description:'Clean jacket ready to ship.', platforms:['FB Marketplace','Poshmark','eBay']});
    await gotoApp(page,{state});
    await openPrep(page);
    const ready=page.locator('#channelReadiness');
    await expect(ready).toContainText('Channel readiness');
    await expect(ready).toContainText('FB Marketplace');
    await expect(ready).toContainText('Ready');
    await expect(ready).toContainText('Poshmark');
    await expect(ready).toContainText('brand');
    await expect(ready).toContainText('size');
    await expect(ready).toContainText('Assisted browser draft');
    await expect(ready).toContainText('Official API route');
    await page.locator('[data-prep-step-btn="2"]').click();
    await page.locator('#prepPlatforms input[value="Mercari"]').uncheck();
    await page.locator('[data-prep-step-btn="3"]').click();
    await page.locator('#postEverywhereBtn').click();
    await expect(page.locator('#toastMessage')).toContainText(/blocked|skipped/i);
    const saved=await persistedState(page);
    expect(saved.pro.agentJobs).toHaveLength(1);
    expect(saved.pro.agentJobs[0].platforms).toEqual(['FB Marketplace','eBay']);
    expect(saved.pro.agentJobs[0].payload.platformListings.Poshmark).toBeUndefined();
    expect(saved.pro.agentJobs[0].payload.readiness.Poshmark.blockers.join(' ')).toMatch(/brand/);
    expect(saved.pro.agentJobs[0].payload.platformListings.eBay).toMatchObject({route:'official_api', approvalStop:'before_publish'});
    expect(saved.pro.agentJobs[0].payload.platformListings.eBay.category).toBeTruthy();
    expect(saved.pro.agentJobs[0].payload.platformListings.eBay.photoLimit).toBeGreaterThan(0);
    expect(saved.queue[0].postChecklist.Poshmark.status).toBe('skipped');
  });

  test('duplicate post clicks and already live channels do not create duplicate jobs', async ({page}) => {
    const state=makeState();
    state.queue[0].platforms=['FB Marketplace','eBay'];
    state.queue[0].channelStatus={eBay:'live'};
    state.queue[0].channelUrls={eBay:'https://www.ebay.com/itm/111'};
    state.queue[0].postChecklist={eBay:{status:'posted',price:126,url:'https://www.ebay.com/itm/111'}};
    await gotoApp(page,{state});
    await openPrep(page);
    await expect(page.locator('#channelReadiness')).toContainText('Already live');
    await page.locator('[data-prep-step-btn="2"]').click();
    await page.locator('#prepPlatforms input[value="Mercari"]').uncheck();
    await page.locator('#prepPlatforms input[value="OfferUp"]').uncheck();
    await page.locator('[data-prep-step-btn="3"]').click();
    await page.locator('#postEverywhereBtn').click();
    await page.locator('#postEverywhereBtn').click();
    const saved=await persistedState(page);
    expect(saved.pro.agentJobs.filter(j=>j.type==='post_everywhere')).toHaveLength(1);
    expect(saved.pro.agentJobs[0].platforms).toEqual(['FB Marketplace']);
    expect(saved.pro.agentJobs[0].payload.idempotencyKey).toBeTruthy();
  });

  test('retry button queues failed channels only', async ({page}) => {
    const state=makeState();
    state.pro.agentJobs=[{id:'job-mixed',type:'post_everywhere',itemId:'queue-racket',title:'Post racket',platforms:['FB Marketplace','eBay','Mercari'],status:'failed',delivery:'local_outbox',createdAt:Date.now()-1000,updatedAt:Date.now()-500,payload:{item:{id:'queue-racket',name:'Queue Tennis Racket'},platforms:['FB Marketplace','eBay','Mercari'],platformListings:{'FB Marketplace':{price:120},eBay:{price:126},Mercari:{price:120}}},result:{platforms:{'FB Marketplace':{status:'failed',error:'upload'},eBay:{status:'posted',url:'https://www.ebay.com/itm/222'},Mercari:{status:'failed',error:'login'}}}}];
    await gotoApp(page,{state});
    await openTab(page,'queue');
    await page.locator('#activityPanel > summary').click();
    await page.locator('[data-agent-retry="job-mixed"]').click();
    const saved=await persistedState(page);
    const retry=saved.pro.agentJobs.find(j=>j.id!=='job-mixed');
    expect(retry.platforms).toEqual(['FB Marketplace','Mercari']);
    expect(retry.payload.retryOf).toBe('job-mixed');
    expect(retry.payload.platformListings.eBay).toBeUndefined();
  });

  test('mark sold queues delist everywhere for unchecked channels', async ({page}) => {
    const state=makeState();
    state.active[0].platforms=['Poshmark','FB Marketplace','eBay'];
    state.active[0].channelStatus={Poshmark:'live','FB Marketplace':'live',eBay:'live'};
    state.active[0].channelUrls={eBay:'https://www.ebay.com/itm/333','FB Marketplace':'https://www.facebook.com/marketplace/item/333/'};
    await gotoApp(page,{state});
    page.on('dialog', d=>d.accept());
    await openTab(page,'active');
    await openListingDetail(page,'active-costed');
    await page.locator('#modalBody [data-sold-id="active-costed"]').click();
    await page.locator('#salePlat').selectOption('Poshmark');
    await page.locator('#confirmSaleBtn').click();
    const saved=await persistedState(page);
    const job=saved.pro.agentJobs.find(j=>j.type==='delist_everywhere');
    expect(job).toBeTruthy();
    expect(job.platforms).toEqual(expect.arrayContaining(['FB Marketplace','eBay']));
    expect(job.payload.soldChannel).toBe('Poshmark');
    expect(job.payload.platformListings.eBay.url).toContain('ebay.com');
    expect(saved.sold.at(-1).platforms).toEqual(expect.arrayContaining(['Poshmark','eBay']));
  });

  test('stale panel queues relist and price sync jobs', async ({page}) => {
    const state=makeState();
    state.active=[item({id:'stale-cross',name:'Stale Cross Jacket',category:'Apparel & Outerwear',brand:'Patagonia',size:'Large',askPrice:100,boughtFor:20,buyPrice:20,listedAt:Date.now()-45*DAY,platforms:['Poshmark','eBay'],channelStatus:{Poshmark:'live',eBay:'live'},channelUrls:{eBay:'https://www.ebay.com/itm/444'}})];
    await gotoApp(page,{state});
    page.on('dialog', d=>d.accept());
    await openTab(page,'active');
    await openListingsTools(page);
    await page.locator('#stalePanel summary').click();
    await page.locator('#queueStaleRelistBtn').click();
    await page.locator('#applyStaleDropsBtn').click();
    const saved=await persistedState(page);
    expect(saved.pro.agentJobs.some(j=>j.type==='relist_stale')).toBe(true);
    const price=saved.pro.agentJobs.find(j=>j.type==='price_sync');
    expect(price).toBeTruthy();
    expect(price.payload.items[0].platformListings.eBay.newPrice).toBeLessThan(105);
  });

  test('bulk listings actions queue price sync and relist for selected only', async ({page}) => {
    await gotoApp(page);
    await openTab(page,'active');
    await enterSelectMode(page);
    await page.locator('[data-bulk-select="active-costed"]').check();
    await expect(page.locator('#bulkListingsBar')).toContainText('1 selected');
    await page.locator('#bulkPriceSyncBtn').click();
    await page.locator('#bulkRelistBtn').click();
    const saved=await persistedState(page);
    const price=saved.pro.agentJobs.find(j=>j.type==='price_sync');
    const relist=saved.pro.agentJobs.find(j=>j.type==='relist_stale');
    expect(price.payload.items.map(i=>i.id)).toEqual(['active-costed']);
    expect(relist.payload.items.map(i=>i.id)).toEqual(['active-costed']);
  });

  test('linked accounts show route and sync freshness, inventory sync can queue', async ({page}) => {
    const state=makeState();
    state.pro.linkedAccounts={
      'FB Marketplace':{status:'linked-via-muse',connectedAt:Date.now()-30*DAY,lastSyncedAt:Date.now()-10*DAY,importedCount:2,storefront:''},
      eBay:{status:'linked-via-muse',connectedAt:Date.now()-30*DAY,lastSyncedAt:Date.now()-3600000,importedCount:1,storefront:'seller'},
      Poshmark:{status:'not-linked',disconnectedAt:Date.now(),lastSyncedAt:null,importedCount:0,storefront:''}
    };
    await gotoApp(page,{state});
    await openTab(page,'active');
    await openListingsTools(page);
    const panel=page.locator('#linkedAccountsPanel');
    await panel.locator('summary').first().click();
    await expect(panel).toContainText('Stale sync');
    await expect(panel).toContainText('Fresh sync');
    await expect(panel).toContainText('Official API route');
    await expect(panel).toContainText('Assisted browser draft');
    await page.locator('#queueInventorySyncBtn').click();
    const saved=await persistedState(page);
    const job=saved.pro.agentJobs.find(j=>j.type==='inventory_sync');
    expect(job.platforms).toEqual(expect.arrayContaining(['FB Marketplace','eBay']));
    expect(job.platforms).not.toContain('Poshmark');
  });

  test('photo packet respects per channel limits and category mapping', async ({page}) => {
    const state=makeState();
    state.queue[0].photos=Array.from({length:12},()=>PHOTO);
    state.queue[0].platforms=['Depop','eBay'];
    Object.assign(state.queue[0],{category:'Apparel & Outerwear',brand:'Nike',size:'Large'});
    await gotoApp(page,{state});
    await openPrep(page);
    await expect(page.locator('#channelReadiness')).toContainText('8 photos max');
    await page.locator('#postEverywhereBtn').click();
    const saved=await persistedState(page);
    const listings=saved.pro.agentJobs[0].payload.platformListings;
    expect(listings.Depop.photoCount).toBe(8);
    expect(listings.Depop.category).toMatch(/Men|Women|Clothing|Tops/i);
    expect(listings.eBay.photoCount).toBe(12);
  });
});
