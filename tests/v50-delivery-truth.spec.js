const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { gotoApp, makeState, openTab, persistedState, item } = require('./helpers/app');
const DAY = 86400000;
const CHANNELS = ['FB Marketplace','Poshmark','Mercari','eBay','Craigslist','Whatnot','StockX','GOAT','Grailed'];
const NAMES = ['Nike AF-1','Khombu sandals','Nike Flyknit Lunar1+','Jordan Reveal','Magnolia prints','Nike React Element 55','Nike EXP-X14','Volkl skis','Scarpa boots'];

function exactState() {
  const state = makeState();
  state.queue = [];
  state.active = NAMES.map((name,i)=>item({ id:'old-'+i, name, askPrice:26+i, targetPrice:26+i, listedAt:Date.now()-(200-i)*DAY,
    platforms:[i===0?'Poshmark':'FB Marketplace'], description:'current description '+i,
    channelUrls:{[i===0?'Poshmark':'FB Marketplace']:'https://example.com/listing/'+i}, listingUrl:'https://example.com/listing/'+i }));
  state.pro.linkedAccounts = {};
  CHANNELS.forEach(c => state.pro.linkedAccounts[c] = { status:'linked-via-muse', connectedAt:Date.now()-DAY, lastSyncedAt:Date.now()-3600000, importedCount:0, storefront:'kansala13' });
  state.pro.syncInbox = { code:'FS-TEST-SYNC-SECRET', createdAt:Date.now()-DAY, setupVerifiedAt:Date.now()-DAY }; state.pro.workerPairingVerifiedAt=Date.now(); state.pro.workerPairingFingerprint='81ec';
  state.pro.inboxLastCheckedAt = Date.now()-3600000;
  state.pro.inboxAutoCheckAt = Date.now();
  const fat = NAMES.map((name,i)=>({ id:'old-'+i, name, askPrice:65, description:'x'.repeat(3000), keywords:'y'.repeat(500),
    platforms:[i===0?'Poshmark':'FB Marketplace'], channelStatus:{[i===0?'Poshmark':'FB Marketplace']:'live'},
    channelUrls:{[i===0?'Poshmark':'FB Marketplace']:'https://example.com/listing/'+i}, listingUrl:'https://example.com/listing/'+i,
    platformListings:{[i===0?'Poshmark':'FB Marketplace']:{price:65,oldPrice:65,newPrice:65,url:'https://example.com/listing/'+i,approvalStop:'before_publish'}} }));
  state.pro.agentJobs = [
    { id:'message-check-v49', remoteId:'', type:'inbox_sync', itemId:'', title:'Check messages and offers', platforms:CHANNELS.slice(), status:'queued', delivery:'local_outbox', deliveryError:'invalid job type', createdAt:Date.now()-60000, updatedAt:Date.now()-30000,
      payload:{ schema:'flipscout.inbox_sync.v2', type:'inbox_sync', title:'Check messages and offers', platforms:CHANNELS.slice(), readOnly:true, automatic:true, priority:'routine', approval:{requiredBeforePublish:false,grantedAt:null}, items:fat, idempotencyKey:'inbox_sync:v49' }, result:null, error:'' },
    { id:'relist-v49', remoteId:'', type:'relist_stale', itemId:'old-0', title:'AI refresh repost 9 stagnant listings', platforms:['FB Marketplace','Poshmark'], status:'queued', delivery:'local_outbox', deliveryError:'', createdAt:Date.now()-120000, updatedAt:Date.now()-90000,
      payload:{ schema:'flipscout.agent_job.v2', type:'relist_stale', title:'AI refresh repost 9 stagnant listings', platforms:['FB Marketplace','Poshmark'], aiRefresh:true, staleAutomation:true, item:fat[0], items:fat, approval:{requiredBeforePublish:true,grantedAt:null}, idempotencyKey:'relist_stale:v49' }, result:null, error:'' },
  ];
  return state;
}

function backendScript() {
  return `
    window.__db = { jobs:{}, calls:[], getCount:0 };
    window.supabase = { createClient: function(){ return {
      auth:{ onAuthStateChange:function(){return{data:{subscription:{unsubscribe:function(){}}}}}, getSession:async function(){return{data:{session:null}}}, signOut:async function(){return{error:null}} },
      from:function(){return{select:function(){return this},eq:function(){return this},maybeSingle:async function(){return{data:null,error:null}},upsert:async function(){return{error:null}},delete:function(){return this}}},
      rpc:async function(name,args){
        window.__db.calls.push({name:name,args:JSON.parse(JSON.stringify(args||{}))});
        if(name==='flipscout_get_sync_imports') return {data:[],error:null};
        if(name==='flipscout_submit_agent_job'){
          var allowed=['post_everywhere','research_comps','price_check','listing_help','delist_everywhere','relist_stale','price_sync','inventory_sync'];
          if(allowed.indexOf(args.p_job_type)===-1) return {data:null,error:{message:'invalid job type'}};
          var existing=window.__db.jobs[args.p_client_job_id];
          if(!existing){
            existing={id:'remote-'+args.p_client_job_id,client_job_id:args.p_client_job_id,job_type:args.p_job_type,status:'queued',payload:args.p_payload,result:null,error:'',created_at:new Date().toISOString(),updated_at:new Date().toISOString()};
            window.__db.jobs[args.p_client_job_id]=existing;
          } else { existing.payload=args.p_payload; }
          return {data:[existing],error:null};
        }
        if(name==='flipscout_get_agent_jobs'){
          window.__db.getCount++;
          var rows=Object.values(window.__db.jobs).map(function(j){return JSON.parse(JSON.stringify(j));});
          rows.forEach(function(j){
            if(j.payload && j.payload.type==='inbox_sync'){
              if(window.__db.getCount<6){ j.status='queued'; }
              else if(window.__db.getCount===6){ j.status='working'; }
              else { j.status='done'; j.result={checkedAt:Date.now(),summary:'Messages checked',channelStatus:{'FB Marketplace':{status:'blocked',message:'Messenger not connected',checkedAt:Date.now()},Poshmark:{status:'needs_sign_in',message:'Poshmark account locked. Reset password to unlock.',checkedAt:Date.now()}},threads:[],sales:[]}; }
            }
            if(j.payload && j.payload.aiRefresh && j.payload.approval && j.payload.approval.grantedAt){
              j.status='done'; j.result={aiRefresh:true,checkedAt:Date.now(),summary:'AI refresh done',platforms:{'FB Marketplace':{status:'relisted'},Poshmark:{status:'blocked'}},items:(j.payload.items||[]).map(function(it,i){
                return i===0 ? {itemId:it.id,status:'blocked',error:'Poshmark account locked. Reset password to unlock.'}
                  : {itemId:it.id,status:'done',newPrice:26+i,url:'https://www.facebook.com/marketplace/item/910'+i+'/',channelUrls:{'FB Marketplace':'https://www.facebook.com/marketplace/item/910'+i+'/'},readback:true};
              })};
            }
          });
          return {data:rows,error:null};
        }
        if(name==='flipscout_update_agent_job'){
          var job=Object.values(window.__db.jobs).find(function(j){return j.id===args.p_job_id;}) || window.__db.jobs[args.p_client_job_id];
          if(job){ job.status=args.p_status; job.result=args.p_result; if(args.p_result && args.p_result.approval) job.payload.approval=Object.assign({},job.payload.approval||{},{grantedAt:args.p_result.approval.grantedAt}); }
          return {data:[job],error:null};
        }
        return {data:null,error:null};
      }
    }; } };
  `;
}

test.describe('v51 delivery truth and resubmit', () => {
  test('Grayson v49 waiting state: Refresh resubmits slim, shows Sent and Needs approval, copy details has delivery, approve clears', async ({ page }) => {
    await gotoApp(page, { state:exactState(), supabaseScript:backendScript() });
    await openTab(page, 'queue');
    // Auto resubmit on load/open may already send; Refresh must be idempotent.
    await page.evaluate(() => document.getElementById('refreshAgentJobsBtn').click());
    await expect.poll(async () => {
      const s = await persistedState(page);
      const m = s.pro.agentJobs.find(x=>x.id==='message-check-v49');
      const r = s.pro.agentJobs.find(x=>x.id==='relist-v49');
      return [m.delivery, Boolean(m.remoteId), r.delivery, Boolean(r.remoteId)].join('|');
    }).toBe('supabase|true|supabase|true');
    const panel = page.locator('#agentJobsPanel');
    await expect(panel).toContainText('Pairing verified for worker: Yes');
    await expect(panel).toContainText('Needs your approval');
    await expect(panel).toContainText('Approve queued batch');
    await expect(panel).not.toContainText(/invalid job type/i);

    const submits = await page.evaluate(() => window.__db.calls.filter(c=>c.name==='flipscout_submit_agent_job'));
    const inboxSubmit = submits.filter(c=>c.args.p_client_job_id==='message-check-v49').pop();
    expect(inboxSubmit.args.p_job_type).toBe('inventory_sync');
    expect(inboxSubmit.args.p_payload.type).toBe('inbox_sync');
    expect(JSON.stringify(inboxSubmit.args.p_payload)).not.toContain('x'.repeat(100));
    expect(JSON.stringify(inboxSubmit.args.p_payload).length).toBeLessThan(6000);
    const relistSubmit = submits.filter(c=>c.args.p_client_job_id==='relist-v49').pop();
    // Stale $65 prices refreshed to current readback prices (26..34), duplicate item slimmed.
    expect(relistSubmit.args.p_payload.items[1].askPrice).toBe(27);
    expect(relistSubmit.args.p_payload.items[1].platformListings['FB Marketplace'].price).toBe(27);
    expect(JSON.stringify(relistSubmit.args.p_payload.item).length).toBeLessThan(500);

    // Copy details includes delivery truth, not payload only.
    await page.evaluate(() => { window.__copied=''; Object.defineProperty(navigator,'clipboard',{value:{writeText:async t=>{window.__copied=t;}},configurable:true}); });
    await page.evaluate(() => { const d=document.querySelector('[data-agent-job="message-check-v49"] details'); if(d) d.open=true; document.querySelector('[data-agent-copy="message-check-v49"]').click(); });
    await expect.poll(() => page.evaluate(() => window.__copied)).toContain('"delivery": "supabase"');
    const copied = await page.evaluate(() => window.__copied);
    expect(copied).toContain('"clientJobId": "message-check-v49"');
    expect(copied).toContain('"transportType": "inventory_sync"');
    expect(copied).toContain('"lastSubmitAt"');
    expect(copied).not.toMatch(/invalid job type/i);

    // Repeat Refresh: no duplicate backend rows.
    await page.evaluate(() => document.getElementById('refreshAgentJobsBtn').click());
    await page.evaluate(() => document.getElementById('refreshAgentJobsBtn').click());
    await expect.poll(async () => {
      const s = await persistedState(page);
      return s.pro.agentJobs.find(x=>x.id==='message-check-v49').status;
    }).toBe('done');
    await expect(panel).toContainText('Messages checked');
    await expect(panel).toContainText(/Facebook Marketplace[\s\S]*Blocked/);
    await expect(panel).toContainText(/Messenger not connected/);
    await expect(panel).toContainText(/Poshmark[\s\S]*Needs sign in/);
    expect(await page.evaluate(() => Object.keys(window.__db.jobs).length)).toBe(2);

    // Approve relist once (double tap), worker done clears 8, AF1 blocked plainly.
    await page.evaluate(() => { const b=document.querySelector('[data-agent-approve="relist-v49"]'); b.click(); b.click(); });
    await expect.poll(async () => {
      const s = await persistedState(page);
      const j = s.pro.agentJobs.find(x=>x.id==='relist-v49');
      return [j.status, Boolean(j.payload.approval && j.payload.approval.grantedAt)].join('|');
    }).toBe('done|true');
    await page.evaluate(() => document.getElementById('refreshAgentJobsBtn').click());
    let saved = await persistedState(page);
    expect(saved.pro.agentJobs.filter(j=>j.type==='relist_stale')).toHaveLength(1);
    expect(saved.active.slice(1).every(it=>it.aiRefreshClearedAt)).toBe(true);
    expect(saved.active[0].aiRefreshBlocker).toMatch(/Poshmark account locked/);
    await page.reload();
    await expect(page.locator('.tabbar')).toBeVisible();
    saved = await persistedState(page);
    expect(saved.active.slice(1).every(it=>it.aiRefreshClearedAt)).toBe(true);
    await expect(page.locator('[data-app-version]')).toHaveText('v52');
  });

  test('version and cache are v52', async () => {
    expect(fs.readFileSync(path.join(__dirname,'..','sw.js'),'utf8')).toContain('flipscout-cache-v52');
  });
});
