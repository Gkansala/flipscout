-- FlipScout v38 migration: allow unified inbox jobs on existing installs.
-- Run once in Supabase SQL Editor for project kiqajhfwldkmrlqtneit.
alter table public.flipscout_agent_jobs
  drop constraint if exists flipscout_agent_jobs_job_type_check;
alter table public.flipscout_agent_jobs
  add constraint flipscout_agent_jobs_job_type_check
  check (job_type in ('post_everywhere','research_comps','price_check','listing_help','delist_everywhere','relist_stale','price_sync','inventory_sync','inbox_sync','inbox_reply'));
-- Re-run supabase/agent_jobs.sql after this if flipscout_submit_agent_job still
-- rejects inbox_sync or inbox_reply, because that file now contains the widened
-- submit function validation too.
