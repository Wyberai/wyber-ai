-- Sales desk: working hours and leave for each person, and UAE numbers matched however they were written.
-- Additive. Run once in the Supabase SQL editor, after 20261231000000_sales_drafts.sql.

alter table sales_team add column if not exists away boolean not null default false;  -- on leave: gets nothing new
alter table sales_team add column if not exists timezone text;                        -- empty = no hours kept
alter table sales_team add column if not exists work_start int check (work_start between 0 and 23);
alter table sales_team add column if not exists work_end int check (work_end between 1 and 24);

-- A UAE mobile written 05x (or 5x) now matches the same number written +971 5x.
update crm_contacts set phone_norm = '1' || right(phone_norm, 9) where phone_norm ~ '^05[0-9]{8}$';
update crm_contacts set phone_norm = '1' || regexp_replace(phone, '\D', '', 'g')
  where phone_norm is null and regexp_replace(coalesce(phone, ''), '\D', '', 'g') ~ '^5[0-9]{8}$';
