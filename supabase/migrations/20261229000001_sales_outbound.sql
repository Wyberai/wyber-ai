-- Sales desk outbound: the email plays, what was started for whom, replies already read, and lead research runs.
-- Additive. Run once in the Supabase SQL editor, after 20261229000000_sales_desk.sql.

alter table crm_contacts add column if not exists website text;
alter table crm_contacts add column if not exists email_status text;
alter table crm_contacts add column if not exists research jsonb;

create table if not exists desk_plays (
  key text primary key,
  mode text not null default 'ask' check (mode in ('off','ask','auto')),
  steps jsonb,
  whatsapp text,
  -- Continuum sequences already made for this play, one per wording and round.
  sequences jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists desk_sends (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  contact_id uuid not null references crm_contacts(id) on delete cascade,
  play text not null,
  email text not null,
  status text not null default 'started' check (status in ('started','stopped')),
  sequence_id text not null,
  by text
);
create index if not exists desk_sends_contact on desk_sends (contact_id, status);

create table if not exists desk_replies (
  reply_id text primary key,
  contact_id uuid references crm_contacts(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists desk_research_runs (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  source text not null,
  query jsonb not null default '{}'::jsonb,
  external_id text,
  status text not null default 'running' check (status in ('running','done','failed')),
  found integer not null default 0,
  added integer not null default 0,
  note text,
  by text
);

-- Server code only (service role). RLS on with no policies keeps everyone else out.
alter table desk_plays enable row level security;
alter table desk_sends enable row level security;
alter table desk_replies enable row level security;
alter table desk_research_runs enable row level security;
grant all on table desk_plays, desk_sends, desk_replies, desk_research_runs to service_role;
