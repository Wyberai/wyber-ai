-- One reorder reminder a buyer asked for by clicking the link in their receipt (the click is what proves the address is theirs). One per order.
-- Same rules as app_orders: row-level security ON with no policy, so only the server (service role) reads or writes it. Safe to run twice.
-- Nothing reads this table while NEXT_PUBLIC_APP_FUNCTIONS is off.

create table if not exists public.app_reminders (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.app_orders (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  email text not null,
  remind_at timestamptz not null,
  sent_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists app_reminders_due_idx on public.app_reminders (remind_at) where sent_at is null;

alter table public.app_reminders enable row level security;
