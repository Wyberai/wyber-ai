-- Full memory: separate facts about each person (project_id null) and about each project, kept until the person
-- removes them. Only the server reads and writes these. Safe to run more than once, before or after the code.

create table if not exists public.memory_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  project_id uuid references public.projects (id) on delete cascade,
  kind text not null default 'fact',
  content text not null check (char_length(content) between 1 and 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists memory_items_user on public.memory_items (user_id, updated_at desc) where project_id is null;
create index if not exists memory_items_project on public.memory_items (project_id, updated_at desc) where project_id is not null;

create table if not exists public.memory_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.memory_items enable row level security;
alter table public.memory_settings enable row level security;
revoke all on public.memory_items, public.memory_settings from anon, authenticated;
grant all on public.memory_items, public.memory_settings to service_role;
