-- Run once in the SEPARATE Supabase project that holds customers' app data. Never in WyberAi's own database.
-- Row level security is on with no policies: the public key can do nothing. Only WyberAi's server, with the service key, reads or writes.
create table if not exists public.app_codes (
  project_id uuid not null, email text not null,
  code_hash text not null, expires_at timestamptz not null, tries int not null default 0,
  primary key (project_id, email)
);
create table if not exists public.app_members (
  project_id uuid not null, email text not null, added_at timestamptz not null default now(),
  primary key (project_id, email)
);
create table if not exists public.app_sessions (
  id uuid primary key, project_id uuid not null, email text not null,
  refresh_hash text not null, seen jsonb not null default '{}'::jsonb, expires_at timestamptz not null
);
create index if not exists app_sessions_person on public.app_sessions (project_id, email);
create table if not exists public.app_data (
  project_id uuid not null, key text not null check (char_length(key) <= 300),
  value text not null check (octet_length(value) <= 3000000),
  version bigint not null default 1, updated_at timestamptz not null default now(),
  primary key (project_id, key)
);
alter table public.app_codes enable row level security;
alter table public.app_members enable row level security;
alter table public.app_sessions enable row level security;
alter table public.app_data enable row level security;
revoke all on public.app_codes, public.app_members, public.app_sessions, public.app_data from anon, authenticated;
