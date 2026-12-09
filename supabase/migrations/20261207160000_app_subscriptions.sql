-- Subscriptions sold by published apps through the payment gateway. Same rules as app_orders: row-level security ON with no policy and no grants,
-- so only the server reads or writes it. Safe to run before the code is live, and twice.
create table if not exists public.app_subscriptions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  order_id uuid references public.app_orders (id) on delete set null,
  provider text not null check (provider in ('razorpay', 'stripe', 'dodo')),
  provider_ref text not null,
  item_key text not null,
  item_name text not null,
  amount bigint not null check (amount > 0),
  currency text not null,
  billing text not null check (billing in ('month', 'year')),
  email text,
  status text not null default 'active' check (status in ('active', 'past_due', 'cancelled')),
  cancel_at_period_end boolean not null default false,
  current_period_end timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, provider, provider_ref)
);
create index if not exists app_subscriptions_member_idx on public.app_subscriptions (project_id, lower(email));

alter table public.app_subscriptions enable row level security;
revoke all on public.app_subscriptions from anon, authenticated;
