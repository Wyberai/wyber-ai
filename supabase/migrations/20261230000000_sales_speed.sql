-- Sales desk speed to lead: when someone last showed interest, what they did, and when a person answered.
-- Additive. Run once in the Supabase SQL editor, after 20261229000001_sales_outbound.sql.

alter table crm_contacts add column if not exists enquired_at timestamptz;
alter table crm_contacts add column if not exists answered_at timestamptz;  -- empty while they are still waiting
alter table crm_contacts add column if not exists enquiry text;
create index if not exists idx_crm_contacts_waiting on crm_contacts (enquired_at) where enquired_at is not null and answered_at is null;
