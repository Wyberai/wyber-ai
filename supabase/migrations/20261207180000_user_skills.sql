-- Personal skills: named instructions a person writes once, pulled into any of their builds, in any project, when the request calls for them.
-- (user_rules is the other half: the one document that applies to EVERY build.) Safe to apply before or after the code, and twice.
create table if not exists public.user_skills (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  description text not null default '' check (char_length(description) <= 500),
  triggers text not null default '' check (char_length(triggers) <= 300),
  instructions text not null check (char_length(instructions) between 1 and 6000),
  enabled boolean not null default true,
  updated_at timestamptz not null default now(),
  unique (user_id, name)
);
create index if not exists user_skills_user_idx on public.user_skills (user_id);

alter table public.user_skills enable row level security;
drop policy if exists "users manage their own skills" on public.user_skills;
create policy "users manage their own skills" on public.user_skills
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
revoke all on public.user_skills from anon;
grant select, insert, update, delete on public.user_skills to authenticated;
grant all on public.user_skills to service_role;

-- No more than 30 per person.
create or replace function public.limit_user_skills() returns trigger language plpgsql as $$
begin
  if (select count(*) from public.user_skills where user_id = new.user_id) >= 30 then
    raise exception 'You can keep up to 30 skills. Delete one first.';
  end if;
  return new;
end $$;
drop trigger if exists limit_user_skills on public.user_skills;
create trigger limit_user_skills before insert on public.user_skills for each row execute function public.limit_user_skills();
