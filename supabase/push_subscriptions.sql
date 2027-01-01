-- FlipScout optional push subscription storage.
-- Not live by itself. A backend sender with VAPID private key kept server
-- side is still required before lock screen notifications can be sent.
-- Run once in Supabase SQL Editor only when building that sender.

create table if not exists public.flipscout_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  sync_code_hash text not null,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (sync_code_hash, endpoint)
);

alter table public.flipscout_push_subscriptions enable row level security;
revoke all on table public.flipscout_push_subscriptions from public, anon, authenticated;
-- No anon policies on purpose. Subscription save and send should go through
-- server side functions that verify the pairing code hash and keep VAPID
-- private keys out of the browser and repo.
