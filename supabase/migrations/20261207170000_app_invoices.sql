-- One invoice per paid order, numbered 1, 2, 3... for each shop with no gaps or repeats, holding the details as they were at the time of sale.
-- Only the server can read or write it. Safe to run before the code is live, and twice.
create table if not exists public.app_invoices (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  order_id uuid not null unique references public.app_orders (id) on delete cascade,
  number integer not null check (number > 0),
  data jsonb not null,
  issued_at timestamptz not null default now(),
  unique (project_id, number)
);
alter table public.app_invoices enable row level security;
revoke all on public.app_invoices from anon, authenticated;

-- Gives the order its invoice number, or the one it already has. The lock makes two sales at the same moment take two different numbers.
create or replace function public.issue_invoice(p_project uuid, p_order uuid, p_data jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  perform pg_advisory_xact_lock(hashtext(p_project::text));
  select number into n from app_invoices where order_id = p_order;
  if n is not null then return n; end if;
  select coalesce(max(number), 0) + 1 into n from app_invoices where project_id = p_project;
  insert into app_invoices (project_id, order_id, number, data) values (p_project, p_order, n, p_data);
  return n;
end $$;
revoke all on function public.issue_invoice(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.issue_invoice(uuid, uuid, jsonb) to service_role;
