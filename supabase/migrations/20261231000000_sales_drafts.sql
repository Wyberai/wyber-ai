-- Sales desk follow-up agent: what it drafted, why, and what the SDR did with it. Nothing here is sent until approved.
-- Additive. Run once in the Supabase SQL editor, after 20261230000000_sales_speed.sql.

create table if not exists desk_drafts (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  contact_id uuid not null references crm_contacts(id) on delete cascade,
  kind text not null check (kind in ('reply', 'nudge', 'reminder', 'alert')),
  -- One draft per thing that happened, however often the job runs.
  dedupe text not null unique,
  why text not null,
  their_words text,
  reply_id text,               -- Continuum's reply id, so the answer stays in the same thread
  subject text not null default '',
  body text not null default '',
  whatsapp text not null default '',
  warning text,
  status text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'dismissed')),
  decided_by text,
  decided_at timestamptz
);
create index if not exists desk_drafts_pending on desk_drafts (status, contact_id);

-- Server code only (service role). RLS on with no policies keeps everyone else out.
alter table desk_drafts enable row level security;
grant all on table desk_drafts to service_role;
