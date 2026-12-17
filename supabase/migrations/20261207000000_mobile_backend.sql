-- Sign-in, cloud-saved records and push tokens for generated phone apps (the MOBILE_BACKEND switch; nothing reads these tables while it is off).
-- The people who sign in to a phone app are that app's own users, never WyberAi accounts, so they live in their own tables.
-- The phone talks only to /api/mobile-backend, which checks a signed token and always filters by project and user. Row-level security is ON with
-- no policy, so the browser/anon keys can read nothing here; only the server (service role) can. Safe to apply before the code is deployed, and safe to run twice.

create table if not exists public.mobile_app_users (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  email text not null,
  password_hash text not null,
  created_at timestamptz not null default now()
);
create unique index if not exists mobile_app_users_email_idx on public.mobile_app_users (project_id, lower(email));

create table if not exists public.mobile_app_records (
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id uuid not null references public.mobile_app_users (id) on delete cascade,
  entity text not null,
  id text not null,
  data jsonb not null default '{}'::jsonb,
  deleted boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (project_id, user_id, entity, id)
);
create index if not exists mobile_app_records_pull_idx on public.mobile_app_records (project_id, user_id, updated_at);

create table if not exists public.mobile_push_tokens (
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id uuid not null references public.mobile_app_users (id) on delete cascade,
  token text not null,
  platform text not null default 'unknown',
  updated_at timestamptz not null default now(),
  primary key (project_id, token)
);

alter table public.mobile_app_users enable row level security;
alter table public.mobile_app_records enable row level security;
alter table public.mobile_push_tokens enable row level security;
revoke all on public.mobile_app_users, public.mobile_app_records, public.mobile_push_tokens from anon, authenticated;
grant all on public.mobile_app_users, public.mobile_app_records, public.mobile_push_tokens to service_role;
