-- Social Studio, the rest: the competitor list and the visits each post's link brought. Server only, like social_studio.
create table if not exists public.competitor_watch (
  project_id uuid primary key references public.projects (id) on delete cascade,
  data       jsonb not null default '{}'::jsonb,
  next_at    timestamptz,
  updated_at timestamptz not null default now()
);
create index if not exists competitor_watch_next_at on public.competitor_watch (next_at) where next_at is not null;

create table if not exists public.social_clicks (
  id         bigint generated always as identity primary key,
  project_id uuid not null references public.projects (id) on delete cascade,
  card_id    text not null,
  at         timestamptz not null default now()
);
create index if not exists social_clicks_project on public.social_clicks (project_id);

alter table public.competitor_watch enable row level security;
alter table public.social_clicks enable row level security;
revoke all on public.competitor_watch from anon, authenticated;
revoke all on public.social_clicks from anon, authenticated;
grant all on public.competitor_watch to service_role;
grant all on public.social_clicks to service_role;
