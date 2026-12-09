// The one table behind "Add login and database": each signed-in person's copy of the app's data. Safe to run twice. The rules are the security:
// a person can read and write only their own rows, and a visitor who is not signed in can do nothing at all.

export const LOGIN_MARK = 'wyber-login'

export const LOGIN_SQL = `
create table if not exists public.wyber_saved_data (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  key text not null check (char_length(key) <= 300),
  value text not null check (octet_length(value) <= 3000000),
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);
comment on table public.wyber_saved_data is '${LOGIN_MARK}';
alter table public.wyber_saved_data enable row level security;
drop policy if exists "people see and change only their own data" on public.wyber_saved_data;
create policy "people see and change only their own data" on public.wyber_saved_data
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on public.wyber_saved_data from anon;
grant select, insert, update, delete on public.wyber_saved_data to authenticated;
`.trimStart()
