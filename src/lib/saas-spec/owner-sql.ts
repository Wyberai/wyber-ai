// The database side of the owner console: who signed up, their plan, and pausing an account. The rules are the lock: only a
// confirmed account whose email the owner listed can read or change anything, whatever the screen shows.
// The file does not end in ".sql" for the same reason as the main script: it is run only when the owner decides to.

export const OWNER_SQL_PATH = 'backend/owner.sql.txt'

export const OWNER_SQL = `-- Owner console. Run this in the SQL editor of the Supabase project your product signs people in to. Safe to run again.
-- THEN add yourself (use the email you sign in to your product with):
--   insert into public.platform_owners (email) values ('you@yourcompany.com') on conflict do nothing;

create table if not exists public.platform_owners (email text primary key);
create table if not exists public.customer_accounts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  plan text not null default 'free' check (char_length(plan) <= 60),
  status text not null default 'active' check (status in ('active', 'paused')),
  paid_until date
);
alter table public.platform_owners enable row level security;
alter table public.customer_accounts enable row level security;
revoke all on public.platform_owners, public.customer_accounts from anon, authenticated;
-- Nobody reads or writes these directly: everything goes through the functions below, which check who is asking.
drop policy if exists "no direct access" on public.platform_owners;
create policy "no direct access" on public.platform_owners for all to authenticated using (false) with check (false);
drop policy if exists "no direct access" on public.customer_accounts;
create policy "no direct access" on public.customer_accounts for all to authenticated using (false) with check (false);

create or replace function public.is_platform_owner() returns boolean
language sql security definer set search_path = public stable
as $$
  select exists (
    select 1 from auth.users u join public.platform_owners o on lower(o.email) = lower(u.email)
    where u.id = auth.uid() and u.email_confirmed_at is not null
  )
$$;

create or replace function public.owner_customers()
returns table (user_id uuid, email text, joined timestamptz, last_seen timestamptz, plan text, status text, paid_until date)
language plpgsql security definer set search_path = public stable
as $$
begin
  if not public.is_platform_owner() then raise exception 'Only the owner can see this' using errcode = '42501'; end if;
  return query
    select u.id, u.email::text, u.created_at, u.last_sign_in_at, coalesce(a.plan, 'free'), coalesce(a.status, 'active'), a.paid_until
    from auth.users u left join public.customer_accounts a on a.user_id = u.id
    where not exists (select 1 from public.platform_owners o where lower(o.email) = lower(u.email))
    order by u.created_at desc
    limit 1000;
end $$;

create or replace function public.owner_set_customer(target uuid, new_plan text, new_status text, new_paid_until date default null)
returns void language plpgsql security definer set search_path = public
as $$
begin
  if not public.is_platform_owner() then raise exception 'Only the owner can change this' using errcode = '42501'; end if;
  insert into public.customer_accounts (user_id, plan, status, paid_until) values (target, new_plan, new_status, new_paid_until)
  on conflict (user_id) do update set plan = excluded.plan, status = excluded.status, paid_until = excluded.paid_until;
end $$;

create or replace function public.account_is_open() returns boolean
language sql security definer set search_path = public stable
as $$ select not exists (select 1 from public.customer_accounts where user_id = auth.uid() and status = 'paused') $$;

revoke execute on function public.owner_customers(), public.owner_set_customer(uuid, text, text, date), public.is_platform_owner(), public.account_is_open() from public, anon;
grant execute on function public.owner_customers(), public.owner_set_customer(uuid, text, text, date), public.is_platform_owner(), public.account_is_open() to authenticated;

-- Pausing really stops access: a paused account can neither read nor save what the added sign-in keeps for it.
do $$ begin
  if to_regclass('public.wyber_saved_data') is not null then
    execute 'drop policy if exists "people see and change only their own data" on public.wyber_saved_data';
    execute 'create policy "people see and change only their own data" on public.wyber_saved_data for all to authenticated
      using (user_id = auth.uid() and public.account_is_open()) with check (user_id = auth.uid() and public.account_is_open())';
  end if;
end $$;
`
