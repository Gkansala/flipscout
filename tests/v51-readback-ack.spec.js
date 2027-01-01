const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { gotoApp, makeState, openTab, persistedState, item } = require('./helpers/app');
const DAY=86400000, CHANNELS=['FB Marketplace','Poshmark','Mercari','eBay','Craigslist','Whatnot','StockX','GOAT','Grailed'];
const NAMES=['Nike AF-1','Khombu sandals','Nike Flyknit Lunar1+','Jordan Reveal','Magnolia prints','Nike React Element 55','Nike EXP-X14','Volkl skis','Scarpa boots'];
function exactState(){
 const s=makeState(); s.queue=[];
 s.active=NAMES.map((name,i)=>item({id:'old-'+i,name,askPrice:26+i,targetPrice:26+i,listedAt:Date.now()-(200-i)*DAY,platforms:[i===0?'Poshmark':'FB Marketplace'],description:'current '+i,channelUrls:{[i===0?'Poshmark':'FB Marketplace']:'https://example.com/'+i},listingUrl:'https://example.com/'+i}));
 s.pro.syncInbox={code:'FS-TEST-SYNC-SECRET',createdAt:Date.now()-DAY,setupVerifiedAt:Date.now()-DAY}; s.pro.workerPairingVerifiedAt=Date.now(); s.pro.workerPairingFingerprint='81ec';
 s.pro.inboxLastCheckedAt=Date.now()-3600000; s.pro.inboxAutoCheckAt=Date.now();
 const fat=NAMES.map((name,i)=>({id:'old-'+i,name,askPrice:65,description:'x'.repeat(3000),platforms:[i===0?'Poshmark':'FB Marketplace'],channelStatus:{[i===0?'Poshmark':'FB Marketplace']:'live'},channelUrls:{[i===0?'Poshmark':'FB Marketplace']:'https://example.com/'+i},listingUrl:'https://example.com/'+i,platformListings:{[i===0?'Poshmark':'FB Marketplace']:{price:72,url:'https://example.com/'+i,approvalStop:'before_publish'}}}));
 s.pro.agentJobs=[
  {id:'message-check-v51',remoteId:'stale-remote',type:'inbox_sync',itemId:'',title:'Check messages and offers',platforms:CHANNELS,status:'queued',delivery:'supabase',deliveryError:'',createdAt:Date.now()-60000,updatedAt:Date.now()-30000,payload:{schema:'flipscout.inbox_sync.v2',type:'inbox_sync',title:'Check messages and offers',platforms:CHANNELS,readOnly:true,approval:{grantedAt:null},items:fat,idempotencyKey:'inbox:v51'},result:null,error:''},
  {id:'relist-v51',remoteId:'stale-relist',type:'relist_stale',itemId:'old-0',title:'AI refresh repost 9 stagnant listings',platforms:['FB Marketplace','Poshmark'],status:'queued',delivery:'supabase',deliveryError:'',createdAt:Date.now()-120000,updatedAt:Date.now()-90000,payload:{schema:'flipscout.agent_job.v2',type:'relist_stale',title:'AI refresh repost 9 stagnant listings',platforms:['FB Marketplace','Poshmark'],aiRefresh:true,item:fat[0],items:fat,approval:{requiredBeforePublish:true,grantedAt:Date.now()-10000},idempotencyKey:'relist:v51'},result:{approval:{grantedAt:Date.now()-10000}},error:''}
 ]; return s;
}
function script(mode){ return `
 window.__db={jobs:{},calls:[],mode:${JSON.stringify(mode)}};
 window.supabase={createClient:function(){return{
  auth:{onAuthStateChange:function(){return{data:{subscription:{unsubscribe:function(){}}}}},getSession:async function(){return{data:{session:null}}},signOut:async function(){return{error:null}}},
  from:function(){return{select:function(){return this},eq:function(){return this},maybeSingle:async function(){return{data:null,error:null}},upsert:async function(){return{error:null}},delete:function(){return this}}},
  rpc:async function(name,args){
   window.__db.calls.push({name:name,args:JSON.parse(JSON.stringify(args||{}))});
   if(name==='flipscout_get_sync_imports') return {data:[],error:null};
   if(name==='flipscout_submit_agent_job'){
     if(window.__db.mode==='rpc-error') return {data:null,error:{message:'submit exploded'}};
     var allowed=['post_everywhere','research_comps','price_check','listing_help','delist_everywhere','relist_stale','price_sync','inventory_sync'];
     if(allowed.indexOf(args.p_job_type)===-1) return {data:null,error:{message:'invalid job type'}};
     if(window.__db.mode==='success-no-row') return {data:[],error:null};
     if(window.__db.mode==='rotate-then-row' && args.p_client_job_id.indexOf('--r')===-1) return {data:[{id:'ghost',client_job_id:args.p_client_job_id,status:'queued'}],error:null};
     var row=window.__db.jobs[args.p_client_job_id];
     if(!row){row={id:'remote-'+args.p_client_job_id,client_job_id:args.p_client_job_id,job_type:args.p_job_type,status:'queued',payload:args.p_payload,result:null,error:'',created_at:new Date().toISOString(),updated_at:new Date().toISOString()};window.__db.jobs[args.p_client_job_id]=row;}
     return {data:[JSON.parse(JSON.stringify(row))],error:null};
   }
   if(name==='flipscout_get_agent_jobs') return {data:Object.values(window.__db.jobs).map(function(j){return JSON.parse(JSON.stringify(j));}),error:null};
   if(name==='flipscout_update_agent_job'){
     if(window.__db.mode==='success-no-row') return {data:[],error:null};
     var job=Object.values(window.__db.jobs).find(function(j){return j.id===args.p_job_id;})||window.__db.jobs[args.p_client_job_id];
     if(!job) return {data:[],error:null};
     job.status=args.p_status;job.result=args.p_result;return {data:[JSON.parse(JSON.stringify(job))],error:null};
   }
   return {data:null,error:null};
  }
 };}};
`;}
test.describe('v51 readback acknowledgement',()=>{
 test('success shaped submit with no backend row can never show Sent; diagnostics copied',async({page})=>{
  await gotoApp(page,{state:exactState(),supabaseScript:script('success-no-row')});
  await openTab(page,'queue');
  await page.evaluate(()=>document.getElementById('refreshAgentJobsBtn').click());
  await expect.poll(async()=>{const s=await persistedState(page);return s.pro.agentJobs.map(j=>[j.id,j.delivery,j.backendVerifiedAt||0,j.lastReadbackResult||''].join(':')).join('|');}).toContain('message-check-v51:local_outbox:0:absent');
  const panel=page.locator('#agentJobsPanel');
  await expect(panel).toContainText('Problem');
  await expect(panel).toContainText('Sent check failed. Tap Refresh to retry.');
  await expect(panel).not.toContainText('Sent, waiting for worker');
  await page.evaluate(()=>{window.__copied='';Object.defineProperty(navigator,'clipboard',{value:{writeText:async t=>{window.__copied=t;}},configurable:true});document.querySelector('[data-agent-copy="message-check-v51"]').click();});
  await expect.poll(()=>page.evaluate(()=>window.__copied)).toContain('"readbackResult": "absent"');
  const copied=await page.evaluate(()=>window.__copied);
  expect(copied).toContain('"submitResponseShape"');
  expect(copied).toContain('"pairingPresent": true');
  expect(copied).toContain('"userIdPresent"');
  expect(copied).toContain('"payloadBytes"');
  expect(copied).not.toContain('FS-TEST-SYNC-SECRET');
  const submits=await page.evaluate(()=>window.__db.calls.filter(c=>c.name==='flipscout_submit_agent_job'));
  expect(submits.some(c=>c.args.p_client_job_id.includes('--r'))).toBe(true);
  expect(submits.some(c=>c.args.p_payload.type==='inbox_sync' && c.args.p_job_type==='inventory_sync')).toBe(true);
 });
 test('rotated submit id reaches backend and only readback earns Sent, no duplicates',async({page})=>{
  await gotoApp(page,{state:exactState(),supabaseScript:script('rotate-then-row')});
  await openTab(page,'queue');
  await page.evaluate(()=>document.getElementById('refreshAgentJobsBtn').click());
  await expect.poll(async()=>{const s=await persistedState(page);return s.pro.agentJobs.map(j=>[j.delivery,Boolean(j.backendVerifiedAt),j.submitClientJobId||''].join(':')).join('|');}).toContain('supabase:true:message-check-v51--r');
  await expect(page.locator('#agentJobsPanel')).toContainText('Sent, waiting for worker');
  await page.evaluate(()=>document.getElementById('refreshAgentJobsBtn').click());
  await page.evaluate(()=>document.getElementById('refreshAgentJobsBtn').click());
  expect(await page.evaluate(()=>Object.keys(window.__db.jobs).length)).toBe(2);
  const s=await persistedState(page); expect(s.pro.agentJobs).toHaveLength(2);
 });
 test('RPC error shows Problem saved, never Sent',async({page})=>{
  await gotoApp(page,{state:exactState(),supabaseScript:script('rpc-error')});
  await openTab(page,'queue');
  await page.evaluate(()=>document.getElementById('refreshAgentJobsBtn').click());
  await expect(page.locator('#agentJobsPanel')).toContainText('Problem');
  await expect(page.locator('#agentJobsPanel')).not.toContainText('Sent, waiting for worker');
 });
 test('version and cache v52',async({page})=>{
  await gotoApp(page,{state:exactState(),supabaseScript:script('row')});
  await expect(page.locator('[data-app-version]')).toHaveText('v52');
  expect(fs.readFileSync(path.join(__dirname,'..','sw.js'),'utf8')).toContain('flipscout-cache-v52');
 });
});
