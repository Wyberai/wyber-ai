-- Personal rules: one short document per user that the builder reads on every one of that user's builds, in every
-- project. Safe to apply before or after the code is deployed (the code does nothing while the table is missing), and
-- safe to run more than once.

create table if not exists public.user_rules (
  user_id uuid primary key references auth.users (id) on delete cascade,
  content text not null default '' check (char_length(content) <= 6000),
  enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.user_rules enable row level security;

drop policy if exists "users manage their own rules" on public.user_rules;
create policy "users manage their own rules" on public.user_rules
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

revoke all on public.user_rules from anon;
grant select, insert, update, delete on public.user_rules to authenticated;
grant all on public.user_rules to service_role;
