-- Project connections: only someone who may change a project can save a connection on it.
--
-- The rule from 003 ("users manage own project_connectors") only checked that a row named the signed-in user. Anyone who
-- knew a project id could save their own database connection on it. The app looks connections up by project, so builds
-- and deploys could be pointed at that database, and the real owner could not connect (one connection per project and
-- service).
--
-- These are RESTRICTIVE policies: they apply on top of every other policy on the table, including any this repository
-- does not know about. The service role is not affected (the server checks access itself). Safe to apply before the code
-- is deployed, and safe to run more than once.
--
-- To look for existing rows saved by someone who is not the owner (a teammate's row is legitimate, so check each one):
--   select c.id, c.project_id, c.service, c.user_id as saved_by, p.user_id as owner, c.connected_at
--   from project_connectors c join projects p on p.id = c.project_id
--   where c.user_id <> p.user_id;

-- Same answer as canEditRole in src/lib/project-access.ts, for the signed-in user only. SECURITY DEFINER so the check
-- does not depend on what row-level security lets this user read.
create or replace function public.can_edit_project(check_project_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.projects p
    where p.id = check_project_id
      and (
        p.user_id = auth.uid()
        or exists (
          select 1 from public.organization_members m
          where m.org_id = p.org_id and m.user_id = auth.uid() and m.role <> 'viewer'
        )
        or exists (
          select 1 from public.project_collaborators c
          where c.project_id = p.id and c.owner_id = p.user_id and c.collaborator_id = auth.uid()
            and c.status = 'accepted' and c.role = 'editor'
        )
      )
  );
$$;

grant execute on function public.can_edit_project(uuid) to anon, authenticated, service_role;

alter table public.project_connectors enable row level security;

drop policy if exists "connections only on projects you can change (insert)" on public.project_connectors;
create policy "connections only on projects you can change (insert)" on public.project_connectors
  as restrictive for insert to anon, authenticated
  with check (project_id is null or public.can_edit_project(project_id));

drop policy if exists "connections only on projects you can change (update)" on public.project_connectors;
create policy "connections only on projects you can change (update)" on public.project_connectors
  as restrictive for update to anon, authenticated
  using (true)
  with check (project_id is null or public.can_edit_project(project_id));
