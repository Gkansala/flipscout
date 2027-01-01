-- FlipScout automated sync inbox. Run once in Supabase SQL Editor.
-- The sync code itself is never stored. Only its SHA-256 hash is stored.
-- Table access is revoked from anon/authenticated. Access is only through
-- the three functions below, each requiring the code hash as a bearer secret.

create extension if not exists pgcrypto;

create table if not exists public.flipscout_sync_imports (
  id uuid primary key default gen_random_uuid(),
  sync_code_hash text not null check (sync_code_hash ~ '^[a-f0-9]{64}$'),
  channel text not null default 'FB Marketplace' check (char_length(channel) between 1 and 80),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  status text not null default 'pending' check (status in ('pending','imported')),
  created_at timestamptz not null default now(),
  imported_at timestamptz,
  expires_at timestamptz not null default (now() + interval '30 days')
);

create index if not exists flipscout_sync_imports_pending_idx
  on public.flipscout_sync_imports (sync_code_hash, status, created_at);

alter table public.flipscout_sync_imports enable row level security;
revoke all on table public.flipscout_sync_imports from anon, authenticated;

create or replace function public.flipscout_post_sync_import(
  p_sync_code_hash text,
  p_channel text,
  p_payload jsonb
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if p_sync_code_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'invalid sync code hash';
  end if;
  if jsonb_typeof(p_payload) <> 'object' then
    raise exception 'payload must be a JSON object';
  end if;
  if pg_column_size(p_payload) > 2097152 then
    raise exception 'payload too large';
  end if;
  delete from public.flipscout_sync_imports where expires_at < now();
  insert into public.flipscout_sync_imports (sync_code_hash, channel, payload)
  values (p_sync_code_hash, left(coalesce(nullif(trim(p_channel), ''), 'FB Marketplace'), 80), p_payload)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.flipscout_get_sync_imports(
  p_sync_code_hash text
) returns table (
  id uuid,
  channel text,
  payload jsonb,
  created_at timestamptz
)
language sql
security definer
set search_path = public
as $$
  select i.id, i.channel, i.payload, i.created_at
  from public.flipscout_sync_imports i
  where i.sync_code_hash = p_sync_code_hash
    and i.status = 'pending'
    and i.expires_at > now()
  order by i.created_at asc
  limit 20;
$$;

create or replace function public.flipscout_ack_sync_imports(
  p_sync_code_hash text,
  p_ids uuid[]
) returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  update public.flipscout_sync_imports
  set status = 'imported', imported_at = now()
  where sync_code_hash = p_sync_code_hash
    and id = any(p_ids)
    and status = 'pending';
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.flipscout_post_sync_import(text, text, jsonb) from public;
revoke all on function public.flipscout_get_sync_imports(text) from public;
revoke all on function public.flipscout_ack_sync_imports(text, uuid[]) from public;
grant execute on function public.flipscout_post_sync_import(text, text, jsonb) to anon, authenticated;
grant execute on function public.flipscout_get_sync_imports(text) to anon, authenticated;
grant execute on function public.flipscout_ack_sync_imports(text, uuid[]) to anon, authenticated;
