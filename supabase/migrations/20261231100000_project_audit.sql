-- Who did what to a project. Written only by the server; readable only by the project's owner.
create table if not exists public.project_audit (
  id bigint generated always as identity primary key,
  project_id uuid not null references public.projects(id) on delete cascade,
  actor_id uuid not null,
  action text not null,
  detail jsonb not null default '{}'::jsonb,
  at timestamptz not null default now()
);
create index if not exists project_audit_project_at on public.project_audit (project_id, at desc);

alter table public.project_audit enable row level security;
revoke all on public.project_audit from anon, authenticated;
grant select on public.project_audit to authenticated;

drop policy if exists project_audit_owner_reads on public.project_audit;
create policy project_audit_owner_reads on public.project_audit for select to authenticated
  using (exists (select 1 from public.projects p where p.id = project_id and p.user_id = auth.uid()));
