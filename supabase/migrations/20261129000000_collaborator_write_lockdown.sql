-- Team invites: only the server may write project_collaborators.
--
-- The old policies let any signed-in user write rows straight through the REST API:
--   * "owner manages collaborators" only checked owner_id = auth.uid(), never that the caller owns the project, so anyone
--     could add themselves as an accepted editor of any project id.
--   * "Collaborator can accept/decline" (019) let a person change ANY column of their own row (role, project_id, owner_id).
-- The app writes this table only with the service role (api/projects/[id]/collaborators and api/invites/accept).
--
-- BEFORE applying, look at who already has access. No code ever set an invite to 'accepted' before this change, so any
-- row returned here was added by hand or written directly by a user. Check each one, and delete what you did not add:
--   select c.id, c.project_id, c.owner_id, p.user_id as real_owner, c.collaborator_id, c.role, c.accepted_at
--   from project_collaborators c join projects p on p.id = c.project_id
--   where c.status = 'accepted';
--
-- Safe to run more than once.

alter table project_collaborators enable row level security;

drop policy if exists "Owner can manage collaborators" on project_collaborators;
drop policy if exists "owner manages collaborators" on project_collaborators;
drop policy if exists "Users manage own collaborators" on project_collaborators;
drop policy if exists "Collaborator can see own invite" on project_collaborators;
drop policy if exists "collaborator sees own invites" on project_collaborators;
drop policy if exists "Collaborator can accept/decline" on project_collaborators;
drop policy if exists "owner reads collaborators" on project_collaborators;
drop policy if exists "collaborator reads own rows" on project_collaborators;

create policy "owner reads collaborators" on project_collaborators
  for select using (auth.uid() = owner_id);
create policy "collaborator reads own rows" on project_collaborators
  for select using (auth.uid() = collaborator_id);

revoke insert, update, delete on project_collaborators from anon, authenticated;
grant select on project_collaborators to authenticated;
grant all on project_collaborators to service_role;

-- A shared project is readable only through a row its real owner created. The owner is named here too: one of the policies
-- dropped below also let owners read, so this holds even if no other owner policy exists in this database.
drop policy if exists "Collaborators can read shared projects" on projects;
drop policy if exists "collaborators can read shared projects" on projects;
create policy "collaborators can read shared projects" on projects
  for select using (
    auth.uid() = user_id
    or exists (
      select 1 from project_collaborators pc
      where pc.project_id = projects.id
        and pc.owner_id = projects.user_id
        and pc.collaborator_id = auth.uid()
        and pc.status = 'accepted'
    )
  );
