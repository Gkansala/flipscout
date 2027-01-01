-- FlipScout backend Muse agent job inbox.
-- Run once in Supabase SQL Editor. Safe to run again.
-- Reuses the private Connect Muse pairing code from the sync inbox.
-- The code itself is never stored or sent. Only its SHA-256 hash is stored.
-- Table access is revoked from anon/authenticated. Access is only through
-- the functions below, each requiring the code hash as a bearer capability.

create extension if not exists pgcrypto;

create table if not exists public.flipscout_agent_jobs (
  id uuid primary key default gen_random_uuid(),
  sync_code_hash text not null check (sync_code_hash ~ '^[a-f0-9]{64}$'),
  client_job_id text not null check (char_length(client_job_id) between 8 and 160),
  job_type text not null check (job_type in ('post_everywhere','research_comps','price_check','listing_help','delist_everywhere','relist_stale','price_sync','inventory_sync','inbox_sync','inbox_reply')),
  status text not null default 'queued' check (status in ('queued','working','done','failed','needs_approval')),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  result jsonb check (result is null or jsonb_typeof(result) = 'object'),
  error text not null default '' check (char_length(error) <= 2000),
  worker_id text not null default '' check (char_length(worker_id) <= 120),
  claimed_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '90 days'),
  unique (sync_code_hash, client_job_id)
);

-- v31 migration for existing installs: widen job_type check safely.
alter table public.flipscout_agent_jobs
  drop constraint if exists flipscout_agent_jobs_job_type_check;
alter table public.flipscout_agent_jobs
  add constraint flipscout_agent_jobs_job_type_check
  check (job_type in ('post_everywhere','research_comps','price_check','listing_help','delist_everywhere','relist_stale','price_sync','inventory_sync','inbox_sync','inbox_reply'));

create index if not exists flipscout_agent_jobs_queue_idx
  on public.flipscout_agent_jobs (sync_code_hash, status, created_at);

create index if not exists flipscout_agent_jobs_updated_idx
  on public.flipscout_agent_jobs (sync_code_hash, updated_at desc);

alter table public.flipscout_agent_jobs enable row level security;
revoke all on table public.flipscout_agent_jobs from anon, authenticated;

create or replace function public.flipscout_submit_agent_job(
  p_sync_code_hash text,
  p_client_job_id text,
  p_job_type text,
  p_payload jsonb
) returns table (
  id uuid,
  client_job_id text,
  job_type text,
  status text,
  payload jsonb,
  result jsonb,
  error text,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  if p_sync_code_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'invalid sync code hash';
  end if;
  if char_length(coalesce(p_client_job_id, '')) < 8 or char_length(p_client_job_id) > 160 then
    raise exception 'invalid client job id';
  end if;
  if p_job_type not in ('post_everywhere','research_comps','price_check','listing_help','delist_everywhere','relist_stale','price_sync','inventory_sync','inbox_sync','inbox_reply') then
    raise exception 'invalid job type';
  end if;
  if jsonb_typeof(p_payload) <> 'object' then
    raise exception 'payload must be a JSON object';
  end if;
  if pg_column_size(p_payload) > 1048576 then
    raise exception 'payload too large';
  end if;

  delete from public.flipscout_agent_jobs where expires_at < now();

  return query
  insert into public.flipscout_agent_jobs as j (
    sync_code_hash, client_job_id, job_type, payload
  ) values (
    p_sync_code_hash, p_client_job_id, p_job_type, p_payload
  )
  on conflict (sync_code_hash, client_job_id) do update
    set updated_at = j.updated_at
  returning
    j.id,
    j.client_job_id,
    j.job_type,
    j.status,
    j.payload,
    j.result,
    j.error,
    j.created_at,
    j.updated_at;
end;
$$;

create or replace function public.flipscout_get_agent_jobs(
  p_sync_code_hash text,
  p_limit integer default 50
) returns table (
  id uuid,
  client_job_id text,
  job_type text,
  status text,
  payload jsonb,
  result jsonb,
  error text,
  created_at timestamptz,
  updated_at timestamptz
)
language sql
security definer
set search_path = public
as $$
  select j.id, j.client_job_id, j.job_type, j.status, j.payload, j.result,
         j.error, j.created_at, j.updated_at
  from public.flipscout_agent_jobs j
  where j.sync_code_hash = p_sync_code_hash
    and j.expires_at > now()
  order by j.updated_at desc, j.created_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 100);
$$;

create or replace function public.flipscout_claim_agent_jobs(
  p_sync_code_hash text,
  p_worker_id text default 'claude-scheduled-worker',
  p_limit integer default 3
) returns table (
  id uuid,
  client_job_id text,
  job_type text,
  status text,
  payload jsonb,
  result jsonb,
  error text,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_sync_code_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'invalid sync code hash';
  end if;

  return query
  with candidates as (
    select j.id
    from public.flipscout_agent_jobs j
    where j.sync_code_hash = p_sync_code_hash
      and j.expires_at > now()
      and (
        j.status = 'queued'
        or (j.status = 'working' and j.claimed_at < now() - interval '45 minutes')
      )
    order by j.created_at asc
    limit least(greatest(coalesce(p_limit, 3), 1), 10)
    for update skip locked
  ), claimed as (
    update public.flipscout_agent_jobs j
    set status = 'working',
        worker_id = left(coalesce(nullif(trim(p_worker_id), ''), 'claude-scheduled-worker'), 120),
        claimed_at = now(),
        updated_at = now(),
        error = ''
    from candidates c
    where j.id = c.id
    returning j.id, j.client_job_id, j.job_type, j.status, j.payload,
              j.result, j.error, j.created_at, j.updated_at
  )
  select * from claimed;
end;
$$;

create or replace function public.flipscout_update_agent_job(
  p_sync_code_hash text,
  p_job_id uuid,
  p_client_job_id text,
  p_status text,
  p_result jsonb default null,
  p_error text default ''
) returns table (
  id uuid,
  client_job_id text,
  job_type text,
  status text,
  payload jsonb,
  result jsonb,
  error text,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_sync_code_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'invalid sync code hash';
  end if;
  if p_status not in ('queued','working','done','failed','needs_approval') then
    raise exception 'invalid job status';
  end if;
  if p_result is not null and jsonb_typeof(p_result) <> 'object' then
    raise exception 'result must be a JSON object';
  end if;
  if p_result is not null and pg_column_size(p_result) > 524288 then
    raise exception 'result too large';
  end if;

  return query
  update public.flipscout_agent_jobs j
  set status = p_status,
      result = coalesce(p_result, j.result),
      error = left(coalesce(p_error, ''), 2000),
      claimed_at = case when p_status = 'queued' then null else j.claimed_at end,
      completed_at = case
        when p_status in ('done','failed','needs_approval') then now()
        when p_status = 'queued' then null
        else j.completed_at
      end,
      updated_at = now()
  where j.sync_code_hash = p_sync_code_hash
    and (
      (p_job_id is not null and j.id = p_job_id)
      or (p_client_job_id is not null and j.client_job_id = p_client_job_id)
    )
  returning j.id, j.client_job_id, j.job_type, j.status, j.payload,
            j.result, j.error, j.created_at, j.updated_at;
end;
$$;

revoke all on function public.flipscout_submit_agent_job(text, text, text, jsonb) from public;
revoke all on function public.flipscout_get_agent_jobs(text, integer) from public;
revoke all on function public.flipscout_claim_agent_jobs(text, text, integer) from public;
revoke all on function public.flipscout_update_agent_job(text, uuid, text, text, jsonb, text) from public;

grant execute on function public.flipscout_submit_agent_job(text, text, text, jsonb) to anon, authenticated;
grant execute on function public.flipscout_get_agent_jobs(text, integer) to anon, authenticated;
grant execute on function public.flipscout_claim_agent_jobs(text, text, integer) to anon, authenticated;
grant execute on function public.flipscout_update_agent_job(text, uuid, text, text, jsonb, text) to anon, authenticated;
