-- ReelTalk state table. Run this once in the Supabase SQL editor.
-- The whole app state (movies, users, reviews, comments, poll) lives in
-- one JSONB row. Row Level Security is on with no public policies, so only
-- the server-side service-role key (kept in Vercel env vars, never in the
-- browser) can read or write it.
create table if not exists public.reeltalk_state (
  id integer primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.reeltalk_state enable row level security;
