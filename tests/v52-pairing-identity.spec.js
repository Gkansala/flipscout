const { test, expect } = require('@playwright/test');
const fs=require('fs'); const path=require('path'); const crypto=require('crypto');
const { gotoApp, makeState, openTab, persistedState } = require('./helpers/app');
function hash(code){return crypto.createHash('sha256').update(code.replace(/[^A-Za-z0-9]/g,'').toUpperCase()).digest('hex');}
function state(verified){
 const s=makeState(); s.queue=[]; s.active=[];
 s.pro.syncInbox={code:'FS-PHONE-AAAA-AAAA-AAAA',createdAt:Date.now(),setupVerifiedAt:Date.now()};
 if(!verified){s.pro.workerPairingVerifiedAt=null; s.pro.workerPairingFingerprint='';}
 if(verified){s.pro.workerPairingVerifiedAt=Date.now(); s.pro.workerPairingFingerprint=hash(s.pro.syncInbox.code).slice(-4);}
 s.pro.agentJobs=[{id:'relist-v52',remoteId:'',type:'relist_stale',itemId:'',title:'AI refresh repost 9 stagnant listings',platforms:['FB Marketplace'],status:'queued',delivery:'local_outbox',deliveryError:'',createdAt:Date.now()-60000,updatedAt:Date.now()-60000,payload:{type:'relist_stale',title:'AI refresh',platforms:['FB Marketplace'],aiRefresh:true,items:[{id:'old-0',name:'Nike AF-1'}],approval:{grantedAt:Date.now()-1000},idempotencyKey:'relist:v52'},result:{approval:{grantedAt:Date.now()-1000}},error:''}];
 return s;
}
// Fake backend partitioned by pairing hash: phone A rows invisible to worker B.
function script(workerCode){
 return `
 window.__db={byHash:{},calls:[]};
 window.supabase={createClient:function(){return{
  auth:{onAuthStateChange:function(){return{data:{subscription:{unsubscribe:function(){}}}}},getSession:async function(){return{data:{session:null}}},signOut:async function(){return{error:null}}},
  from:function(){return{select:function(){return this},eq:function(){return this},maybeSingle:async function(){return{data:null,error:null}},upsert:async function(){return{error:null}},delete:function(){return this}}},
  rpc:async function(name,args){
   window.__db.calls.push({name:name,hash:(args&&args.p_sync_code_hash||'').slice(-4)});
   var bucket=window.__db.byHash[args.p_sync_code_hash]=window.__db.byHash[args.p_sync_code_hash]||{};
   if(name==='flipscout_get_sync_imports') return {data:[],error:null};
   if(name==='flipscout_submit_agent_job'){
     var row={id:'remote-'+args.p_client_job_id,client_job_id:args.p_client_job_id,job_type:args.p_job_type,status:'queued',payload:args.p_payload,result:null,error:'',created_at:new Date().toISOString(),updated_at:new Date().toISOString()};
     bucket[args.p_client_job_id]=row; return {data:[JSON.parse(JSON.stringify(row))],error:null};
   }
   if(name==='flipscout_get_agent_jobs') return {data:Object.values(bucket).map(function(j){return JSON.parse(JSON.stringify(j));}),error:null};
   if(name==='flipscout_update_agent_job') return {data:[],error:null};
   return {data:null,error:null};
  }
 };}};
 window.__workerBucket=function(){return window.__db.byHash[${JSON.stringify(hash(workerCode))}]||{};};
 `;
}
test.describe('v52 pairing identity',()=>{
 test('phone pairing A worker pairing B: readback present but Sent impossible, identity card + test job + reenter',async({page})=>{
  await gotoApp(page,{state:state(false),supabaseScript:script('FS-WORKER-BBBB-BBBB-BBBB')});
  await openTab(page,'queue');
  await page.evaluate(()=>document.getElementById('refreshAgentJobsBtn').click());
  const panel=page.locator('#agentJobsPanel');
  await expect(panel).toContainText('Pairing verified for worker: No');
  await expect(panel).toContainText('Pairing fingerprint');
  await expect(panel).toContainText(hash('FS-PHONE-AAAA-AAAA-AAAA').slice(-4));
  await expect(panel).toContainText('kiqajhfwldkmrlqtneit');
  await expect(panel).toContainText('Problem');
  await expect(panel).not.toContainText('Sent, waiting for worker');
  // worker B sees nothing
  expect(await page.evaluate(()=>Object.keys(window.__workerBucket()).length)).toBe(0);
  // one tap test job exists and submits under phone pairing with fingerprint
  await page.evaluate(()=>document.getElementById('sendPairingTestBtn').click());
  await expect.poll(async()=>{const s=await persistedState(page);return s.pro.agentJobs.map(j=>j.title).join('|');}).toContain('Pairing test job');
  await expect(panel).not.toContainText('Sent, waiting for worker');
  // re-enter worker code migrates queued jobs to worker pairing and verifies via heartbeat row seeded there
  await page.evaluate((workerHash)=>{
    window.__db.byHash[workerHash]={'worker-heartbeat-1':{id:'hb1',client_job_id:'worker-heartbeat-1',job_type:'listing_help',status:'done',payload:{type:'listing_help',title:'Worker pairing check',source:'worker',workerFingerprint:workerHash.slice(-4)},result:{summary:'ok',workerFingerprint:workerHash.slice(-4)},error:'',created_at:new Date().toISOString(),updated_at:new Date().toISOString()}};
  },hash('FS-WORKER-BBBB-BBBB-BBBB'));
  await page.evaluate(()=>{document.getElementById('activityPanel').open=true;document.getElementById('pairingCodeInput').value='FS-WORKER-BBBB-BBBB-BBBB';});
  await page.evaluate(()=>document.getElementById('savePairingCodeBtn').click());
  await expect(panel).toContainText('Pairing verified for worker: Yes');
  await expect(panel).toContainText('Sent, waiting for worker');
  expect(await page.evaluate(()=>Object.keys(window.__workerBucket()).length)).toBeGreaterThan(1);
 });
 test('worker heartbeat visible to phone verifies pairing and earns Sent',async({page})=>{
  const s=state(false);
  await gotoApp(page,{state:s,supabaseScript:script('FS-PHONE-AAAA-AAAA-AAAA')});
  await page.evaluate((h)=>{
    window.__db.byHash[h]={'worker-heartbeat-1':{id:'hb1',client_job_id:'worker-heartbeat-1',job_type:'listing_help',status:'done',payload:{type:'listing_help',title:'Worker pairing check',source:'worker',workerFingerprint:h.slice(-4)},result:{summary:'ok'},error:'',created_at:new Date().toISOString(),updated_at:new Date().toISOString()}};
  },hash('FS-PHONE-AAAA-AAAA-AAAA'));
  await openTab(page,'queue');
  await page.evaluate(()=>document.getElementById('refreshAgentJobsBtn').click());
  await expect(page.locator('#agentJobsPanel')).toContainText('Pairing verified for worker: Yes');
  await expect(page.locator('#agentJobsPanel')).toContainText('Sent, waiting for worker');
 });
 test('version and cache v52',async({page})=>{
  await gotoApp(page,{state:state(true),supabaseScript:script('FS-PHONE-AAAA-AAAA-AAAA')});
  await expect(page.locator('[data-app-version]')).toHaveText('v52');
  expect(fs.readFileSync(path.join(__dirname,'..','sw.js'),'utf8')).toContain('flipscout-cache-v52');
 });
});
