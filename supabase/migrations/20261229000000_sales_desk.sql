-- Sales desk: SDRs sign in and work only the leads assigned to them (src/lib/desk, /desk).
-- Extends the internal CRM (20261109000000_internal_crm.sql). Additive only: nothing is dropped or rewritten.
-- Service-role only, like the rest of the CRM: RLS on, no policies. Who sees what is decided in src/lib/desk.

create table if not exists sales_team (
  email text primary key,                -- lower case; the sign-in email
  name text not null,
  role text not null default 'sdr' check (role in ('sdr', 'lead')),
  active boolean not null default true,  -- switched off = no access, history is kept
  created_at timestamptz not null default now()
);
alter table sales_team enable row level security;

alter table crm_contacts add column if not exists owner_email text;
alter table crm_contacts add column if not exists need text;             -- what they want built
alter table crm_contacts add column if not exists current_process text;  -- how they do it today
alter table crm_contacts add column if not exists platform text;
alter table crm_contacts add column if not exists budget_band text;
alter table crm_contacts add column if not exists timeline text;
alter table crm_contacts add column if not exists decision_maker text;
create index if not exists idx_crm_contacts_owner on crm_contacts (owner_email, next_action_at);

alter table crm_activities add column if not exists outcome text
  check (outcome is null or outcome in ('connected', 'no_answer', 'busy', 'voicemail', 'wrong_number', 'do_not_call'));
alter table crm_activities add column if not exists duration_min int
  check (duration_min is null or (duration_min >= 0 and duration_min <= 600));

grant all on table sales_team to service_role;
