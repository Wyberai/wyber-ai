// The database for a booking business, in the owner's own Supabase: services, bookings, payments and invoices, with
// access rules. A vetted starting point instead of rules written afresh by a model each time. Safe to run again.

export const BOOKING_SCHEMA_SQL = `
-- Who runs the business. Nobody can add themselves: the first row is added from the Supabase SQL editor or by setup.
create table if not exists public.business_owners (
  user_id uuid primary key references auth.users (id) on delete cascade
);

create table if not exists public.services (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  price_paise integer not null check (price_paise > 0),
  duration_minutes integer not null default 30 check (duration_minutes between 5 and 1440),
  active boolean not null default true
);

create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  service_id uuid not null references public.services (id),
  starts_at timestamptz not null,
  amount_paise integer not null default 0,
  status text not null default 'pending' check (status in ('pending', 'paid', 'cancelled')),
  payment_order_id text,
  created_at timestamptz not null default now()
);
-- Who to expect, so the business can recognise and reach the customer. Added separately so that running this again
-- also brings an earlier table up to date.
alter table public.bookings add column if not exists customer_name text not null default '' check (char_length(customer_name) <= 80);
alter table public.bookings add column if not exists customer_phone text not null default '' check (char_length(customer_phone) <= 20);
-- When each booking ends, fixed when it is made: changing a service's length later does not move earlier bookings.
alter table public.bookings add column if not exists ends_at timestamptz;
update public.bookings b set ends_at = b.starts_at + make_interval(mins => s.duration_minutes) from public.services s where s.id = b.service_id and b.ends_at is null;
-- One live booking per service and start time.
create unique index if not exists bookings_slot on public.bookings (service_id, starts_at) where status <> 'cancelled';

create table if not exists public.invoices (
  number bigint generated always as identity primary key,
  booking_id uuid not null unique references public.bookings (id),
  customer_id uuid not null references auth.users (id),
  amount_paise integer not null,
  issued_at timestamptz not null default now()
);

-- Every payment notice received, so that a repeated one changes nothing.
create table if not exists public.payment_events (
  event_id text primary key,
  booking_id uuid,
  outcome text not null default '',
  received_at timestamptz not null default now()
);

create or replace function public.is_business_owner() returns boolean
language sql security definer set search_path = public stable
as $$ select exists (select 1 from public.business_owners o where o.user_id = auth.uid()) $$;

-- The price, the customer and the starting status come from the database, whatever the app sends.
create or replace function public.prepare_booking() returns trigger
language plpgsql security definer set search_path = public
as $$
declare price integer; length integer;
begin
  select s.price_paise, s.duration_minutes into price, length from public.services s where s.id = new.service_id and s.active;
  if price is null then raise exception 'That service is not available'; end if;
  if new.starts_at <= now() then raise exception 'Choose a time in the future'; end if;
  new.ends_at := new.starts_at + make_interval(mins => length);
  -- Bookings for one service are taken one at a time, so two people cannot both find the same time free.
  perform pg_advisory_xact_lock(hashtextextended(new.service_id::text, 0));
  if exists (select 1 from public.bookings b where b.service_id = new.service_id and b.status <> 'cancelled' and b.starts_at < new.ends_at and b.ends_at > new.starts_at) then
    raise exception 'That time overlaps another booking' using errcode = 'exclusion_violation';
  end if;
  new.amount_paise := price;
  new.status := 'pending';
  new.payment_order_id := null;
  if auth.uid() is not null then new.customer_id := auth.uid(); end if;
  return new;
end $$;
drop trigger if exists prepare_booking on public.bookings;
create trigger prepare_booking before insert on public.bookings for each row execute function public.prepare_booking();

-- Customers may only cancel a booking that is not paid. Everything else is for the server.
create or replace function public.cancel_booking(booking uuid) returns boolean
language plpgsql security definer set search_path = public
as $$
begin
  update public.bookings set status = 'cancelled'
   where id = booking and status = 'pending' and (customer_id = auth.uid() or public.is_business_owner());
  return found;
end $$;

-- Called only by the payment webhook. One transaction: record the notice, check the amount, mark paid, issue an invoice.
create or replace function public.record_payment(p_event_id text, p_booking_id uuid, p_order_id text, p_amount integer, p_currency text) returns text
language plpgsql security definer set search_path = public
as $$
declare b public.bookings%rowtype; result text;
begin
  insert into public.payment_events (event_id, booking_id) values (p_event_id, p_booking_id) on conflict (event_id) do nothing;
  if not found then return 'duplicate'; end if;
  select * into b from public.bookings where id = p_booking_id for update;
  if not found then result := 'unknown-booking';
  elsif b.status = 'paid' then result := 'already-paid';
  elsif b.payment_order_id is distinct from p_order_id then result := 'wrong-order';
  elsif p_currency <> 'INR' or p_amount <> b.amount_paise then result := 'wrong-amount';
  elsif b.status = 'cancelled' then result := 'paid-after-cancel';
  else
    update public.bookings set status = 'paid' where id = b.id;
    insert into public.invoices (booking_id, customer_id, amount_paise) values (b.id, b.customer_id, b.amount_paise);
    result := 'paid';
  end if;
  update public.payment_events set outcome = result where event_id = p_event_id;
  return result;
end $$;

alter table public.business_owners enable row level security;
alter table public.services enable row level security;
alter table public.bookings enable row level security;
alter table public.invoices enable row level security;
alter table public.payment_events enable row level security;

revoke all on public.business_owners, public.services, public.bookings, public.invoices, public.payment_events from anon, authenticated;
grant select on public.services to anon, authenticated;
grant insert, update, delete on public.services to authenticated;
grant select on public.bookings, public.invoices, public.payment_events, public.business_owners to authenticated;
grant insert (service_id, starts_at, customer_name, customer_phone) on public.bookings to authenticated;
grant all on public.business_owners, public.services, public.bookings, public.invoices, public.payment_events to service_role;

revoke execute on function public.record_payment(text, uuid, text, integer, text) from public, anon, authenticated;
grant execute on function public.record_payment(text, uuid, text, integer, text) to service_role;
revoke execute on function public.cancel_booking(uuid) from public, anon;
grant execute on function public.cancel_booking(uuid) to authenticated;
grant execute on function public.is_business_owner() to anon, authenticated, service_role;

drop policy if exists "anyone sees active services" on public.services;
create policy "anyone sees active services" on public.services for select using (active or public.is_business_owner());
drop policy if exists "owner manages services" on public.services;
create policy "owner manages services" on public.services for all to authenticated using (public.is_business_owner()) with check (public.is_business_owner());

drop policy if exists "see own bookings" on public.bookings;
create policy "see own bookings" on public.bookings for select to authenticated using (customer_id = auth.uid() or public.is_business_owner());
drop policy if exists "book for yourself" on public.bookings;
create policy "book for yourself" on public.bookings for insert to authenticated with check (customer_id = auth.uid());

drop policy if exists "see own invoices" on public.invoices;
create policy "see own invoices" on public.invoices for select to authenticated using (customer_id = auth.uid() or public.is_business_owner());
drop policy if exists "owner sees payment notices" on public.payment_events;
create policy "owner sees payment notices" on public.payment_events for select to authenticated using (public.is_business_owner());
drop policy if exists "see whether you are an owner" on public.business_owners;
create policy "see whether you are an owner" on public.business_owners for select to authenticated using (user_id = auth.uid());
`
