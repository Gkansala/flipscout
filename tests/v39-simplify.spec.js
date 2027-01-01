const { test, expect } = require('@playwright/test');
const { gotoApp, makeState, openTab, openListingsTools } = require('./helpers/app');
const DAY=86400000;
function busyState(){
 const state=makeState(); const now=Date.now();
 state.pro.agentJobs=[
  {id:'job-sync',type:'inventory_sync',title:'Sync inventory from linked accounts',status:'done',delivery:'supabase',createdAt:now-3600000,updatedAt:now-3500000,platforms:['FB Marketplace','Craigslist','eBay','Mercari'],payload:{platformListings:{'FB Marketplace':{price:55},Craigslist:{price:55},eBay:{price:58},Mercari:{price:55}}},result:{summary:'Inventory sync verified Facebook Marketplace. Other linked channels were marked fresh in the payload and were not rechecked.',platforms:{'FB Marketplace':{status:'synced',price:55,url:'https://www.facebook.com/marketplace/item/123/',message:'Verified via Facebook connector my-listings'},Craigslist:{status:'skipped',price:55,message:'Payload freshness marked this channel fresh'},eBay:{status:'skipped',price:58,message:'No live listings were in the job payload'},Mercari:{status:'skipped',price:55,message:'Payload freshness'}}}},
  {id:'job-price',type:'price_sync',title:'Sync stale price drops for 10 listings',status:'needs_approval',delivery:'supabase',createdAt:now-3000000,updatedAt:now-2900000,platforms:['FB Marketplace','Poshmark'],payload:{},result:{summary:'Price drops ready',platforms:{'FB Marketplace':{status:'queued',price:120},Poshmark:{status:'queued',price:61}}}}];
 return state;
}
test.describe('v39 ruthless simplify',()=>{
 test('Queue leads with items and Activity is one collapsed plain line', {tag:'@smoke'}, async({page})=>{
  await gotoApp(page,{state:busyState()}); await openTab(page,'queue');
  const queue=page.locator('#view-queue');
  await expect(queue.locator('#queueList')).toContainText('Queue Tennis Racket');
  const activity=page.locator('#activityPanel');
  await expect(activity.locator('> summary')).toContainText(/Activity/);
  await expect(activity.locator('> summary')).toContainText(/1 needs you/);
  await expect(activity).not.toHaveAttribute('open','');
  await expect(queue).not.toContainText(/Agent jobs|payload|Muse inbox|skipped|connector|freshness/i);
  const boxes=await page.evaluate(()=>({item:document.querySelector('#queueList').getBoundingClientRect().top,activity:document.querySelector('#activityPanel').getBoundingClientRect().top}));
  expect(boxes.item).toBeLessThan(boxes.activity);
  await activity.locator('> summary').click();
  await expect(activity).toContainText(/Listings updated/);
  await expect(activity).toContainText(/Price changes need your OK/);
  await expect(activity).not.toContainText(/payload|Muse inbox|skipped|connector|freshness|Sync inventory/i);
  await expect(activity.locator('[data-agent-approve="job-price"]')).toBeVisible();
 });
 test('core tabs show one job each with plain labels', {tag:'@smoke'}, async({page})=>{
  await gotoApp(page,{state:busyState()});
  await expect(page.locator('#view-scan [data-top-action]')).toHaveCount(0);
  await expect(page.locator('#view-scan')).not.toContainText(/Take a photo\. See max pay|Photo first/i);
  await openTab(page,'active');
  await expect(page.locator('#view-active [data-top-action]')).toHaveCount(0);
  await expect(page.locator('#activeSearchInput')).toHaveAttribute('placeholder','Search');
  await expect(page.locator('#listingsSelectBtn')).toBeHidden();
  await openListingsTools(page);
  await expect(page.locator('#listingsSelectBtn')).toBeVisible();
  await openTab(page,'sold');
  await expect(page.locator('#kpiGrid')).toContainText('Spent');
  await expect(page.locator('#kpiGrid')).toContainText('Profited');
  await expect(page.locator('#view-sold')).not.toContainText(/Gross Sales Volume|Costed sales only/);
  await expect(page.locator('#exportCsvBtn')).toBeHidden();
  await page.locator('#moreTabBtn').click();
  await expect(page.locator('#modalBody')).toContainText('Account & settings');
  await expect(page.locator('#modalBody')).not.toContainText('Agent jobs');
  await expect(page.locator('[data-more-action="activity"]')).toContainText('Activity');
 });
 test('empty states tell the next tap', async({page})=>{
  const state=makeState(); state.queue=[]; state.active=[]; state.sold=[]; state.pro.agentJobs=[];
  await gotoApp(page,{state});
  await openTab(page,'queue'); await expect(page.locator('#queueList')).toContainText(/Nothing to post yet/); await expect(page.locator('#queueList')).toContainText(/Scan an item/);
  await openTab(page,'active'); await expect(page.locator('#activeList')).toContainText(/No listings yet/); await expect(page.locator('#activeList')).toContainText(/Post from Queue|Import/);
  await openTab(page,'sold'); await expect(page.locator('#soldLedgerWrap')).toContainText(/No sales yet/);
 });
 test('Thrift scan controls sit in thumb zone with one next action', {tag:'@smoke'}, async({page})=>{
  await gotoApp(page,{state:busyState()});
  const geo=await page.evaluate(()=>{const r=s=>document.querySelector(s).getBoundingClientRect();return {h:innerHeight,hero:r('#heroScanLabel'),upload:r('#heroUploadLabel'),barcode:r('#barcodeQuickBtn'),tabs:r('.tabbar'),next:r('#thriftNext')};});
  if(page.viewportSize().width<=500){
   expect(geo.hero.height).toBeGreaterThan(geo.h*0.35);
   expect(geo.upload.top).toBeGreaterThan(geo.h/2);
   expect(geo.barcode.bottom).toBeLessThanOrEqual(geo.tabs.top+1);
  }
  expect(geo.next.top).toBeGreaterThan(geo.hero.bottom); expect(geo.upload.top).toBeGreaterThan(geo.next.bottom);
  await expect(page.locator('#thriftNext')).toContainText(/Queue Tennis Racket/);
  await page.locator('#thriftNext').click();
  await expect(page.locator('#view-queue')).toHaveClass(/active/);
 });
 test('version is v41', async({page})=>{ await gotoApp(page,{state:busyState()}); await expect(page.locator('[data-app-version]')).toHaveText('v41'); });
});
