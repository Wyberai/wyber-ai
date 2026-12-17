// The real database for a generated SaaS: the same records the product shows, in the owner's own Supabase, separated by
// workspace and limited by role. Written from the product model by fixed code, never by the AI.
//
// The file it goes into deliberately does not end in ".sql": the editor runs new .sql files on a connected database by
// itself, and this one must only be run when the owner decides to.

import type { AppEntity, AppField, AppModel } from '../app-spec/types'

export const BACKEND_SQL_PATH = 'backend/database.sql.txt'

const RESERVED = new Set(['id', 'workspace_id', 'created_at', 'updated_at', 'user', 'order', 'group', 'select', 'table', 'check', 'primary', 'references', 'default', 'column', 'desc', 'asc', 'limit', 'offset', 'where', 'from', 'to', 'all', 'and', 'or', 'not', 'null', 'unique', 'constraint', 'end', 'case', 'when', 'then', 'else', 'do', 'for', 'in', 'on', 'as', 'is'])

const word = (s: string): string => s.toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'x'
const literal = (s: string): string => `'${s.replace(/'/g, "''")}'`

/** Distinct, safe names for a list of ids. */
function names(ids: string[], reserved: Set<string> = new Set()): Map<string, string> {
  const used = new Set<string>()
  return new Map(ids.map(id => {
    let name = word(id)
    if (reserved.has(name) || /^[0-9]/.test(name)) name = `f_${name}`
    for (let n = 2; used.has(name); n++) name = `${word(id)}_${n}`
    used.add(name)
    return [id, name]
  }))
}

function columnType(f: AppField, column: string): string {
  if (f.type === 'number' || f.type === 'money') return 'numeric'
  if (f.type === 'date') return 'date'
  if (f.type === 'checkbox') return 'boolean not null default false'
  if (f.type === 'ref') return 'uuid'
  if (f.type === 'select' && f.options?.length) return `text check (${column} in (${f.options.map(literal).join(', ')}))`
  return `text check (char_length(${column}) <= ${f.type === 'longtext' ? 20000 : 500})`
}

const FOUNDATION = `-- Workspaces and who belongs to them.
create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  created_at timestamptz not null default now()
);
create table if not exists public.workspace_members (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('owner', 'admin', 'member', 'viewer')),
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

-- The signed-in person's role in a workspace, or null.
create or replace function public.my_role(ws uuid) returns text
language sql security definer set search_path = public stable
as $$ select role from public.workspace_members where workspace_id = ws and user_id = auth.uid() $$;

-- The only way to create a workspace: whoever creates it becomes its owner.
create or replace function public.create_workspace(workspace_name text) returns uuid
language plpgsql security definer set search_path = public
as $$
declare ws uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  insert into public.workspaces (name) values (workspace_name) returning id into ws;
  insert into public.workspace_members (workspace_id, user_id, role) values (ws, auth.uid(), 'owner');
  return ws;
end $$;

-- A record can never be moved to another workspace.
create or replace function public.keep_workspace() returns trigger language plpgsql
as $$ begin
  if new.workspace_id is distinct from old.workspace_id then raise exception 'A record cannot change workspace'; end if;
  new.updated_at := now();
  return new;
end $$;

alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
revoke all on public.workspaces, public.workspace_members from anon, authenticated;
grant select, update, delete on public.workspaces to authenticated;
grant select, insert, update, delete on public.workspace_members to authenticated;
grant all on public.workspaces, public.workspace_members to service_role;
revoke execute on function public.create_workspace(text) from public, anon;
grant execute on function public.create_workspace(text) to authenticated;
grant execute on function public.my_role(uuid) to authenticated, service_role;

drop policy if exists "see my workspaces" on public.workspaces;
create policy "see my workspaces" on public.workspaces for select to authenticated using (public.my_role(id) is not null);
drop policy if exists "managers rename" on public.workspaces;
create policy "managers rename" on public.workspaces for update to authenticated using (public.my_role(id) in ('owner', 'admin')) with check (public.my_role(id) in ('owner', 'admin'));
drop policy if exists "owner deletes" on public.workspaces;
create policy "owner deletes" on public.workspaces for delete to authenticated using (public.my_role(id) = 'owner');

drop policy if exists "see my team" on public.workspace_members;
create policy "see my team" on public.workspace_members for select to authenticated using (public.my_role(workspace_id) is not null);
-- Owners manage everyone. Admins manage the team but can neither create nor touch an owner.
drop policy if exists "managers add" on public.workspace_members;
create policy "managers add" on public.workspace_members for insert to authenticated
  with check (public.my_role(workspace_id) = 'owner' or (public.my_role(workspace_id) = 'admin' and role <> 'owner'));
drop policy if exists "managers change" on public.workspace_members;
create policy "managers change" on public.workspace_members for update to authenticated
  using (user_id <> auth.uid() and (public.my_role(workspace_id) = 'owner' or (public.my_role(workspace_id) = 'admin' and role <> 'owner')))
  with check (public.my_role(workspace_id) = 'owner' or (public.my_role(workspace_id) = 'admin' and role <> 'owner'));
drop policy if exists "managers remove" on public.workspace_members;
create policy "managers remove" on public.workspace_members for delete to authenticated
  using (user_id <> auth.uid() and (public.my_role(workspace_id) = 'owner' or (public.my_role(workspace_id) = 'admin' and role <> 'owner')));
`

export function renderBackendSql(model: Pick<AppModel, 'appName' | 'entities'>): string {
  const tables = names(model.entities.map(e => e.id))
  const table = (id: string) => `public.app_${tables.get(id)}`
  const columns = new Map<AppEntity, Map<string, string>>(model.entities.map(e => [e, names(e.fields.map(f => f.id), RESERVED)]))

  const creates = model.entities.map(e => {
    const cols = e.fields.map(f => {
      const column = columns.get(e)!.get(f.id)!
      return `  ${column} ${columnType(f, column)},`
    })
    return `create table if not exists ${table(e.id)} (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
${cols.join('\n')}
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, workspace_id)
);`
  })

  // Links between records are added after every table exists. Including the workspace in the link means a record can
  // only point at a record of its own workspace.
  const links = model.entities.flatMap(e => e.fields.filter(f => f.type === 'ref' && f.ref && tables.has(f.ref)).map(f => {
    const column = columns.get(e)!.get(f.id)!
    const constraint = `${tables.get(e.id)}_${column}_link`.slice(0, 60)
    return `do $$ begin
  if not exists (select 1 from pg_constraint where conname = '${constraint}') then
    alter table ${table(e.id)} add constraint ${constraint} foreign key (${column}, workspace_id)
      references ${table(f.ref!)} (id, workspace_id) on delete set null (${column});
  end if;
end $$;`
  }))

  const rules = model.entities.map(e => {
    const t = table(e.id)
    const index = `app_${tables.get(e.id)}_workspace`
    return `create index if not exists ${index} on ${t} (workspace_id);
drop trigger if exists keep_workspace on ${t};
create trigger keep_workspace before update on ${t} for each row execute function public.keep_workspace();
alter table ${t} enable row level security;
revoke all on ${t} from anon, authenticated;
grant select, insert, update, delete on ${t} to authenticated;
grant all on ${t} to service_role;
drop policy if exists "read" on ${t};
create policy "read" on ${t} for select to authenticated using (public.my_role(workspace_id) is not null);
drop policy if exists "add" on ${t};
create policy "add" on ${t} for insert to authenticated with check (public.my_role(workspace_id) in ('owner', 'admin', 'member'));
drop policy if exists "edit" on ${t};
create policy "edit" on ${t} for update to authenticated using (public.my_role(workspace_id) in ('owner', 'admin', 'member')) with check (public.my_role(workspace_id) in ('owner', 'admin', 'member'));
drop policy if exists "remove" on ${t};
create policy "remove" on ${t} for delete to authenticated using (public.my_role(workspace_id) in ('owner', 'admin'));`
  })

  return `-- ${model.appName.replace(/[\r\n]+/g, ' ')}: database for Supabase.
-- Run it in the SQL editor of an EMPTY Supabase project. It is safe to run again.
-- Each workspace sees only its own records. Viewers read; members add and edit; admins and owners also delete.
-- Plan limits are not enforced by the database.

${FOUNDATION}
${creates.join('\n\n')}

${links.join('\n\n')}

${rules.join('\n\n')}
`
}

export const BACKEND_README = `# The server side of this product

**As built, the app keeps accounts and records in each visitor's own browser.** Nothing in it talks to this database yet.

\`database.sql.txt\` is the database to move to: your product's records in your own Supabase project, kept separate for
each workspace and limited by role.

1. Create an empty Supabase project.
2. Open its SQL editor, paste the whole of \`database.sql.txt\` and run it.
3. Connecting the app's sign-in and screens to it is the remaining work. Until that is done, do not tell customers that
   their data is saved online or shared with their team.
`
