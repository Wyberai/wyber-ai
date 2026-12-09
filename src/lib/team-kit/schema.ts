// Staff and client roles, a simple CRM and a client portal for an app on its owner's own Supabase database. Who may see what is decided by the
// database rules here, never by the screens. Tested against a real Postgres in schema.test.ts. Safe to run twice.
export const TEAM_SCHEMA_SQL = `
-- Who works in the business. Nobody can add themselves: the first owner is added from the Supabase SQL editor.
create table if not exists public.team_members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null check (role in ('owner', 'staff')),
  created_at timestamptz not null default now()
);

create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  email text not null default '' check (char_length(email) <= 254),
  phone text not null default '' check (char_length(phone) <= 30),
  user_id uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists clients_email on public.clients (lower(email)) where email <> '';

create table if not exists public.deals (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  stage text not null default 'lead' check (stage in ('lead', 'talking', 'quoted', 'won', 'lost')),
  value_minor bigint not null default 0 check (value_minor >= 0),
  follow_up date,
  created_at timestamptz not null default now()
);

create table if not exists public.client_notes (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 4000),
  shared_with_client boolean not null default false,
  author uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.client_requests (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 4000),
  status text not null default 'open' check (status in ('open', 'done')),
  created_at timestamptz not null default now()
);

-- The signed-in person's role, or null. Full rights so the rules can ask without reading each other in a circle.
create or replace function public.my_team_role() returns text language sql stable security definer set search_path = public as
$$ select role from public.team_members where user_id = auth.uid() $$;

create or replace function public.my_client_id() returns uuid language sql stable security definer set search_path = public as
$$ select id from public.clients where user_id = auth.uid() limit 1 $$;

-- A client's first sign-in: join their record to their account, but only when Supabase has confirmed they own that email address.
create or replace function public.claim_client() returns uuid language plpgsql security definer set search_path = public as $$
declare found uuid;
begin
  if auth.uid() is null then return null; end if;
  update public.clients c set user_id = auth.uid()
    from auth.users u
    where u.id = auth.uid() and u.email_confirmed_at is not null and c.user_id is null and c.email <> '' and lower(c.email) = lower(u.email);
  select id into found from public.clients where user_id = auth.uid() limit 1;
  return found;
end $$;

-- The owner adds a staff member by their email, after that person has created their account in the app.
create or replace function public.add_staff(member_email text) returns boolean language plpgsql security definer set search_path = public as $$
declare who uuid;
begin
  if public.my_team_role() is distinct from 'owner' then raise exception 'Only an owner can add staff.' using errcode = '42501'; end if;
  select id into who from auth.users where lower(email) = lower(member_email) and email_confirmed_at is not null;
  if who is null then return false; end if;
  insert into public.team_members (user_id, role) values (who, 'staff') on conflict (user_id) do nothing;
  return true;
end $$;

revoke all on function public.my_team_role(), public.my_client_id(), public.claim_client(), public.add_staff(text) from public, anon;
grant execute on function public.my_team_role(), public.my_client_id(), public.claim_client(), public.add_staff(text) to authenticated;

-- A changed email address takes the old person's access away until the new address is confirmed.
create or replace function public.unlink_changed_client() returns trigger language plpgsql as $$
begin
  if lower(new.email) is distinct from lower(old.email) then new.user_id := null; end if;
  return new;
end $$;
drop trigger if exists unlink_changed_client on public.clients;
create trigger unlink_changed_client before update on public.clients for each row execute function public.unlink_changed_client();

alter table public.team_members enable row level security;
alter table public.clients enable row level security;
alter table public.deals enable row level security;
alter table public.client_notes enable row level security;
alter table public.client_requests enable row level security;

-- Visitors who are not signed in get nothing at all.
revoke all on public.team_members, public.clients, public.deals, public.client_notes, public.client_requests from anon;
grant select, insert, update, delete on public.team_members, public.clients, public.deals, public.client_notes, public.client_requests to authenticated;

drop policy if exists team_read on public.team_members;
create policy team_read on public.team_members for select to authenticated using (user_id = auth.uid() or public.my_team_role() = 'owner');
drop policy if exists team_add on public.team_members;
create policy team_add on public.team_members for insert to authenticated with check (public.my_team_role() = 'owner');
drop policy if exists team_change on public.team_members;
create policy team_change on public.team_members for update to authenticated using (public.my_team_role() = 'owner' and user_id <> auth.uid()) with check (public.my_team_role() = 'owner');
drop policy if exists team_remove on public.team_members;
create policy team_remove on public.team_members for delete to authenticated using (public.my_team_role() = 'owner' and user_id <> auth.uid());

drop policy if exists clients_read on public.clients;
create policy clients_read on public.clients for select to authenticated using (public.my_team_role() is not null or user_id = auth.uid());
drop policy if exists clients_add on public.clients;
create policy clients_add on public.clients for insert to authenticated with check (public.my_team_role() is not null and user_id is null);
drop policy if exists clients_change on public.clients;
create policy clients_change on public.clients for update to authenticated using (public.my_team_role() is not null) with check (public.my_team_role() is not null);
drop policy if exists clients_remove on public.clients;
create policy clients_remove on public.clients for delete to authenticated using (public.my_team_role() = 'owner');

-- Deals are the business's own working notes: clients never see them.
drop policy if exists deals_read on public.deals;
create policy deals_read on public.deals for select to authenticated using (public.my_team_role() is not null);
drop policy if exists deals_add on public.deals;
create policy deals_add on public.deals for insert to authenticated with check (public.my_team_role() is not null);
drop policy if exists deals_change on public.deals;
create policy deals_change on public.deals for update to authenticated using (public.my_team_role() is not null) with check (public.my_team_role() is not null);
drop policy if exists deals_remove on public.deals;
create policy deals_remove on public.deals for delete to authenticated using (public.my_team_role() = 'owner');

drop policy if exists notes_read on public.client_notes;
create policy notes_read on public.client_notes for select to authenticated using (public.my_team_role() is not null or (shared_with_client and client_id = public.my_client_id()));
drop policy if exists notes_add on public.client_notes;
create policy notes_add on public.client_notes for insert to authenticated with check (public.my_team_role() is not null and author = auth.uid());
drop policy if exists notes_remove on public.client_notes;
create policy notes_remove on public.client_notes for delete to authenticated using (public.my_team_role() = 'owner' or author = auth.uid() and public.my_team_role() is not null);

drop policy if exists requests_read on public.client_requests;
create policy requests_read on public.client_requests for select to authenticated using (public.my_team_role() is not null or client_id = public.my_client_id());
drop policy if exists requests_add on public.client_requests;
create policy requests_add on public.client_requests for insert to authenticated with check (client_id = public.my_client_id() and status = 'open');
drop policy if exists requests_change on public.client_requests;
create policy requests_change on public.client_requests for update to authenticated using (public.my_team_role() is not null) with check (public.my_team_role() is not null);
`

export const TEAM_TABLES = ['team_members', 'clients', 'deals', 'client_notes', 'client_requests']

export const firstOwnerSql = (email: string) =>
  `insert into public.team_members (user_id, role)\nselect id, 'owner' from auth.users where lower(email) = lower('${email.replace(/'/g, "''")}')\non conflict (user_id) do update set role = 'owner';`
