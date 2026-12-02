-- A person's own hosting account (today: a Vercel access token), so a project can be deployed into THEIR account instead of ours.
-- It holds a secret, so the browser has no access to this table at all: only the server reads it, after checking who is signed in.
-- Safe to apply before the code is deployed, and safe to run more than once.

create table if not exists public.user_hosting (
  user_id uuid not null references auth.users (id) on delete cascade,
  provider text not null check (provider in ('vercel')),
  token_encrypted text not null,
  hint text not null default '',
  updated_at timestamptz not null default now(),
  primary key (user_id, provider)
);

alter table public.user_hosting enable row level security;
revoke all on public.user_hosting from anon, authenticated;
grant all on public.user_hosting to service_role;
