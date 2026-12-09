-- Shadow log for the Understand step (docs/intent-layer-plan.md). Server-only: RLS on with no policies, service role writes and reads.
create table if not exists public.understand_shadow (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  project_id uuid references public.projects(id) on delete cascade,
  build_id text,
  project_type text not null,
  live_kind text,
  keyword_kind text not null,
  understood_kind text not null,
  source text not null,
  agrees boolean not null,
  confidence real not null,
  industry text not null default '',
  summary text not null default '',
  evidence text not null default '',
  question text,
  fallback_reason text,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  elapsed_ms integer not null default 0
);
create index if not exists understand_shadow_created_idx on public.understand_shadow (created_at desc);
alter table public.understand_shadow enable row level security;
revoke all on public.understand_shadow from anon, authenticated;
grant select, insert, delete on public.understand_shadow to service_role;
