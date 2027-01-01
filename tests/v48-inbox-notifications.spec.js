const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { gotoApp, makeState, openTab, persistedState, item } = require('./helpers/app');
const DAY = 86400000;
const CONNECTED = ['FB Marketplace','Poshmark','Mercari','eBay','Craigslist','Whatnot','StockX','GOAT','Grailed'];

function baseState() {
  const state = makeState();
  state.queue = [];
  state.sold = [];
  state.active = [item({
    id:'inbox-item', name:'Jordan Reveal', brand:'Nike', model:'Jordan Reveal', size:'12',
    askPrice:100, targetPrice:100, floorPrice:85, boughtFor:25, buyPrice:25, fixUpCost:4,
    platforms:['FB Marketplace','eBay'],
    channelStatus:{'FB Marketplace':'live',eBay:'live'},
    channelUrls:{'FB Marketplace':'https://www.facebook.com/marketplace/item/123/','eBay':'https://www.ebay.com/itm/123456789'},
    listingUrl:'https://www.facebook.com/marketplace/item/123/',
    listedAt:Date.now()-DAY,
  })];
  state.pro.linkedAccounts = {};
  CONNECTED.forEach((channel) => {
    state.pro.linkedAccounts[channel] = { status:'linked-via-muse', connectedAt:Date.now()-DAY, lastSyncedAt:Date.now()-3600000, importedCount:0, storefront:'kansala13' };
  });
  state.pro.inboxThreads = [{
    id:'FB Marketplace:thread-1', externalId:'thread-1', channel:'FB Marketplace', itemId:'inbox-item',
    itemTitle:'Jordan Reveal', buyerName:'Sam', listingUrl:'https://www.facebook.com/marketplace/item/123/',
    threadUrl:'https://www.facebook.com/messages/t/thread-1', unread:true, updatedAt:Date.now()-3600000,
    messages:[
      { id:'FB Marketplace:msg-1', externalId:'msg-1', from:'buyer', kind:'message', text:'Is this available?', status:'received', at:Date.now()-7200000 },
      { id:'FB Marketplace:offer-1', externalId:'offer-1', offerId:'offer-1', from:'buyer', kind:'offer', text:'Offer $70', offerAmount:70, offerStatus:'actionable', expiresAt:Date.now()+DAY, status:'received', at:Date.now()-3600000 },
    ], draft:'',
  }];
  state.pro.notifications = [];
  state.pro.inboxLastCheckedAt = Date.now()-3600000;
  state.pro.inboxChannelStatus = {
    'FB Marketplace':{ status:'working', message:'Checked', checkedAt:Date.now()-3600000 },
    Poshmark:{ status:'needs_sign_in', message:'Sign in needed', checkedAt:Date.now()-3600000 },
    GOAT:{ status:'blocked', message:'Alias login blocked', checkedAt:Date.now()-3600000 },
  };
  return state;
}

function fakeSupabase(remoteJobs = []) {
  return `
    window.__fakeSupabase = { rpcCalls: [], jobs:{} };
    window.supabase = { createClient: function () { return {
      auth:{ onAuthStateChange:function(){return{data:{subscription:{unsubscribe:function(){}}}}}, getSession:async function(){return{data:{session:null}}}, signOut:async function(){return{error:null}} },
      from:function(){return{select:function(){return this},eq:function(){return this},maybeSingle:async function(){return{data:null,error:null}},upsert:async function(){return{error:null}},delete:function(){return this}}},
      rpc:async function(name,args){
        window.__fakeSupabase.rpcCalls.push({name:name,args:args});
        if(name==='flipscout_get_sync_imports') return {data:[],error:null};
        if(name==='flipscout_submit_agent_job'){var row={id:'remote-'+args.p_client_job_id,client_job_id:args.p_client_job_id,job_type:args.p_job_type,status:'queued',payload:args.p_payload,result:null,error:'',created_at:new Date().toISOString(),updated_at:new Date().toISOString()};window.__fakeSupabase.jobs[args.p_client_job_id]=row;return {data:[row],error:null};}
        if(name==='flipscout_get_agent_jobs') return {data:${JSON.stringify(remoteJobs)}.concat(Object.values(window.__fakeSupabase.jobs)),error:null};
        if(name==='flipscout_update_agent_job'){var job=window.__fakeSupabase.jobs[args.p_client_job_id]||{id:args.p_job_id,client_job_id:args.p_client_job_id,payload:{}};job.status=args.p_status;job.result=args.p_result;window.__fakeSupabase.jobs[args.p_client_job_id]=job;return {data:[job],error:null};}
        return {data:null,error:null};
      }
    }; } };
  `;
}

function remoteJob(id, type, status, payload, result, error='') {
  return { id:'remote-'+id, client_job_id:id, job_type:type, status, payload, result, error,
    created_at:new Date(Date.now()-60000).toISOString(), updated_at:new Date().toISOString() };
}

test.describe('v48 inbox tab and sale alerts', () => {
  test('real Inbox tab, filters, badge, channel truth, More stays reachable', { tag:'@smoke' }, async ({ page }) => {
    const state = baseState();
    state.pro.notifications = [{ id:'sale-note-1', dedupeKey:'sale:eBay:order-9', type:'sale', channel:'eBay', itemId:'sold-1', itemTitle:'Old Camera', buyerName:'Lee', amount:90, title:'Sold on eBay', body:'Old Camera sold for $90. Ship it next.', unread:true, at:Date.now()-1800000, nextStep:'Ship it next' }];
    await gotoApp(page, { state });
    await expect(page.locator('.tabbar .tab-btn')).toHaveText([/Thrift/,/Queue/,/Listings/,/Inbox/,/Profit/]);
    await expect(page.locator('.tabbar')).not.toContainText('More');
    await expect(page.locator('.more-top-btn').first()).toBeVisible();
    await expect(page.locator('#badgeInbox')).toHaveText('2');
    await openTab(page, 'inbox');
    await expect(page.locator('#view-inbox')).toContainText('Last checked');
    await expect(page.locator('#view-inbox')).toContainText('Facebook Marketplace');
    await expect(page.locator('#view-inbox')).toContainText(/Poshmark.*Needs sign in/i);
    await expect(page.locator('#view-inbox')).toContainText(/GOAT.*Blocked.*Alias/i);
    await expect(page.locator('#view-inbox')).toContainText(/OfferUp.*Not connected.*phone verification/i);
    await expect(page.locator('#view-inbox')).toContainText(/Depop.*Not connected/i);
    await expect(page.locator('[data-inbox-thread="FB Marketplace:thread-1"]')).toContainText('Sam');
    await page.locator('[data-inbox-filter="offers"]').click();
    await expect(page.locator('#view-inbox')).toContainText('Offer $70');
    await page.locator('[data-inbox-filter="sales"]').click();
    await expect(page.locator('[data-notification-id="sale-note-1"]')).toContainText(/Sold on eBay.*Ship it next/i);
    await page.locator('[data-inbox-filter="messages"]').click();
    await page.locator('[data-inbox-thread="FB Marketplace:thread-1"]').click();
    await expect(page.locator('#view-inbox')).toContainText('Is this available?');
    await expect(page.locator('#modalBackdrop')).not.toHaveClass(/open/);
    await expect(page.locator('#queueInboxReplyBtn')).toBeVisible();
    await expect(page.locator('[data-app-version]')).toHaveText('v51');
  });

  test('counteroffer floor guardrail and double taps queue actions once', async ({ page }) => {
    await gotoApp(page, { state:baseState(), supabaseScript:fakeSupabase() });
    await openTab(page, 'inbox');
    await page.locator('[data-inbox-thread]').first().click();
    await page.locator('#counterOfferBtn').click();
    await page.locator('#counterOfferAmount').fill('50');
    await page.locator('#sendCounterBtn').click();
    await expect(page.locator('#view-inbox')).toContainText(/floor.*\$85/i);
    let saved = await persistedState(page);
    expect(saved.pro.agentJobs.filter(j=>j.type==='inbox_reply')).toHaveLength(0);
    await page.locator('#counterOfferAmount').fill('90');
    await page.locator('#sendCounterBtn').dblclick();
    await expect.poll(async () => (await persistedState(page)).pro.agentJobs.filter(j=>j.type==='inbox_reply').length).toBe(1);
    saved = await persistedState(page);
    const job = saved.pro.agentJobs.find(j=>j.type==='inbox_reply');
    expect(job.payload).toMatchObject({ action:'counter_offer', offerAmount:90, offerId:'offer-1' });
    expect(job.payload.clientActionId).toBeTruthy();
    expect(job.payload.idempotencyKey).toContain(job.payload.clientActionId);
    expect(job.payload.approval.grantedAt).toBeTruthy();
    await expect(page.locator('#acceptOfferBtn')).toBeDisabled();
    await expect(page.locator('#declineOfferBtn')).toBeDisabled();
  });

  test('expired offer shows no actions and reply double tap queues once offline', async ({ page }) => {
    const state = baseState();
    state.pro.inboxThreads[0].messages[1].expiresAt = Date.now()-1000;
    state.pro.inboxThreads[0].messages[1].offerStatus = 'expired';
    await gotoApp(page, { state });
    await openTab(page, 'inbox');
    await page.locator('[data-inbox-thread]').first().click();
    await expect(page.locator('#view-inbox')).toContainText(/Offer \$70.*Expired/i);
    await expect(page.locator('#acceptOfferBtn')).toHaveCount(0);
    await page.locator('#inboxReplyDraft').fill('Yes, still available.');
    await page.locator('#queueInboxReplyBtn').dblclick();
    await expect.poll(async () => (await persistedState(page)).pro.agentJobs.filter(j=>j.type==='inbox_reply').length).toBe(1);
    const saved = await persistedState(page);
    expect(saved.pro.agentJobs[0].delivery).toBe('local_outbox');
    expect(saved.pro.inboxThreads[0].messages.filter(m=>m.clientActionId)).toHaveLength(1);
  });

  test('remote inbox sync dedupes message and offer events and preserves threads when blocked', async ({ page }) => {
    const thread = baseState().pro.inboxThreads[0];
    const job = remoteJob('sync-1','inbox_sync','done',{platforms:['FB Marketplace','Poshmark']},{
      checkedAt:Date.now(), threads:[thread],
      channelStatus:{ Poshmark:{status:'needs_sign_in',message:'Sign in needed',checkedAt:Date.now()} },
    });
    await gotoApp(page, { state:baseState(), supabaseScript:fakeSupabase([job]) });
    await openTab(page, 'inbox');
    await page.locator('#refreshInboxBtn').click();
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.waitForTimeout(300);
    const saved = await persistedState(page);
    expect(saved.pro.inboxThreads).toHaveLength(1);
    expect(saved.pro.inboxThreads[0].messages).toHaveLength(2);
    expect(saved.pro.notifications.filter(n=>n.type==='message')).toHaveLength(1);
    expect(saved.pro.notifications.filter(n=>n.type==='offer')).toHaveLength(1);
    await expect(page.locator('#view-inbox')).toContainText(/Poshmark.*Needs sign in/i);
  });

  test('reply readback replaces queued copy and failed reply is retryable', async ({ page }) => {
    const state = baseState();
    state.pro.inboxThreads[0].messages.push({ id:'local-act-1', clientActionId:'act-1', from:'seller', kind:'message', text:'Yes, still available.', status:'queued', at:Date.now()-1000 });
    state.pro.agentJobs = [{ id:'reply-job-1', remoteId:'remote-reply-job-1', type:'inbox_reply', itemId:'inbox-item', title:'Reply', platforms:['FB Marketplace'], status:'queued', delivery:'supabase', createdAt:Date.now()-2000, updatedAt:Date.now()-1000,
      payload:{ action:'send_reply', replyText:'Yes, still available.', clientActionId:'act-1', thread:{id:'FB Marketplace:thread-1',channel:'FB Marketplace'} }, result:null }];
    const readbackThread = JSON.parse(JSON.stringify(state.pro.inboxThreads[0]));
    readbackThread.messages = readbackThread.messages.filter(m=>m.id!=='local-act-1');
    readbackThread.messages.push({ id:'FB Marketplace:msg-2', externalId:'msg-2', clientActionId:'act-1', from:'seller', kind:'message', text:'Yes, still available.', status:'sent', at:Date.now() });
    const job = remoteJob('reply-job-1','inbox_reply','done',state.pro.agentJobs[0].payload,{ checkedAt:Date.now(), clientActionId:'act-1', thread:readbackThread });
    await gotoApp(page, { state, supabaseScript:fakeSupabase([job]) });
    await openTab(page, 'inbox');
    await page.locator('#refreshInboxBtn').click();
    await expect.poll(async () => {
      const saved = await persistedState(page);
      return saved.pro.inboxThreads[0].messages.filter(m=>m.text==='Yes, still available.').map(m=>m.status).join(',');
    }).toBe('sent');
  });

  test('failed inbox reply marks message failed with retry and one alert', async ({ page }) => {
    const state = baseState();
    state.pro.inboxThreads[0].messages.push({ id:'local-act-2', clientActionId:'act-2', from:'seller', kind:'message', text:'Can meet today.', status:'queued', at:Date.now()-1000 });
    state.pro.agentJobs = [{ id:'reply-job-2', remoteId:'remote-reply-job-2', type:'inbox_reply', itemId:'inbox-item', title:'Reply', platforms:['FB Marketplace'], status:'queued', delivery:'supabase', createdAt:Date.now()-2000, updatedAt:Date.now()-1000,
      payload:{ action:'send_reply', replyText:'Can meet today.', clientActionId:'act-2', thread:{id:'FB Marketplace:thread-1',channel:'FB Marketplace',itemTitle:'Jordan Reveal'} }, result:null }];
    const job = remoteJob('reply-job-2','inbox_reply','failed',state.pro.agentJobs[0].payload,{summary:'Thread changed'},'Thread changed');
    await gotoApp(page, { state, supabaseScript:fakeSupabase([job]) });
    await openTab(page, 'inbox');
    await page.locator('#refreshInboxBtn').click();
    await page.locator('[data-inbox-thread]').first().click();
    await expect(page.locator('#view-inbox')).toContainText(/failed.*Thread changed/i);
    await expect(page.locator('[data-retry-inbox-action="act-2"]')).toBeVisible();
    const saved = await persistedState(page);
    expect(saved.pro.notifications.filter(n=>n.type==='failed')).toHaveLength(1);
  });

  test('automatic inbox check queues once with cadence when setup is verified and stale', async ({ page }) => {
    const state = baseState();
    state.pro.syncInbox = { code:'FS-TEST-SYNC-SECRET', createdAt:Date.now()-DAY, setupVerifiedAt:Date.now()-DAY };
    state.pro.inboxLastCheckedAt = Date.now()-11*60000;
    await gotoApp(page, { state, supabaseScript:fakeSupabase() });
    await expect.poll(async () => (await persistedState(page)).pro.agentJobs.filter(j=>j.type==='inbox_sync').length, { timeout:10000 }).toBe(1);
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.waitForTimeout(300);
    const saved = await persistedState(page);
    const jobs = saved.pro.agentJobs.filter(j=>j.type==='inbox_sync');
    expect(jobs).toHaveLength(1);
    expect(jobs[0].payload.automatic).toBe(true);
    expect(jobs[0].payload.cadenceMinutes['FB Marketplace']).toBeLessThanOrEqual(10);
    expect(jobs[0].payload.cadenceMinutes.eBay).toBeGreaterThanOrEqual(10);
    expect(jobs[0].payload.priority).toBe('routine');
  });

  test('verified inventory sale moves to Profit once, alerts once, queues delist other channels', async ({ page }) => {
    const job = remoteJob('inv-sale','inventory_sync','done',{platforms:['FB Marketplace','eBay']},{
      checkedAt:Date.now(),
      sales:[{ channel:'FB Marketplace', externalOrderId:'order-1', itemId:'inbox-item', itemTitle:'Jordan Reveal', buyerName:'Sam', soldPrice:90, status:'sold', soldAt:Date.now() }],
    });
    await gotoApp(page, { state:baseState(), supabaseScript:fakeSupabase([job]) });
    await openTab(page, 'inbox');
    await page.locator('#refreshInboxBtn').click();
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect.poll(async () => (await persistedState(page)).sold.length).toBe(1);
    await page.waitForTimeout(300);
    const saved = await persistedState(page);
    expect(saved.active.find(i=>i.id==='inbox-item')).toBeFalsy();
    expect(saved.sold[0]).toMatchObject({ name:'Jordan Reveal', soldPrice:90, boughtFor:25, fixUpCost:4, channel:'FB Marketplace' });
    expect(saved.pro.notifications.filter(n=>n.type==='sale')).toHaveLength(1);
    const delist = saved.pro.agentJobs.find(j=>j.type==='delist_everywhere');
    expect(delist).toBeTruthy();
    expect(delist.platforms).toEqual(['eBay']);
    expect(delist.payload.approval.grantedAt).toBeTruthy();
    expect(delist.payload.approval.source).toBe('sale_detection');
    await page.locator('[data-inbox-filter="sales"]').click();
    await expect(page.locator('#view-inbox')).toContainText(/Sold on Facebook Marketplace.*\$90.*pickup|Sold on Facebook Marketplace.*\$90.*ship/i);
  });

  test('removed or paused inventory status never becomes a fake sale', async ({ page }) => {
    const job = remoteJob('inv-removed','inventory_sync','done',{platforms:['FB Marketplace']},{
      checkedAt:Date.now(),
      listings:[{ channel:'FB Marketplace', itemId:'inbox-item', status:'removed', listingUrl:'https://www.facebook.com/marketplace/item/123/' },
                { channel:'eBay', itemId:'inbox-item', status:'paused', listingUrl:'https://www.ebay.com/itm/123456789' }],
    });
    await gotoApp(page, { state:baseState(), supabaseScript:fakeSupabase([job]) });
    await openTab(page, 'inbox');
    await page.locator('#refreshInboxBtn').click();
    await page.waitForTimeout(300);
    const saved = await persistedState(page);
    expect(saved.active.find(i=>i.id==='inbox-item')).toBeTruthy();
    expect(saved.sold).toHaveLength(0);
    expect(saved.pro.notifications.filter(n=>n.type==='sale')).toHaveLength(0);
  });

  test('private sync sold listing creates sale alert and delist job', async ({ page }) => {
    await gotoApp(page, { state:baseState(), bundledPayloads:{
      'FB Marketplace':{ version:'sold-v1', syncedAt:new Date().toISOString(), listings:[{
        title:'Jordan Reveal', channel:'FB Marketplace', price:90, soldPrice:90, status:'sold',
        url:'https://www.facebook.com/marketplace/item/123/', listedAt:new Date(Date.now()-DAY).toISOString(), soldAt:new Date().toISOString(),
      }]},
    }});
    await openTab(page, 'active');
    await expect.poll(async () => (await persistedState(page)).sold.length, { timeout:10000 }).toBe(1);
    const saved = await persistedState(page);
    expect(saved.pro.notifications.filter(n=>n.type==='sale')).toHaveLength(1);
    expect(saved.pro.agentJobs.some(j=>j.type==='delist_everywhere' && j.platforms.includes('eBay'))).toBe(true);
  });

  test('push UI is truthful when permission is denied or granted without backend sender', async ({ page }) => {
    await gotoApp(page, { state:baseState() });
    await openTab(page, 'inbox');
    await page.evaluate(() => { window.Notification = { permission:'denied', requestPermission:async () => 'denied' }; });
    await page.locator('#enableNotificationsBtn').click();
    await expect(page.locator('#view-inbox')).toContainText(/notifications are blocked.*in app alerts/i);
    await page.evaluate(() => { window.Notification = { permission:'granted', requestPermission:async () => 'granted' }; });
    await page.locator('#enableNotificationsBtn').click();
    await expect(page.locator('#view-inbox')).toContainText(/backend sender.*not configured|lock screen.*not.*yet/i);
    await expect(page.locator('#view-inbox')).not.toContainText(/lock screen alerts are on/i);
  });

  test('worker submit and inbox result validation reject missing canonical ids and secrets', async () => {
    const root = path.resolve(__dirname, '..');
    const script = `
import importlib.util, json
spec = importlib.util.spec_from_file_location('agent_worker', 'tools/agent_worker.py')
mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
bad = mod.validate_inbox_result({'threads':[{'channel':'eBay','messages':[{'from':'buyer','text':'hi'}]}]})
good = mod.validate_inbox_result({'checkedAt':1,'channelStatus':{},'threads':[{'id':'eBay:t1','externalId':'t1','channel':'eBay','messages':[{'id':'eBay:m1','externalId':'m1','from':'buyer','text':'hi'}]}]})
print(json.dumps({'bad':bad,'good':good,'priority':mod.job_priority('inbox_reply') < mod.job_priority('inbox_sync')}))
`;
    const out = JSON.parse(execFileSync('python3', ['-c', script], { cwd:root, encoding:'utf8' }));
    expect(out.bad.length).toBeGreaterThan(0);
    expect(out.good).toEqual([]);
    expect(out.priority).toBe(true);
    const incomplete = `
import gzip, http.client, importlib.util, io, json, os, urllib.request
os.environ['FLIPSCOUT_HTTP']='urllib'
spec = importlib.util.spec_from_file_location('agent_worker', 'tools/agent_worker.py')
mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
class Resp:
    headers = {'Content-Encoding':'gzip'}
    def __init__(self): self.calls=0
    def __enter__(self): return self
    def __exit__(self,*a): return False
    def read1(self,n):
        self.calls += 1
        if self.calls == 1: raise http.client.IncompleteRead(gzip.compress(b'[{"id":1}]')[:8])
        return b''
class Resp2(Resp):
    headers = {}
    def read1(self,n):
        self.calls += 1
        return b'[{"id":1}]' if self.calls == 1 else b''
responses=[Resp(),Resp2()]
urllib.request.urlopen = lambda req, timeout=30: responses.pop(0)
client = mod.AgentWorkerClient('FS-TEST-TEST-TEST-TEST','https://example.supabase.co','anon')
print(json.dumps(client.rpc('flipscout_get_agent_jobs', {'p_limit':50})))
`;
    expect(JSON.parse(execFileSync('python3',['-c',incomplete],{cwd:root,encoding:'utf8'}))).toEqual([{id:1}]);
    const worker = fs.readFileSync(path.join(root,'tools/agent_worker.py'),'utf8');
    expect(worker).toContain('submit');
    expect(worker).toContain('flipscout_submit_agent_job');
    const sw = fs.readFileSync(path.join(root,'sw.js'),'utf8');
    expect(sw).toContain("flipscout-cache-v51");
    expect(sw).toContain("addEventListener('push'");
    expect(sw).toContain("addEventListener('notificationclick'");
  });
});

test.describe('v48 AI refresh waiting batch recovery', () => {
  function screenshotState(jobOverrides = {}) {
    const rows = [
      ['af1','Nike AF-1',2219],['khombu','Khombu Sandals',265],['flyknit','Nike Flyknit Lunar1+',228],
      ['jordan','Jordan Reveal',195],['magnolia','Magnolia Prints',158],['react','Nike React Element 55',158],
      ['exp','Nike EXP-X14',158],['volkl','Volkl Racetiger Skis',30],['scarpa','Scarpa Freedom SL Boots',28],
    ];
    const state = baseState();
    state.active = rows.map(([id,name,days]) => item({ id, name, askPrice:50, targetPrice:50, boughtFor:20, buyPrice:20,
      platforms:['FB Marketplace'], channelStatus:{'FB Marketplace':'live'}, listedAt:Date.now()-days*DAY }));
    state.pro.inboxThreads = [];
    state.pro.agentJobs = [Object.assign({
      id:'old-relist-batch', remoteId:'', type:'relist_stale', itemId:'af1',
      title:'AI refresh repost 9 stagnant listings', platforms:['FB Marketplace','Poshmark'],
      status:'queued', delivery:'local_outbox', deliveryError:'Saved locally', prompt:'',
      payload:{ aiRefresh:true, staleAutomation:true, approval:{requiredBeforePublish:true,grantedAt:null},
        idempotencyKey:'relist_stale:old-batch', items:rows.map(([id])=>({id})), platforms:['FB Marketplace','Poshmark'] },
      result:{ platforms:{ 'FB Marketplace':{status:'queued',price:55}, Poshmark:{status:'queued',price:72} } },
      error:'', pendingApprovalAt:null, createdAt:Date.now()-DAY, updatedAt:Date.now()-DAY,
    }, jobOverrides)];
    return state;
  }

  test('Grayson screenshot state shows approve at top and local queued batch becomes claimable', { tag:'@smoke' }, async ({ page }) => {
    await gotoApp(page, { state:screenshotState(), supabaseScript:fakeSupabase() });
    await openTab(page, 'active');
    await page.locator('#aiRefreshStaleBtn').click();
    const body = page.locator('#modalBody');
    await expect(body).toContainText(/Previous batch waiting for your approval/i);
    await expect(body).toContainText(/Relist waiting/i);
    await expect(body).toContainText(/saved on this phone|not sent to background help yet/i);
    await expect(page.locator('#aiRefreshApproveBtn')).toHaveText('Approve batch (0)');
    await expect(body).toContainText(/Preview batch · 0 actions/);
    await expect(body).toContainText(/Already queued in Activity \(relist waiting\)/i);
    const approve = page.locator('#aiRefreshApproveStuckBtn');
    await expect(approve).toBeVisible();
    await expect(approve).toBeInViewport();
    await approve.click();
    await expect(page.locator('#aiRefreshStatus')).toContainText(/approved.*queued|queued.*background/i);
    const saved = await persistedState(page);
    const jobs = saved.pro.agentJobs.filter(j=>j.payload && j.payload.aiRefresh);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ id:'old-relist-batch', status:'queued', delivery:'supabase' });
    expect(jobs[0].remoteId).toBeTruthy();
    expect(jobs[0].payload.approval.grantedAt).toBeTruthy();
    expect(jobs[0].result.approval.grantedAt).toBeTruthy();
    const calls = await page.evaluate(() => window.__fakeSupabase.rpcCalls);
    const submit = calls.find(c=>c.name==='flipscout_submit_agent_job' && c.args.p_client_job_id==='old-relist-batch');
    expect(submit).toBeTruthy();
    expect(submit.args.p_payload.approval.grantedAt).toBeTruthy();
  });

  test('Activity also offers approve for queued AI refresh missing approval', async ({ page }) => {
    await gotoApp(page, { state:screenshotState({ delivery:'supabase', remoteId:'remote-old-relist' }), supabaseScript:fakeSupabase() });
    await openTab(page, 'queue');
    await page.locator('#activityPanel > summary').click();
    await expect(page.locator('#agentJobsPanel')).toContainText('Relist waiting');
    await page.locator('[data-agent-approve="old-relist-batch"]').click();
    await expect.poll(async () => {
      const saved = await persistedState(page);
      return Boolean(saved.pro.agentJobs[0].payload.approval.grantedAt);
    }).toBe(true);
    const calls = await page.evaluate(() => window.__fakeSupabase.rpcCalls);
    expect(calls.some(c=>c.name==='flipscout_update_agent_job' && c.args.p_status==='queued' && c.args.p_result.approval.grantedAt)).toBe(true);
  });

  test('approved working batch shows Working and View Activity, not approve again', async ({ page }) => {
    const state = screenshotState({ status:'working', delivery:'supabase', remoteId:'remote-old-relist', updatedAt:Date.now() });
    state.pro.agentJobs[0].payload.approval.grantedAt = Date.now()-60000;
    await gotoApp(page, { state, supabaseScript:fakeSupabase() });
    await openTab(page, 'active');
    await page.locator('#aiRefreshStaleBtn').click();
    await expect(page.locator('#modalBody')).toContainText(/batch.*working|working.*batch/i);
    await expect(page.locator('#aiRefreshApproveStuckBtn')).toHaveCount(0);
    await expect(page.locator('#aiRefreshViewActivityBtn')).toBeVisible();
  });

  test('workflow proof: approve once, claimable, Waiting Working Done, repeat taps and reload preserve', async ({ page }) => {
    let remoteStatus = 'queued';
    const script = `
      window.__fakeSupabase = { rpcCalls: [], remoteStatus: 'queued' };
      window.supabase = { createClient: function () { return {
        auth:{ onAuthStateChange:function(){return{data:{subscription:{unsubscribe:function(){}}}}}, getSession:async function(){return{data:{session:null}}}, signOut:async function(){return{error:null}} },
        from:function(){return{select:function(){return this},eq:function(){return this},maybeSingle:async function(){return{data:null,error:null}},upsert:async function(){return{error:null}},delete:function(){return this}}},
        rpc:async function(name,args){
          window.__fakeSupabase.rpcCalls.push({name:name,args:args});
          if(name==='flipscout_get_sync_imports') return {data:[],error:null};
          if(name==='flipscout_submit_agent_job') return {data:[{id:'remote-'+args.p_client_job_id,client_job_id:args.p_client_job_id,status:'queued'}],error:null};
          if(name==='flipscout_update_agent_job') return {data:[{id:args.p_job_id,client_job_id:args.p_client_job_id,status:args.p_status,result:args.p_result}],error:null};
          if(name==='flipscout_get_agent_jobs') {
            var status = window.__fakeSupabase.remoteStatus;
            return {data:[{id:'remote-old-relist',client_job_id:'old-relist-batch',job_type:'relist_stale',status:status,
              payload:{aiRefresh:true,approval:{grantedAt:Date.now()},items:[{id:'af1'}],platforms:['FB Marketplace']},
              result:{approval:{grantedAt:Date.now()},platforms:{'FB Marketplace':{status:status==='done'?'relisted':status,price:55,url:'https://www.facebook.com/marketplace/item/123/'}}},
              error:'',created_at:new Date(Date.now()-86400000).toISOString(),updated_at:new Date().toISOString()}],error:null};
          }
          return {data:null,error:null};
        }
      }; } };
    `;
    await gotoApp(page, { state:screenshotState(), supabaseScript:script });
    await openTab(page, 'active');
    await page.locator('#aiRefreshStaleBtn').click();
    await page.locator('#aiRefreshApproveStuckBtn').dblclick();
    await expect(page.locator('#aiRefreshStatus')).toContainText(/approved.*queued/i);
    let saved = await persistedState(page);
    expect(saved.pro.agentJobs.filter(j=>j.payload && j.payload.aiRefresh)).toHaveLength(1);
    expect(saved.pro.agentJobs[0].delivery).toBe('supabase');
    await page.locator('#aiRefreshViewActivityBtn').click();
    await expect(page.locator('#agentJobsPanel')).toContainText(/Relist waiting|Waiting/);
    await page.evaluate(() => { window.__fakeSupabase.remoteStatus = 'working'; window.dispatchEvent(new Event('focus')); });
    await expect(page.locator('#agentJobsPanel')).toContainText(/Relisting listings|Working/, { timeout:10000 });
    await page.evaluate(() => { window.__fakeSupabase.remoteStatus = 'done'; window.dispatchEvent(new Event('focus')); });
    await expect(page.locator('#agentJobsPanel')).toContainText(/Listings relisted|Done/, { timeout:10000 });
    await page.reload();
    await expect(page.locator('.tabbar')).toBeVisible();
    saved = await persistedState(page);
    expect(saved.pro.agentJobs.filter(j=>j.payload && j.payload.aiRefresh), JSON.stringify(saved.pro.agentJobs.map(j=>[j.id,j.remoteId,j.type,j.status]))).toHaveLength(1);
    const relist = saved.pro.agentJobs.find(j=>j.payload && j.payload.aiRefresh);
    expect(relist.status).toBe('done');
    expect(relist.payload.approval.grantedAt).toBeTruthy();
  });
});
