const { test, expect } = require('@playwright/test');
const { gotoApp, makeState, openTab, persistedState } = require('./helpers/app');

function fakeAgentSupabase({ submitError = null, remoteJobs = [] } = {}) {
  return `
    window.__fakeSupabase = { rpcCalls: [], jobs: {} };
    window.supabase = {
      createClient: function () {
        return {
          auth: {
            onAuthStateChange: function () { return { data: { subscription: { unsubscribe: function () {} } } }; },
            getSession: async function () { return { data: { session: null } }; },
            signOut: async function () { return { error: null }; }
          },
          from: function () {
            return {
              select: function () { return this; },
              eq: function () { return this; },
              maybeSingle: async function () { return { data: null, error: null }; },
              upsert: async function () { return { error: null }; },
              delete: function () { return this; }
            };
          },
          rpc: async function (name, args) {
            window.__fakeSupabase.rpcCalls.push({ name: name, args: args });
            if (name === 'flipscout_get_sync_imports') return { data: [], error: null };
            if (name === 'flipscout_submit_agent_job') {
              var submitError = ${JSON.stringify(submitError)};
              if (submitError) return { data: null, error: submitError };
              var row={ id: 'remote-agent-job-1', client_job_id: args.p_client_job_id, job_type:args.p_job_type, status: 'queued', payload:args.p_payload, result:null, error:'' };
              window.__fakeSupabase.jobs[args.p_client_job_id]=row;
              return { data: [row], error: null };
            }
            if (name === 'flipscout_get_agent_jobs') return { data: ${JSON.stringify(remoteJobs)}.concat(Object.values(window.__fakeSupabase.jobs)), error: null };
            if (name === 'flipscout_update_agent_job') {
              var existing=window.__fakeSupabase.jobs[args.p_client_job_id] || { id: args.p_job_id, client_job_id: args.p_client_job_id, payload:{type:'post_everywhere',platforms:['eBay'],item:{id:'queue-racket'}} };
              existing.status=args.p_status; existing.result=args.p_result;
              window.__fakeSupabase.jobs[args.p_client_job_id]=existing;
              return { data: [existing], error: null };
            }
            return { data: null, error: null };
          }
        };
      }
    };
  `;
}

async function openQueuePrep(page) {
  await openTab(page, 'queue');
  await page.locator('[data-prep-queue-id="queue-racket"]').click();
  await page.locator('[data-prep-step-btn="3"]').click();
}

test.describe('backend Muse agent job inbox', () => {
  test('Post to all recommended marketplaces submits a background job with per platform copy and prices', { tag: '@smoke' }, async ({ page }) => {
    await gotoApp(page, { supabaseScript: fakeAgentSupabase() });
    await openQueuePrep(page);

    await expect(page.locator('#postEverywhereBtn')).toHaveText(/Post to all recommended marketplaces/);
    await page.locator('#postEverywhereBtn').click();

    await expect(page.locator('#toastMessage')).toContainText('Posting started');
    await expect(page.locator('#postChecklist')).toContainText('FB Marketplace');
    await expect(page.locator('#postChecklist')).toContainText('eBay');
    await expect(page.locator('#postChecklist')).toContainText('queued');

    const calls = await page.evaluate(() => window.__fakeSupabase.rpcCalls);
    const submit = calls.find((call) => call.name === 'flipscout_submit_agent_job');
    expect(submit).toBeTruthy();
    expect(submit.args.p_sync_code_hash).toHaveLength(64);
    expect(submit.args.p_job_type).toBe('post_everywhere');
    expect(submit.args.p_payload.schema).toBe('flipscout.agent_job.v2');
    expect(submit.args.p_payload.item.id).toBe('queue-racket');
    expect(submit.args.p_payload.platforms).toEqual(expect.arrayContaining(['FB Marketplace', 'eBay', 'Mercari']));
    expect(submit.args.p_payload.platformListings.eBay.price).toBe(126);
    expect(submit.args.p_payload.platformListings.eBay.copy).toContain('Queue Tennis Racket');
    expect(submit.args.p_payload.approval.requiredBeforePublish).toBe(true);

    const payloadText = JSON.stringify(submit.args.p_payload);
    expect(payloadText).not.toContain('TEST_GEMINI_SECRET_DO_NOT_EXPORT');
    expect(payloadText).not.toContain('FS-TEST-SYNC-SECRET');
    expect(payloadText).not.toContain('RAW_API_PHOTO_SECRET');
    expect(payloadText).not.toContain('apiPhoto');

    const saved = await persistedState(page);
    expect(saved.pro.agentJobs).toHaveLength(1);
    expect(saved.pro.agentJobs[0]).toMatchObject({
      type: 'post_everywhere',
      itemId: 'queue-racket',
      status: 'queued',
      delivery: 'supabase',
      remoteId: 'remote-agent-job-1',
    });
    expect(saved.queue[0].postChecklist.eBay).toMatchObject({ status: 'queued', price: 126 });
  });

  test('posting job stays in local outbox when Supabase agent inbox is not set up', async ({ page }) => {
    await gotoApp(page, {
      supabaseScript: fakeAgentSupabase({
        submitError: { message: 'Could not find the function public.flipscout_submit_agent_job in the schema cache' },
      }),
    });
    await openQueuePrep(page);
    await page.locator('#postEverywhereBtn').click();

    await expect(page.locator('#toastMessage')).toContainText(/saved here|Posting/);
    await expect(page.locator('#postChecklist')).toContainText('queued');
    const selectedStatuses = await page.locator('#postChecklist [data-post-status]').evaluateAll((els) => els.map((el) => el.value));
    expect(selectedStatuses.length).toBeGreaterThan(0);
    expect(selectedStatuses.every((status) => status === 'queued')).toBe(true);

    const saved = await persistedState(page);
    expect(saved.pro.agentJobs[0]).toMatchObject({
      type: 'post_everywhere',
      status: 'queued',
      delivery: 'local_outbox',
    });
    expect(saved.pro.agentJobs[0].deliveryError).toContain('flipscout_submit_agent_job');
  });

  test('agent job results update per marketplace status links and channel state', async ({ page }) => {
    const state = makeState();
    state.queue[0].postChecklist = {
      'FB Marketplace': { status: 'queued', price: 120 },
      eBay: { status: 'queued', price: 126 },
      Mercari: { status: 'queued', price: 120 },
    };
    state.pro.agentJobs = [{
      id: 'job-post-racket',
      remoteId: 'remote-post-racket',
      type: 'post_everywhere',
      itemId: 'queue-racket',
      title: 'Post Queue Tennis Racket everywhere sensible',
      platforms: ['FB Marketplace', 'eBay', 'Mercari'],
      status: 'working',
      delivery: 'supabase',
      createdAt: Date.now() - 60000,
      updatedAt: Date.now() - 30000,
      payload: { schema: 'flipscout.agent_job.v2', platforms: ['FB Marketplace', 'eBay', 'Mercari'] },
      result: null,
    }];

    await gotoApp(page, {
      state,
      supabaseScript: fakeAgentSupabase({
        remoteJobs: [{
          id: 'remote-post-racket',
          client_job_id: 'job-post-racket',
          job_type: 'post_everywhere',
          status: 'needs_approval',
          payload: { schema: 'flipscout.agent_job.v2', item: { id: 'queue-racket' }, platforms: ['FB Marketplace', 'eBay', 'Mercari'] },
          result: {
            summary: 'eBay draft is ready. Mercari needs approval. Facebook failed.',
            platforms: {
              'FB Marketplace': { status: 'failed', price: 120, error: 'Photo upload failed' },
              eBay: { status: 'posted', price: 126, url: 'https://www.ebay.com/itm/123456789' },
              Mercari: { status: 'needs_approval', price: 120, url: 'https://www.mercari.com/us/item/m123456789/' },
            },
          },
          error: '',
          created_at: new Date(Date.now() - 60000).toISOString(),
          updated_at: new Date().toISOString(),
        }],
      }),
    });

    await openTab(page, 'queue');
    await page.locator('#activityPanel > summary').click();
    await expect(page.locator('#agentJobsPanel')).toContainText('Needs you', { timeout: 10000 });
    await page.locator('#agentJobsPanel .activity-details summary').click();
    await expect(page.locator('#agentJobsPanel')).toContainText('eBay');
    await expect(page.locator('#agentJobsPanel')).toContainText('Posted');
    await expect(page.locator('#agentJobsPanel')).toContainText('Photo upload failed');
    await expect(page.locator('#agentJobsPanel a[href="https://www.ebay.com/itm/123456789"]')).toBeVisible();
    await expect(page.locator('#agentJobsPanel a[href="https://www.mercari.com/us/item/m123456789/"]')).toBeVisible();

    const saved = await persistedState(page);
    expect(saved.pro.agentJobs[0].status).toBe('needs_approval');
    expect(saved.queue[0].postChecklist.eBay).toMatchObject({ status: 'posted', url: 'https://www.ebay.com/itm/123456789' });
    expect(saved.queue[0].postChecklist.Mercari.status).toBe('needs_approval');
    expect(saved.queue[0].postChecklist['FB Marketplace']).toMatchObject({ status: 'failed', error: 'Photo upload failed' });
    expect(saved.queue[0].channelStatus.eBay).toBe('live');
  });

  test('Ask Muse stays collapsed secondary and can queue research work', async ({ page }) => {
    await gotoApp(page, { supabaseScript: fakeAgentSupabase() });
    await openTab(page, 'queue');

    await page.locator('#activityPanel > summary').click();
    const ask = page.locator('#askClaudePanel');
    await expect(ask).toBeVisible();
    await expect(ask.locator('#askClaudeBody')).toBeHidden();
    await ask.locator('summary').click();
    await expect(ask.locator('#askClaudeBody')).toBeVisible();

    await page.locator('#askClaudeType').selectOption('research_comps');
    await page.locator('#askClaudeItem').selectOption('queue-racket');
    await page.locator('#askClaudePrompt').fill('Find sold comps and tell me if $120 is right.');
    await page.locator('#askClaudeSubmitBtn').click();

    await expect(page.locator('#agentJobsPanel')).toContainText('Comp check waiting');
    await expect(page.locator('#agentJobsPanel')).toContainText('Sent, waiting for worker');
    await expect.poll(async () => (await persistedState(page)).pro.agentJobs[0].delivery).toBe('supabase');
    const saved = await persistedState(page);
    expect(saved.pro.agentJobs[0]).toMatchObject({
      type: 'research_comps',
      itemId: 'queue-racket',
      status: 'queued',
      delivery: 'supabase',
    });
    expect(saved.pro.agentJobs[0].payload.prompt).toContain('sold comps');
  });

  test('needs approval posting job can be approved back into the worker queue', async ({ page }) => {
    const state = makeState();
    state.pro.agentJobs = [{
      id: 'job-needs-approval',
      remoteId: 'remote-needs-approval',
      type: 'post_everywhere',
      itemId: 'queue-racket',
      title: 'Post Queue Tennis Racket everywhere sensible',
      platforms: ['eBay'],
      status: 'needs_approval',
      delivery: 'supabase',
      createdAt: Date.now() - 60000,
      updatedAt: Date.now() - 30000,
      payload: {
        schema: 'flipscout.agent_job.v2',
        item: { id: 'queue-racket', name: 'Queue Tennis Racket' },
        platforms: ['eBay'],
        approval: { requiredBeforePublish: true, grantedAt: null },
      },
      result: {
        summary: 'Draft ready for approval.',
        platforms: { eBay: { status: 'needs_approval', price: 126, url: 'https://www.ebay.com/itm/987654321' } },
      },
    }];

    await gotoApp(page, { state, supabaseScript: fakeAgentSupabase() });
    await openTab(page, 'queue');
    await page.locator('#activityPanel > summary').click();
    await page.locator('[data-agent-approve="job-needs-approval"]').click();
    await expect(page.locator('#agentJobsPanel')).toContainText('Waiting');
    const calls = await page.evaluate(() => window.__fakeSupabase.rpcCalls);
    const update = calls.find((call) => call.name === 'flipscout_update_agent_job');
    expect(update).toBeTruthy();
    expect(update.args.p_status).toBe('queued');
    expect(update.args.p_result.approval.grantedAt).toBeTruthy();

    const saved = await persistedState(page);
    expect(saved.pro.agentJobs[0].status).toBe('queued');
    expect(saved.pro.agentJobs[0].payload.approval.grantedAt).toBeTruthy();
    expect(saved.queue[0].postChecklist.eBay.status).toBe('queued');
  });
});
