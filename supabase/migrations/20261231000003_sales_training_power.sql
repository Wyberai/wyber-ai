-- Sales desk: training, targets, call scores, call-backs and power dialing.
-- Additive. Run once in the Supabase SQL editor, after 20261231000002_sales_sequences.sql.
-- Service-role only, like the rest of the desk: RLS on, no policies.

create table if not exists desk_scripts (
  key text primary key,                     -- a team lead's rewrite of a built-in script or objection answer
  body text not null,
  updated_at timestamptz not null default now()
);
create table if not exists desk_practice (
  id bigint generated always as identity primary key,
  by text not null,
  objection text not null,
  ok boolean not null,
  created_at timestamptz not null default now()
);
create table if not exists desk_scores (
  call_id uuid primary key references desk_calls(id) on delete cascade,
  sdr text not null,
  by text not null,
  scores jsonb not null,
  comment text,
  created_at timestamptz not null default now()
);
create table if not exists desk_targets (
  id int primary key default 1 check (id = 1),
  calls_per_day int not null default 0,
  connects_per_day int not null default 0,
  meetings_per_week int not null default 0
);

alter table desk_calls add column if not exists direction text not null default 'out';
alter table desk_calls add column if not exists request_id text;  -- Plivo's id for a call still ringing

alter table desk_scripts enable row level security;
alter table desk_practice enable row level security;
alter table desk_scores enable row level security;
alter table desk_targets enable row level security;
grant all on table desk_scripts, desk_practice, desk_scores, desk_targets to service_role;
