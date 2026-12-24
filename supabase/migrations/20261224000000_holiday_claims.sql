-- Holiday offer (first project free until 5 January): one row per person who used it.
-- No foreign keys on purpose: deleting an account or a project must not give the offer back.
create table if not exists public.holiday_claims (
  email_hash text primary key,
  user_id    uuid not null unique,
  project_id uuid not null unique,
  ip_hash    text,
  device_id  text,
  attempts   int not null default 1,
  paid_at    timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists holiday_claims_ip on public.holiday_claims (ip_hash);
create index if not exists holiday_claims_device on public.holiday_claims (device_id);
create index if not exists holiday_claims_created on public.holiday_claims (created_at);

-- Only the server reads or writes it.
alter table public.holiday_claims enable row level security;
revoke all on public.holiday_claims from anon, authenticated;
grant all on public.holiday_claims to service_role;
