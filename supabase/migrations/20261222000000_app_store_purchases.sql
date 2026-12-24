-- Who has paid for which ready-made app. Written only by the server.
create table if not exists public.app_store_purchases (
  user_id uuid not null references auth.users(id) on delete cascade,
  slug text not null,
  action text not null check (action in ('use', 'build')),
  status text not null default 'pending' check (status in ('pending', 'charged', 'done')),
  project_id uuid,
  created_at timestamptz not null default now(),
  primary key (user_id, slug, action)
);

alter table public.app_store_purchases enable row level security;
revoke all on public.app_store_purchases from anon, authenticated;
grant all on public.app_store_purchases to service_role;
