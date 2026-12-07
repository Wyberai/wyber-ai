-- Orders taken by published apps through the platform function gateway (the APP_FUNCTIONS switch; nothing reads this table while it is off).
-- A visitor to a published app is not a WyberAi account, so orders belong to the project. Row-level security is ON with no policy: the browser and
-- anon keys can read nothing here, and only the server (service role) writes it. Safe to apply before the code is deployed, and safe to run twice.

create table if not exists public.app_orders (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  provider text not null check (provider in ('razorpay', 'stripe', 'dodo')),
  provider_ref text,
  item_key text not null,
  item_name text not null,
  quantity integer not null check (quantity > 0),
  amount bigint not null check (amount > 0),
  currency text not null,
  email text,
  status text not null default 'created' check (status in ('created', 'paid', 'failed', 'mismatch')),
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index if not exists app_orders_project_idx on public.app_orders (project_id, created_at desc);
create unique index if not exists app_orders_provider_ref_idx on public.app_orders (project_id, provider, provider_ref) where provider_ref is not null;

alter table public.app_orders enable row level security;
