const { test, expect } = require('@playwright/test');
const { gotoApp, makeState, openTab, openListingsTools } = require('./helpers/app');
const DAY = 86400000;
const CONNECTED = ['FB Marketplace','Poshmark','Mercari','eBay','Craigslist','Whatnot','StockX','GOAT','Grailed'];
function state9() {
  const state = makeState(); state.active=[]; state.sold=[];
  state.pro.linkedAccounts = {};
  CONNECTED.forEach((channel) => {
    state.pro.linkedAccounts[channel] = { status:'linked-via-muse', connectedAt:Date.now()-DAY, lastSyncedAt:Date.now()-2*DAY, importedCount:0, storefront: channel==='Poshmark'?'@kansala13':'kansala13' };
  });
  state.pro.privateSync = { lastSyncedAt:Date.now()-2*DAY, lastCheckedAt:Date.now()-3600000, seen:{}, channels:{} };
  return state;
}
test.describe('v38 connected channels truth', () => {
  test('lists all 9 connected channels and separates automatic from Muse assisted sync', { tag:'@smoke' }, async ({ page }) => {
    const stale = new Date(Date.now()-2*DAY).toISOString();
    await gotoApp(page, { state:state9(), bundledPayloads:{
      'FB Marketplace':{version:'stale-fb',syncedAt:stale,listings:[]},
      Poshmark:{version:'stale-posh',syncedAt:stale,listings:[]},
    }});
    await openTab(page,'active'); await openListingsTools(page);
    const panel = page.locator('#linkedAccountsPanel');
    await panel.locator('summary').first().click();
    await expect(panel).toContainText('Connected 9 channels');
    for (const channel of CONNECTED) await expect(panel.locator('.connected-channel-list')).toContainText(channel === 'FB Marketplace' ? 'Facebook Marketplace' : channel);
    await expect(panel).not.toContainText('Facebook and Poshmark auto sync');
    await expect(panel).toContainText('9 connected channels');
    await expect(panel).toContainText(/Facebook Marketplace and Poshmark.*private Muse sync inbox/i);
    await expect(panel).toContainText(/Mercari, eBay, Craigslist, Whatnot, StockX, GOAT, and Grailed.*Muse/i);
    await expect(panel).toContainText(/OfferUp and Depop.*not connected/i);
  });
  test('stale private sync is labeled stale with last checked separate from sync date', async ({ page }) => {
    const stale = new Date(Date.now()-2*DAY).toISOString();
    await gotoApp(page, { state:state9(), bundledPayloads:{
      'FB Marketplace':{version:'stale-fb',syncedAt:stale,listings:[]},
      Poshmark:{version:'stale-posh',syncedAt:stale,listings:[]},
    }});
    await openTab(page,'active'); await openListingsTools(page);
    const panel = page.locator('#linkedAccountsPanel');
    await panel.locator('summary').first().click();
    await expect(panel.locator('.connected-sync-card')).toContainText(/sync.*stale/i);
    await expect(panel.locator('.connected-sync-card')).toContainText(/last checked/i);
    await expect(panel.locator('.connected-sync-card')).not.toContainText(/Auto sync on/);
    await expect(panel.locator('#checkPrivateSyncBtn')).toContainText(/check/i);
  });
  test('version is v38', async ({ page }) => {
    await gotoApp(page,{state:state9()});
    await expect(page.locator('[data-app-version]')).toHaveText('v43');
  });
});

test.describe('v38 unified inbox', () => {
  function inboxState() {
    const state = state9();
    state.active = [{ id:'inbox-item', name:'Jordan Reveal', category:'Footwear', condition:'Good', brand:'Nike', model:'Jordan Reveal', size:'12', askPrice:40, targetPrice:40, platforms:['FB Marketplace','eBay'], channelStatus:{'FB Marketplace':'live',eBay:'live'}, channelUrls:{'FB Marketplace':'https://www.facebook.com/marketplace/item/123/'}, photos:[], listedAt:Date.now()-DAY }];
    state.pro.inboxThreads = [{
      id:'thread-fb-1', channel:'FB Marketplace', itemId:'inbox-item', itemTitle:'Jordan Reveal', buyerName:'Sam', listingUrl:'https://www.facebook.com/marketplace/item/123/', threadUrl:'https://www.facebook.com/messages/t/123', unread:true, updatedAt:Date.now()-3600000,
      messages:[
        { id:'m1', from:'buyer', kind:'message', text:'Is this available?', at:Date.now()-7200000 },
        { id:'m2', from:'buyer', kind:'offer', text:'Offer $30', offerAmount:30, at:Date.now()-3600000 }
      ], draft:''
    }];
    return state;
  }
  test('Inbox badge, thread history, offer, mark read, draft and queued reply approval', { tag:'@smoke' }, async ({ page }) => {
    const { persistedState } = require('./helpers/app');
    await gotoApp(page,{state:inboxState()});
    await openTab(page,'active');
    await expect(page.locator('#inboxBtn')).toContainText('Inbox');
    await expect(page.locator('#inboxUnreadBadge')).toHaveText('1');
    await page.locator('#inboxBtn').click();
    await expect(page.locator('#modalBody')).toContainText('Jordan Reveal');
    await expect(page.locator('#modalBody')).toContainText('Facebook Marketplace');
    await expect(page.locator('#modalBody')).toContainText(/not live|checked by Muse/i);
    await page.locator('[data-inbox-thread="thread-fb-1"]').click();
    await expect(page.locator('#modalBody')).toContainText('Is this available?');
    await expect(page.locator('#modalBody')).toContainText('Offer $30');
    await expect(page.locator('#inboxUnreadBadge')).toBeHidden();
    await page.locator('#inboxReplyDraft').fill('Yes, still available. I can do $35.');
    await page.locator('#queueInboxReplyBtn').click();
    const saved = await persistedState(page);
    const job = saved.pro.agentJobs.find(j=>j.type==='inbox_reply');
    expect(job).toBeTruthy();
    expect(job.payload.action).toBe('send_reply');
    expect(job.payload.replyText).toBe('Yes, still available. I can do $35.');
    expect(job.payload.approval.grantedAt).toBeTruthy();
    expect(saved.pro.inboxThreads[0].messages.some(m=>m.status==='queued')).toBe(true);
    expect(saved.pro.inboxThreads[0].messages.some(m=>m.status==='sent')).toBe(false);
  });
  test('Check inbox queues read only sync for connected channels and capability truth', async ({ page }) => {
    const { persistedState } = require('./helpers/app');
    await gotoApp(page,{state:inboxState()});
    await openTab(page,'active'); await page.locator('#inboxBtn').click();
    await expect(page.locator('#modalBody')).toContainText(/eBay.*OAuth|eBay.*assisted/i);
    await expect(page.locator('#modalBody')).toContainText(/OfferUp and Depop.*not connected/i);
    await page.locator('#checkInboxBtn').click();
    const saved = await persistedState(page);
    const job = saved.pro.agentJobs.find(j=>j.type==='inbox_sync');
    expect(job).toBeTruthy();
    expect(job.platforms).toEqual(expect.arrayContaining(CONNECTED));
    expect(job.platforms).not.toContain('OfferUp');
    expect(job.payload.readOnly).toBe(true);
    expect(job.payload.instructions.join(' ')).toMatch(/never reply|do not reply/i);
    expect(job.payload.resultSchema).toContain('threads');
  });
  test('empty inbox is truthful no fake messages', async ({ page }) => {
    await gotoApp(page,{state:state9()});
    await openTab(page,'active'); await page.locator('#inboxBtn').click();
    await expect(page.locator('#modalBody')).toContainText(/No messages or offers yet/i);
    await expect(page.locator('#modalBody')).toContainText(/Check messages/i);
  });
});

test.describe('v38 guest to account transfer', () => {
  const { item, openSettings, persistedState } = require('./helpers/app');
  function guestTransferState() {
    const state = state9();
    state.pickupArea = 'Guest pickup spot';
    state.geminiApiKey = 'GUEST_KEY_LOCAL';
    state.queue = [item({ id:'guest-queue', name:'Guest Queue Item', boughtFor:12, buyPrice:12 })];
    state.active = [item({ id:'shared-active', name:'Shared Jacket', boughtFor:18, buyPrice:18, fixUpCost:3, listingUrl:'https://www.facebook.com/marketplace/item/987654321/', channel:'FB Marketplace', platforms:['FB Marketplace'] })];
    state.sold = [item({ id:'guest-sold', name:'Guest Sold Item', boughtFor:20, buyPrice:20, soldPrice:70, soldAt:Date.now()-DAY })];
    state.pro.inboxThreads = [{ id:'guest-thread', channel:'Mercari', itemTitle:'Guest Queue Item', buyerName:'Lee', unread:true, updatedAt:Date.now(), messages:[{id:'gm1',from:'buyer',kind:'offer',text:'Offer $50',offerAmount:50,at:Date.now()}], draft:'Thanks' }];
    state.pro.deletedListingKeys = { 'url:facebook:111222333': Date.now() };
    state.pro.soldListingKeys = { 'url:facebook:444555666': Date.now() };
    state.pro.templates = [{ id:'guest-template', name:'Guest Template', title:'Guest title' }];
    return state;
  }
  function accountState() {
    const state = makeState();
    state.pickupArea = '';
    state.geminiApiKey = '';
    state.queue = [];
    state.active = [item({ id:'account-copy', name:'Shared Jacket', boughtFor:null, buyPrice:null, costKnown:false, fixUpCost:0, listingUrl:'https://www.facebook.com/marketplace/item/987654321/', channel:'FB Marketplace', platforms:['FB Marketplace'] })];
    state.sold = [];
    state.pro.linkedAccounts = {};
    state.pro.inboxThreads = [];
    return state;
  }
  test('guest prompt is clear and local account creation merges everything without duplicate or cost loss', { tag:'@smoke' }, async ({ page }) => {
    await gotoApp(page, { state:guestTransferState() });
    await openSettings(page);
    await expect(page.locator('#modalBody')).toContainText(/guest data.*move|move.*guest/i);
    await page.locator('#createAcctConfirmBtn').waitFor({ state:'attached' });
    await page.locator('#toggleCreateAcctBtn').click();
    await page.locator('#newAcctName').fill('Transfer User');
    await page.locator('#newAcctEmail').fill('transfer@example.com');
    await page.locator('#createAcctConfirmBtn').click();
    await expect(page.locator('#toastMessage')).toContainText(/moved|transferred/i);
    const saved = await persistedState(page);
    expect(saved.queue.map(x=>x.name)).toContain('Guest Queue Item');
    expect(saved.active.filter(x=>x.name==='Shared Jacket')).toHaveLength(1);
    expect(saved.active[0]).toMatchObject({ boughtFor:18, fixUpCost:3 });
    expect(saved.sold.map(x=>x.name)).toContain('Guest Sold Item');
    expect(saved.pro.inboxThreads[0].messages[0].offerAmount).toBe(50);
    expect(saved.pro.linkedAccounts.Mercari.status).toBe('linked-via-muse');
    expect(saved.pro.deletedListingKeys['url:facebook:111222333']).toBeTruthy();
    expect(saved.pickupArea).toBe('Guest pickup spot');
    const guest = await page.evaluate(() => JSON.parse(localStorage.getItem('flipscout_user_guest_data') || '{}'));
    expect(guest.queue || []).toHaveLength(0);
    expect(guest.pro.migratedToAccountId).toBeTruthy();
  });
  test('signing into existing local account merges guest data and keeps account settings', async ({ page }) => {
    const acct = accountState(); acct.pickupArea='Account pickup';
    await gotoApp(page, { state:guestTransferState(), initialStorage:{
      flipscout_accounts_v1:[{id:'local-acct',displayName:'Local Acct',email:'local@example.com',pinHash:'',createdAt:Date.now()}],
      'flipscout_user_local-acct_data':acct,
    }});
    await openSettings(page);
    await page.locator('#toggleSignInBtn').click();
    await page.locator('#signInEmail').fill('local@example.com');
    await page.locator('#signInConfirmBtn').click();
    await expect(page.locator('#toastMessage')).toContainText(/moved|transferred/i);
    const saved = await persistedState(page);
    expect(saved.queue).toHaveLength(1);
    expect(saved.active).toHaveLength(1);
    expect(saved.active[0].boughtFor).toBe(18);
    expect(saved.sold).toHaveLength(1);
    expect(saved.pickupArea).toBe('Account pickup');
    expect(saved.geminiApiKey).toBe('GUEST_KEY_LOCAL');
  });
  test('cloud signup merges guest with existing cloud data, pushes merged state, then clears guest', async ({ page }) => {
    const cloud = accountState();
    const script = `
      window.__fakeSupabase={upserts:[]};
      window.supabase={createClient:function(){return {
        auth:{onAuthStateChange:function(){return{data:{subscription:{unsubscribe:function(){}}}}},getSession:async function(){return{data:{session:null}}},signOut:async function(){return{error:null}},
          signUp:async function(){return{data:{session:{user:{id:'cloud-transfer',email:'cloud@example.com',user_metadata:{display_name:'Cloud Transfer'}},access_token:'x'},user:{id:'cloud-transfer'}},error:null}}},
        from:function(){return{select:function(){return this},eq:function(){return this},maybeSingle:async function(){return{data:{data:${JSON.stringify(cloud)},updated_at:new Date().toISOString()},error:null}},upsert:async function(p){window.__fakeSupabase.upserts.push(p);return{error:null}},delete:function(){return this}}},
        rpc:async function(){return{data:[],error:null}}
      }}};`;
    await gotoApp(page, { state:guestTransferState(), supabaseScript:script });
    await openSettings(page);
    await page.locator('#signOutBtn').click();
    await expect(page.locator('#authGate')).toContainText(/guest data.*move|move.*guest/i);
    await page.locator('#gateTabSignUp').click();
    await page.locator('#gateUpName').fill('Cloud Transfer');
    await page.locator('#gateUpEmail').fill('cloud@example.com');
    await page.locator('#gateUpPin').fill('123456');
    await page.locator('#gateSignUpForm button[type="submit"]').click();
    await expect(page.locator('#authGate')).not.toHaveClass(/open/);
    await expect.poll(async () => page.evaluate(() => window.__fakeSupabase.upserts.length)).toBeGreaterThan(0);
    const saved = await persistedState(page);
    expect(saved.queue.map(x=>x.name)).toContain('Guest Queue Item');
    expect(saved.active.filter(x=>x.name==='Shared Jacket')).toHaveLength(1);
    expect(saved.active).toEqual(expect.arrayContaining([expect.objectContaining({name:'Shared Jacket',boughtFor:18})]));
    expect(saved.pro.inboxThreads).toHaveLength(1);
    const payload = await page.evaluate(() => JSON.stringify(window.__fakeSupabase.upserts[window.__fakeSupabase.upserts.length-1]));
    expect(payload).toContain('Guest Queue Item');
    expect(payload).not.toContain('GUEST_KEY_LOCAL');
    const guest = await page.evaluate(() => JSON.parse(localStorage.getItem('flipscout_user_guest_data') || '{}'));
    expect(guest.queue || []).toHaveLength(0);
  });
});
