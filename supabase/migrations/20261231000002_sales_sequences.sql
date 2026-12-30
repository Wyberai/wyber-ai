-- Sales desk: sequences of email, call, WhatsApp and task steps, recorded calls, and what the team costs.
-- Additive. Run once in the Supabase SQL editor, after 20261231000001_sales_hours.sql.
-- Service-role only, like the rest of the desk: RLS on, no policies.

create table if not exists desk_sequences (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  trigger text not null default 'manual',   -- 'manual', or what starts it: outcome_no_answer, stage_nurture, ...
  steps jsonb not null,                     -- [{ day, kind: email|call|whatsapp|task, subject, body }]
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists idx_desk_sequences_trigger on desk_sequences (trigger) where trigger <> 'manual' and active;

create table if not exists desk_enrollments (
  id uuid primary key default gen_random_uuid(),
  sequence_id uuid not null references desk_sequences(id) on delete cascade,
  contact_id uuid not null references crm_contacts(id) on delete cascade,
  step int not null default 0,
  due_at timestamptz not null,
  status text not null default 'active' check (status in ('active', 'done', 'stopped')),
  start_stage text,
  note text,                                -- why it stopped, or why an email is waiting
  by text,
  created_at timestamptz not null default now()
);
-- One running sequence per lead: two at once would look like spam.
create unique index if not exists idx_desk_enrollments_one on desk_enrollments (contact_id) where status = 'active';
create index if not exists idx_desk_enrollments_due on desk_enrollments (status, due_at);

create table if not exists desk_calls (
  id uuid primary key default gen_random_uuid(),
  sid text unique not null,                 -- Twilio call id
  contact_id uuid references crm_contacts(id) on delete set null,
  by text not null,
  created_at timestamptz not null default now(),
  duration_s int,
  status text,
  recording_sid text,
  cost_usd numeric
);
create index if not exists idx_desk_calls_time on desk_calls (created_at);

create table if not exists desk_costs (
  id uuid primary key default gen_random_uuid(),
  month date not null,                      -- the first of the month
  label text not null,
  amount_usd numeric not null check (amount_usd >= 0),
  created_at timestamptz not null default now()
);

alter table desk_sequences enable row level security;
alter table desk_enrollments enable row level security;
alter table desk_calls enable row level security;
alter table desk_costs enable row level security;
grant all on table desk_sequences, desk_enrollments, desk_calls, desk_costs to service_role;

-- India calls go through Plivo; the number that rings the SDR's own phone is set by an admin.
alter table desk_calls add column if not exists provider text not null default 'twilio';
alter table desk_calls add column if not exists recording_url text;
alter table desk_calls add column if not exists leg2 text;   -- Plivo's id for the leg to the person rung
alter table sales_team add column if not exists phone text;  -- the SDR's own +91 number
