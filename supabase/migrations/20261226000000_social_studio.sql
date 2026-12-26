-- Social Studio: one row per project holding the business profile and the board of posts.
-- Only the server reads or writes it, after checking that the person may edit the project.
create table if not exists public.social_studio (
  project_id uuid primary key references public.projects (id) on delete cascade,
  profile    jsonb,
  cards      jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.social_studio enable row level security;
revoke all on public.social_studio from anon, authenticated;
grant all on public.social_studio to service_role;
