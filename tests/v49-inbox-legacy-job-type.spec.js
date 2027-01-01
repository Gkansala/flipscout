const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { gotoApp, makeState, openTab, persistedState, item } = require('./helpers/app');
const DAY = 86400000;
const CHANNELS = ['FB Marketplace','Poshmark','Mercari','eBay','Craigslist','Whatnot','StockX','GOAT','Grailed'];

function exactState() {
  const state = makeState();
  state.queue = [];
  state.active = [item({ id:'old-1', name:'Nike AF-1', listedAt:Date.now()-221*DAY, platforms:['FB Marketplace','Poshmark'] })];
  state.pro.linkedAccounts = {};
  CHANNELS.forEach(c => state.pro.linkedAccounts[c] = { status:'linked-via-muse', connectedAt:Date.now()-DAY, lastSyncedAt:Date.now()-3600000, importedCount:0, storefront:'kansala13' });
  state.pro.syncInbox = { code:'FS-TEST-SYNC-SECRET', createdAt:Date.now()-DAY, setupVerifiedAt:Date.now()-DAY };
  state.pro.inboxLastCheckedAt = Date.now()-3600000;
  state.pro.inboxAutoCheckAt = Date.now();
  state.pro.agentJobs = [
    { id:'message-check-1', remoteId:'', type:'inbox_sync', itemId:'', title:'Check messages and offers', platforms:CHANNELS.slice(), status:'queued', delivery:'local_outbox', deliveryError:'invalid job type', createdAt:Date.now()-60000, updatedAt:Date.now()-30000,
      payload:{ schema:'flipscout.inbox_sync.v2', type:'inbox_sync', title:'Check messages and offers', platforms:CHANNELS.slice(), readOnly:true, automatic:true, priority:'routine', approval:{requiredBeforePublish:false,grantedAt:null}, idempotencyKey:'inbox_sync:exact' }, result:null, error:'' },
    { id:'old-relist-batch', remoteId:'remote-old-relist', type:'relist_stale', itemId:'old-1', title:'AI refresh old listings', platforms:['FB Marketplace','Poshmark'], status:'queued', delivery:'supabase', deliveryError:'', createdAt:Date.now()-120000, updatedAt:Date.now()-90000,
      payload:{ schema:'flipscout.agent_job.v2', type:'relist_stale', title:'AI refresh old listings', platforms:['FB Marketplace','Poshmark'], aiRefresh:{batchId:'old-batch', actions:[{itemId:'old-1',action:'relist'}]}, approval:{requiredBeforePublish:true,grantedAt:null}, idempotencyKey:'relist_stale:exact' }, result:null, error:'' },
  ];
  return state;
}

function oldSupabaseScript() {
  return `
    window.__oldDb = { jobs:{}, calls:[], getCount:0 };
    window.supabase = { createClient: function(){ return {
      auth:{ onAuthStateChange:function(){return{data:{subscription:{unsubscribe:function(){}}}}}, getSession:async function(){return{data:{session:null}}}, signOut:async function(){return{error:null}} },
      from:function(){return{select:function(){return this},eq:function(){return this},maybeSingle:async function(){return{data:null,error:null}},upsert:async function(){return{error:null}},delete:function(){return this}}},
      rpc:async function(name,args){
        window.__oldDb.calls.push({name:name,args:JSON.parse(JSON.stringify(args||{}))});
        if(name==='flipscout_get_sync_imports') return {data:[],error:null};
        if(name==='flipscout_submit_agent_job'){
          var allowed=['post_everywhere','research_comps','price_check','listing_help','delist_everywhere','relist_stale','price_sync','inventory_sync'];
          if(allowed.indexOf(args.p_job_type)===-1) return {data:null,error:{message:'invalid job type'}};
          var existing=window.__oldDb.jobs[args.p_client_job_id];
          if(!existing){
            existing={id:'remote-'+args.p_client_job_id,client_job_id:args.p_client_job_id,job_type:args.p_job_type,status:'queued',payload:args.p_payload,result:null,error:'',created_at:new Date().toISOString(),updated_at:new Date().toISOString()};
            window.__oldDb.jobs[args.p_client_job_id]=existing;
          }
          return {data:[existing],error:null};
        }
        if(name==='flipscout_get_agent_jobs'){
          window.__oldDb.getCount++;
          var rows=Object.values(window.__oldDb.jobs).map(function(j){return JSON.parse(JSON.stringify(j));});
          rows.forEach(function(j){
            if(j.payload && j.payload.aiRefresh && j.payload.approval && j.payload.approval.grantedAt){
              if(window.__oldDb.getCount<2){ j.status='working'; }
              else { j.status='done'; j.result={aiRefresh:true,checkedAt:Date.now(),summary:'AI refresh done',platforms:{'FB Marketplace':{status:'relisted'}},items:(j.payload.items||[]).map(function(it,i){return {itemId:it.id,status:'done',newPrice:Math.max(1,(it.askPrice||50)-5),url:'https://www.facebook.com/marketplace/item/900'+i+'/',channelUrls:{'FB Marketplace':'https://www.facebook.com/marketplace/item/900'+i+'/'},readback:true};})}; }
            }
            if(j.payload && j.payload.type==='inbox_sync'){
              if(window.__oldDb.getCount===1){ j.status='working'; }
              else { j.status='done'; j.result={checkedAt:Date.now(),summary:'Messages checked',channelStatus:{'FB Marketplace':{status:'working',message:'Checked',checkedAt:Date.now()},Poshmark:{status:'needs_sign_in',message:'Sign in needed',checkedAt:Date.now()}},threads:[],sales:[]}; }
            }
          });
          return {data:rows,error:null};
        }
        if(name==='flipscout_update_agent_job'){
          var job=Object.values(window.__oldDb.jobs).find(function(j){return j.id===args.p_job_id;}) || window.__oldDb.jobs[args.p_client_job_id];
          if(job){ job.status=args.p_status; job.result=args.p_result; }
          return {data:[job||{id:args.p_job_id,client_job_id:args.p_client_job_id,status:args.p_status,result:args.p_result}],error:null};
        }
        return {data:null,error:null};
      }
    }; } };
  `;
}

test.describe('v49 legacy Supabase inbox job compatibility', () => {
  test('exact Grayson screenshot state submits via legacy type, progresses, no raw error, relist approve unblocked', async ({ page }) => {
    await gotoApp(page, { state:exactState(), supabaseScript:oldSupabaseScript() });
    await openTab(page, 'queue');
    await expect(page.locator('#agentJobsPanel')).toContainText(/Message check waiting|Checking messages|Messages checked/);
    await expect(page.locator('#agentJobsPanel')).toContainText('Relist waiting');
    await page.evaluate(() => document.getElementById('refreshAgentJobsBtn').click());
    await expect.poll(async () => {
      const s = await persistedState(page);
      const j = s.pro.agentJobs.find(x=>x.id==='message-check-1');
      return j && [j.type,j.delivery,j.deliveryError,['working','done'].includes(j.status)].join('|');
    }).toBe('inbox_sync|supabase||true');
    await expect(page.locator('#agentJobsPanel')).toContainText(/Checking messages|Messages checked/);
    await expect(page.locator('#agentJobsPanel')).not.toContainText(/invalid job type/i);
    await page.evaluate(() => document.getElementById('refreshAgentJobsBtn').click());
    await expect.poll(async () => {
      const s = await persistedState(page);
      const j = s.pro.agentJobs.find(x=>x.id==='message-check-1');
      return j && j.status;
    }).toBe('done');
    await expect(page.locator('#agentJobsPanel')).toContainText('Messages checked');
    await expect(page.locator('#agentJobsPanel')).toContainText(/Poshmark.*Needs sign in/i);
    await expect(page.locator('#agentJobsPanel')).not.toContainText(/invalid job type/i);
    let saved = await persistedState(page);
    expect(saved.pro.agentJobs.filter(j=>j.type==='inbox_sync')).toHaveLength(1);
    expect(saved.pro.inboxChannelStatus.Poshmark.status).toBe('needs_sign_in');
    const calls = await page.evaluate(() => window.__oldDb.calls.filter(c=>c.name==='flipscout_submit_agent_job').map(c=>c.args.p_job_type+':'+c.args.p_payload.type));
    expect(calls).toContain('inventory_sync:inbox_sync');
    // Relist approval still available and records once despite message job.
    await page.evaluate(() => { const b=document.querySelector('[data-agent-approve="old-relist-batch"]'); b.click(); b.click(); });
    await expect.poll(async () => {
      const s = await persistedState(page);
      const j = s.pro.agentJobs.find(x=>x.id==='old-relist-batch');
      return Boolean(j.payload.approval && j.payload.approval.grantedAt);
    }).toBe(true);
    saved = await persistedState(page);
    expect(saved.pro.agentJobs.filter(j=>j.type==='relist_stale')).toHaveLength(1);
    await page.reload();
    await expect(page.locator('.tabbar')).toBeVisible();
    await openTab(page, 'queue');
    await expect(page.locator('#agentJobsPanel')).toContainText('Messages checked');
    await expect(page.locator('#agentJobsPanel')).not.toContainText(/invalid job type/i);
    await expect(page.locator('[data-app-version]')).toHaveText('v52');
  });

  test('new inbox reply falls back to listing_help on old backend and worker priority uses payload type', async ({ page }) => {
    const state = exactState();
    state.pro.agentJobs = [];
    state.pro.inboxThreads = [{ id:'FB Marketplace:t1', externalId:'t1', channel:'FB Marketplace', itemId:'old-1', itemTitle:'Nike AF-1', buyerName:'Sam', listingUrl:'', threadUrl:'', unread:true, updatedAt:Date.now(), messages:[{id:'m1',externalId:'m1',from:'buyer',kind:'message',text:'Available?',status:'received',at:Date.now()}], draft:'' }];
    await gotoApp(page, { state, supabaseScript:oldSupabaseScript() });
    await openTab(page, 'inbox');
    await page.locator('[data-inbox-thread]').first().click();
    await page.locator('#inboxReplyDraft').fill('Yes, still available.');
    await page.locator('#queueInboxReplyBtn').dblclick();
    await expect.poll(async () => (await persistedState(page)).pro.agentJobs.filter(j=>j.type==='inbox_reply').length).toBe(1);
    const saved = await persistedState(page);
    expect(saved.pro.agentJobs[0].delivery).toBe('supabase');
    expect(saved.pro.agentJobs[0].deliveryError).toBe('');
    const calls = await page.evaluate(() => window.__oldDb.calls.filter(c=>c.name==='flipscout_submit_agent_job').map(c=>c.args.p_job_type+':'+c.args.p_payload.type));
    expect(calls).toContain('listing_help:inbox_reply');
    const out = execFileSync('python3', ['-c', `
import importlib.util, json
spec=importlib.util.spec_from_file_location('w','tools/agent_worker.py'); mod=importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
jobs=[{'job_type':'inventory_sync','payload':{'type':'inbox_sync'},'created_at':'1'},{'job_type':'listing_help','payload':{'type':'inbox_reply'},'created_at':'2'}]
print(json.dumps([mod.effective_job_type(j) for j in jobs]+[mod.job_priority(mod.effective_job_type(jobs[1])) < mod.job_priority(mod.effective_job_type(jobs[0]))]))
`], { cwd:path.join(__dirname,'..'), encoding:'utf8' });
    expect(JSON.parse(out)).toEqual(['inbox_sync','inbox_reply',true]);
  });

  test('nine AI refresh items clear after approve with readback and drawer empties', async ({ page }) => {
    const names = ['Nike AF-1','Khombu sandals','Nike Flyknit Lunar1+','Jordan Reveal','Magnolia prints','Nike React Element 55','Nike EXP-X14','Volkl skis','Scarpa boots'];
    const state = exactState();
    state.active = names.map((name,i)=>item({ id:'old-'+(i+1), name, askPrice:50+i*10, targetPrice:50+i*10, boughtFor:10, buyPrice:10, listedAt:Date.now()-(221-i*20)*DAY, platforms:['FB Marketplace'], channelStatus:{'FB Marketplace':'live'}, channelUrls:{'FB Marketplace':'https://www.facebook.com/marketplace/item/100'+i+'/'} }));
    state.pro.agentJobs = [{ id:'nine-relist', remoteId:'', type:'relist_stale', itemId:'old-1', title:'AI refresh repost 9 stagnant listings', platforms:['FB Marketplace'], status:'queued', delivery:'local_outbox', deliveryError:'', createdAt:Date.now()-120000, updatedAt:Date.now()-90000,
      payload:{ schema:'flipscout.agent_job.v2', type:'relist_stale', title:'AI refresh repost 9 stagnant listings', platforms:['FB Marketplace'], aiRefresh:true, staleAutomation:true, items:state.active.map(it=>({id:it.id,name:it.name,askPrice:it.askPrice,platforms:['FB Marketplace']})), approval:{requiredBeforePublish:true,grantedAt:null}, idempotencyKey:'relist_stale:nine' }, result:null, error:'' }];
    await gotoApp(page, { state, supabaseScript:oldSupabaseScript() });
    await openTab(page, 'active');
    await page.locator('#aiRefreshStaleBtn').click();
    await expect(page.locator('#modalBody')).toContainText('Previous batch waiting for your approval');
    await expect(page.locator('#modalBody')).toContainText('Already queued in Activity');
    await page.locator('#aiRefreshApproveStuckBtn').dblclick();
    await expect(page.locator('#modalBody')).toContainText('Approved and queued');
    await page.keyboard.press('Escape');
    await openTab(page, 'queue');
    for (let i=0;i<3;i++) { await page.evaluate(() => document.getElementById('refreshAgentJobsBtn')?.click()); await page.waitForTimeout(250); }
    await expect.poll(async () => {
      const s = await persistedState(page);
      const j = s.pro.agentJobs.find(x=>x.id==='nine-relist');
      return j && j.status;
    }).toBe('done');
    await expect(page.locator('#agentJobsPanel')).toContainText('Listings relisted');
    let saved = await persistedState(page);
    expect(saved.pro.agentJobs.filter(j=>j.type==='relist_stale')).toHaveLength(1);
    expect(saved.active.every(it=>it.aiRefreshClearedAt && Date.now()-it.listedAt < DAY)).toBe(true);
    await openTab(page, 'active');
    const staleBtn = page.locator('#aiRefreshStaleBtn');
    if (await staleBtn.count()) {
      await staleBtn.click();
      await expect(page.locator('#modalBody')).toContainText('No stagnant listings need action right now');
      await expect(page.locator('#modalBody')).not.toContainText(/Already queued|Previous batch waiting/);
      for (const n of names) await expect(page.locator('#modalBody')).not.toContainText(n);
    }
    await page.reload();
    await expect(page.locator('.tabbar')).toBeVisible();
    saved = await persistedState(page);
    expect(saved.active.every(it=>it.aiRefreshClearedAt)).toBe(true);
    expect(saved.pro.agentJobs.filter(j=>j.type==='relist_stale')).toHaveLength(1);
    const out = execFileSync('python3', ['-c', `
import importlib.util, json
spec=importlib.util.spec_from_file_location('w','tools/agent_worker.py'); mod=importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
payload={'aiRefresh':True,'items':[{'id':'a'},{'id':'b'}]}
good={'aiRefresh':True,'items':[{'itemId':'a','status':'done','url':'https://example.com/a'},{'itemId':'b','status':'blocked','error':'Needs sign in'}]}
bad={'aiRefresh':True,'items':[{'itemId':'a','status':'done'}]}
print(json.dumps({'good':mod.validate_ai_refresh_result(payload,good),'bad':mod.validate_ai_refresh_result(payload,bad)}))
`], { cwd:path.join(__dirname,'..'), encoding:'utf8' });
    const parsed = JSON.parse(out);
    expect(parsed.good).toEqual([]);
    expect(parsed.bad.length).toBeGreaterThan(0);
  });

  test('version and cache are v52', async () => {
    expect(fs.readFileSync(path.join(__dirname,'..','sw.js'),'utf8')).toContain('flipscout-cache-v52');
  });
});
