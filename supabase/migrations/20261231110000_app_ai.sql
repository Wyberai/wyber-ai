-- AI inside customers' apps: each owner's switch, and the answers already paid for.
create table if not exists public.project_app_ai (
  project_id uuid primary key references public.projects(id) on delete cascade,
  enabled boolean not null default false,
  daily_limit int not null default 100,
  instructions text not null default '',
  prepaid int not null default 0,
  updated_at timestamptz not null default now()
);
alter table public.project_app_ai enable row level security;
-- Read and written by the server only, which checks ownership itself.
revoke all on public.project_app_ai from anon, authenticated;

-- Takes one answer: from those already paid for, or by charging one credit for the next block. One statement holds the row,
-- so two visitors at once can neither get a free answer nor be charged twice for the same one.
create or replace function public.app_ai_take(p_project uuid, p_block int)
returns text language plpgsql security definer set search_path = public as $$
declare v_owner uuid; v_paid int; v_new int;
begin
  select prepaid into v_paid from project_app_ai where project_id = p_project and enabled for update;
  if not found then return 'off'; end if;
  if v_paid > 0 then
    update project_app_ai set prepaid = prepaid - 1 where project_id = p_project;
    return 'ok';
  end if;
  select user_id into v_owner from projects where id = p_project;
  update profiles set credits = credits - 1, updated_at = now() where id = v_owner and coalesce(credits, 0) >= 1 returning credits into v_new;
  if v_new is null then return 'no-credit'; end if;
  insert into credit_usage (user_id, amount, reason, credits_before, credits_after) values (v_owner, 1, 'app-ai', v_new + 1, v_new);
  update project_app_ai set prepaid = p_block - 1 where project_id = p_project;
  return 'ok';
end $$;
-- An answer that failed goes back to what is already paid for, so the owner is not charged for nothing.
create or replace function public.app_ai_give_back(p_project uuid)
returns void language sql security definer set search_path = public as $$
  update project_app_ai set prepaid = prepaid + 1 where project_id = p_project;
$$;
revoke all on function public.app_ai_give_back(uuid) from public, anon, authenticated;
grant execute on function public.app_ai_give_back(uuid) to service_role;

revoke all on function public.app_ai_take(uuid, int) from public, anon, authenticated;
grant execute on function public.app_ai_take(uuid, int) to service_role;
