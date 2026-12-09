// The database of a small Indian trading business, for the owner's own Supabase: the part of an expense and accounting
// app that must not be left to a model to write afresh each time.
//
// NOT CONNECTED TO ANY SCREEN OR BUILD. It earns nothing on docs/scorecards until an app uses it. The accounting and GST
// treatment has not been reviewed by an accountant. It covers goods and services, CGST/SGST or IGST by state, weighted
// average stock cost, expense claims with approval, manual journals, period lock and a change log. It does not cover
// official e-invoices, GST returns, credit notes, TDS or bank feeds.
//
// Rules it keeps, checked in a real Postgres by verify.mjs:
//   - people see only their own business; staff see only their own expense claims
//   - nothing is written to the books directly: every change goes through a function that checks who is asking
//   - every entry balances, and the books cannot be changed on or before the locked date
//   - every change is logged, and no signed-in role can edit or erase the log
// All money is whole paise.

export const ACCOUNTING_SCHEMA_SQL = `
create schema if not exists acct_private;
revoke all on schema acct_private from public;

create table if not exists public.acct_businesses (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 160),
  state_code text not null check (state_code ~ '^[0-9]{2}$'),
  gstin text check (gstin is null or gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$'),
  locked_through date,
  next_invoice_no bigint not null default 1,
  created_at timestamptz not null default now()
);

create table if not exists public.acct_members (
  business_id uuid not null references public.acct_businesses (id),
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('owner', 'accountant', 'staff')),
  primary key (business_id, user_id)
);

create table if not exists public.acct_accounts (
  business_id uuid not null references public.acct_businesses (id),
  code text not null check (code ~ '^[a-z0-9_]{2,40}$'),
  name text not null,
  kind text not null check (kind in ('asset', 'liability', 'equity', 'income', 'expense')),
  expense_claim boolean not null default false,
  primary key (business_id, code)
);

create table if not exists public.acct_parties (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.acct_businesses (id),
  kind text not null check (kind in ('customer', 'supplier')),
  name text not null check (char_length(name) between 1 and 160),
  gstin text check (gstin is null or gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$'),
  state_code text not null check (state_code ~ '^[0-9]{2}$'),
  unique (business_id, id)
);

create table if not exists public.acct_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.acct_businesses (id),
  code text not null check (char_length(code) between 1 and 40),
  name text not null check (char_length(name) between 1 and 160),
  kind text not null check (kind in ('goods', 'service')),
  price_paise bigint not null check (price_paise >= 0),
  tax_rate numeric(5,2) not null check (tax_rate >= 0 and tax_rate <= 100),
  stock_qty numeric(14,3) not null default 0,
  stock_value_paise bigint not null default 0,
  unique (business_id, code),
  unique (business_id, id)
);

create table if not exists public.acct_entries (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.acct_businesses (id),
  entry_date date not null,
  memo text not null default '',
  source text not null,
  source_id uuid,
  created_by uuid,
  created_at timestamptz not null default now()
);

create table if not exists public.acct_lines (
  id bigint generated always as identity primary key,
  entry_id uuid not null references public.acct_entries (id),
  business_id uuid not null,
  account_code text not null,
  party_id uuid,
  debit_paise bigint not null default 0 check (debit_paise >= 0),
  credit_paise bigint not null default 0 check (credit_paise >= 0),
  check ((debit_paise = 0) <> (credit_paise = 0)),
  foreign key (business_id, account_code) references public.acct_accounts (business_id, code),
  foreign key (business_id, party_id) references public.acct_parties (business_id, id)
);

create table if not exists public.acct_documents (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.acct_businesses (id),
  kind text not null check (kind in ('invoice', 'purchase')),
  number text not null,
  party_id uuid not null,
  doc_date date not null,
  due_date date,
  taxable_paise bigint not null,
  cgst_paise bigint not null,
  sgst_paise bigint not null,
  igst_paise bigint not null,
  total_paise bigint not null,
  entry_id uuid not null references public.acct_entries (id),
  foreign key (business_id, party_id) references public.acct_parties (business_id, id)
);
create unique index if not exists acct_invoice_numbers on public.acct_documents (business_id, number) where kind = 'invoice';
-- The same supplier bill cannot be entered twice.
create unique index if not exists acct_supplier_bills on public.acct_documents (business_id, party_id, lower(number)) where kind = 'purchase';

create table if not exists public.acct_document_lines (
  id bigint generated always as identity primary key,
  document_id uuid not null references public.acct_documents (id),
  business_id uuid not null,
  item_id uuid not null,
  qty numeric(14,3) not null check (qty > 0),
  rate_paise bigint not null check (rate_paise >= 0),
  tax_rate numeric(5,2) not null,
  taxable_paise bigint not null,
  tax_paise bigint not null,
  foreign key (business_id, item_id) references public.acct_items (business_id, id)
);

create table if not exists public.acct_money (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.acct_businesses (id),
  direction text not null check (direction in ('receipt', 'payment')),
  party_id uuid not null,
  money_date date not null,
  amount_paise bigint not null check (amount_paise > 0),
  entry_id uuid not null references public.acct_entries (id),
  foreign key (business_id, party_id) references public.acct_parties (business_id, id)
);

create table if not exists public.acct_expenses (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.acct_businesses (id),
  submitted_by uuid not null,
  account_code text not null,
  expense_date date not null,
  amount_paise bigint not null check (amount_paise > 0),
  note text not null default '' check (char_length(note) <= 500),
  receipt_path text check (receipt_path is null or char_length(receipt_path) <= 400),
  status text not null default 'submitted' check (status in ('submitted', 'approved', 'rejected', 'reimbursed')),
  decided_by uuid,
  foreign key (business_id, account_code) references public.acct_accounts (business_id, code)
);

create table if not exists public.acct_log (
  id bigint generated always as identity primary key,
  business_id uuid not null,
  who uuid,
  at timestamptz not null default now(),
  what text not null,
  action text not null,
  row_id text,
  old_values jsonb,
  new_values jsonb
);

-- ── Who is asking ────────────────────────────────────────────────────────────

create or replace function public.acct_role(p_business uuid) returns text
language sql security definer set search_path = public stable
as $$ select role from public.acct_members where business_id = p_business and user_id = auth.uid() $$;

create or replace function acct_private.need(p_business uuid, p_roles text[]) returns void
language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is null or coalesce(public.acct_role(p_business), '') <> all (p_roles) then
    raise exception 'You are not allowed to do this' using errcode = 'insufficient_privilege';
  end if;
end $$;

-- Locks the business row, so that two changes cannot both slip past the locked date or take the same number.
create or replace function acct_private.open_date(p_business uuid, p_date date) returns void
language plpgsql security definer set search_path = public
as $$
declare locked date;
begin
  select locked_through into locked from public.acct_businesses where id = p_business for update;
  if p_date is null then raise exception 'A date is needed'; end if;
  if locked is not null and p_date <= locked then raise exception 'The books are locked up to %', locked; end if;
end $$;

create or replace function acct_private.post(p_business uuid, p_date date, p_memo text, p_source text, p_source_id uuid, p_lines jsonb) returns uuid
language plpgsql security definer set search_path = public
as $$
declare entry uuid; line jsonb; debits bigint := 0; credits bigint := 0; d bigint; c bigint;
begin
  perform acct_private.open_date(p_business, p_date);
  insert into public.acct_entries (business_id, entry_date, memo, source, source_id, created_by)
    values (p_business, p_date, coalesce(p_memo, ''), p_source, p_source_id, auth.uid()) returning id into entry;
  for line in select * from jsonb_array_elements(p_lines) loop
    d := coalesce((line->>'debit')::bigint, 0); c := coalesce((line->>'credit')::bigint, 0);
    if d = 0 and c = 0 then continue; end if;
    insert into public.acct_lines (entry_id, business_id, account_code, party_id, debit_paise, credit_paise)
      values (entry, p_business, line->>'account', (line->>'party')::uuid, d, c);
    debits := debits + d; credits := credits + c;
  end loop;
  if debits <> credits or debits = 0 then raise exception 'The entry does not balance'; end if;
  return entry;
end $$;

-- ── Setting up ───────────────────────────────────────────────────────────────

create or replace function public.acct_create_business(p_name text, p_state text, p_gstin text default null) returns uuid
language plpgsql security definer set search_path = public
as $$
declare b uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = 'insufficient_privilege'; end if;
  if p_gstin is not null and left(p_gstin, 2) <> p_state then raise exception 'The GSTIN belongs to another state'; end if;
  insert into public.acct_businesses (name, state_code, gstin) values (trim(p_name), p_state, p_gstin) returning id into b;
  insert into public.acct_members values (b, auth.uid(), 'owner');
  insert into public.acct_accounts (business_id, code, name, kind, expense_claim)
  select b, v.code, v.name, v.kind, v.claim from (values
    ('bank', 'Bank', 'asset', false), ('cash', 'Cash', 'asset', false), ('receivable', 'Owed by customers', 'asset', false),
    ('inventory', 'Stock', 'asset', false), ('input_cgst', 'CGST paid on purchases', 'asset', false),
    ('input_sgst', 'SGST paid on purchases', 'asset', false), ('input_igst', 'IGST paid on purchases', 'asset', false),
    ('payable', 'Owed to suppliers', 'liability', false), ('claims_payable', 'Owed to staff for expenses', 'liability', false),
    ('output_cgst', 'CGST collected on sales', 'liability', false), ('output_sgst', 'SGST collected on sales', 'liability', false),
    ('output_igst', 'IGST collected on sales', 'liability', false), ('capital', 'Owner capital', 'equity', false),
    ('sales', 'Sales', 'income', false), ('cost_of_goods', 'Cost of goods sold', 'expense', false),
    ('services_bought', 'Services bought', 'expense', false), ('travel', 'Travel', 'expense', true),
    ('office', 'Office costs', 'expense', true), ('other_expense', 'Other expenses', 'expense', true)
  ) as v(code, name, kind, claim);
  return b;
end $$;

-- The person must already have signed up in this project. Only the owner adds people, and never a second owner.
create or replace function public.acct_add_member(p_business uuid, p_email text, p_role text) returns boolean
language plpgsql security definer set search_path = public
as $$
declare person uuid;
begin
  perform acct_private.need(p_business, array['owner']);
  if p_role not in ('accountant', 'staff') then raise exception 'Choose accountant or staff'; end if;
  select id into person from auth.users where lower(email) = lower(trim(p_email));
  if person is null then return false; end if;
  if person = auth.uid() then raise exception 'You are already the owner'; end if;
  insert into public.acct_members values (p_business, person, p_role)
    on conflict (business_id, user_id) do update set role = excluded.role;
  return true;
end $$;

create or replace function public.acct_add_party(p_business uuid, p_kind text, p_name text, p_state text, p_gstin text default null) returns uuid
language plpgsql security definer set search_path = public
as $$
declare p uuid; g text := nullif(upper(trim(coalesce(p_gstin, ''))), '');
begin
  perform acct_private.need(p_business, array['owner', 'accountant']);
  if g is not null and left(g, 2) <> p_state then raise exception 'The GSTIN belongs to another state'; end if;
  insert into public.acct_parties (business_id, kind, name, state_code, gstin) values (p_business, p_kind, trim(p_name), p_state, g) returning id into p;
  return p;
end $$;

create or replace function public.acct_add_item(p_business uuid, p_code text, p_name text, p_kind text, p_price bigint, p_tax_rate numeric) returns uuid
language plpgsql security definer set search_path = public
as $$
declare i uuid;
begin
  perform acct_private.need(p_business, array['owner', 'accountant']);
  insert into public.acct_items (business_id, code, name, kind, price_paise, tax_rate) values (p_business, trim(p_code), trim(p_name), p_kind, p_price, p_tax_rate) returning id into i;
  return i;
end $$;

-- ── Bills and invoices ───────────────────────────────────────────────────────

-- p_lines: [{"item": id, "qty": 5, "rate": 100000}]. Tax is worked out line by line and rounded to the paisa. Within the
-- state it is split into equal CGST and SGST; outside it is IGST. The app chooses, from the two states.
create or replace function acct_private.document(p_business uuid, p_kind text, p_party uuid, p_date date, p_due date, p_number text, p_lines jsonb) returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  b public.acct_businesses%rowtype; party public.acct_parties%rowtype; item public.acct_items%rowtype;
  doc uuid := gen_random_uuid(); entry uuid; line jsonb; qty numeric; rate bigint; taxable bigint; half bigint; tax bigint;
  t_taxable bigint := 0; t_cgst bigint := 0; t_sgst bigint := 0; t_igst bigint := 0; stock bigint := 0; services bigint := 0; cogs bigint := 0; cost bigint;
  local boolean; num text; rows jsonb := '[]'::jsonb; total bigint;
begin
  perform acct_private.need(p_business, array['owner', 'accountant']);
  perform acct_private.open_date(p_business, p_date);
  select * into b from public.acct_businesses where id = p_business;
  select * into party from public.acct_parties where id = p_party and business_id = p_business
    and kind = case when p_kind = 'invoice' then 'customer' else 'supplier' end;
  if not found then raise exception 'Choose a % of this business', case when p_kind = 'invoice' then 'customer' else 'supplier' end; end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then raise exception 'Add at least one item'; end if;
  local := party.state_code = b.state_code;

  for line in select * from jsonb_array_elements(p_lines) loop
    select * into item from public.acct_items where id = (line->>'item')::uuid and business_id = p_business for update;
    if not found then raise exception 'Choose an item of this business'; end if;
    qty := (line->>'qty')::numeric;
    rate := coalesce((line->>'rate')::bigint, item.price_paise);
    if qty is null or qty <= 0 or rate < 0 then raise exception 'Check the quantity and price'; end if;
    taxable := round(qty * rate);
    if local then
      half := round(taxable * item.tax_rate / 200); tax := half * 2;
      t_cgst := t_cgst + half; t_sgst := t_sgst + half;
    else
      tax := round(taxable * item.tax_rate / 100);
      t_igst := t_igst + tax;
    end if;
    t_taxable := t_taxable + taxable;
    if item.kind = 'goods' and p_kind = 'purchase' then
      stock := stock + taxable;
      update public.acct_items set stock_qty = stock_qty + qty, stock_value_paise = stock_value_paise + taxable where id = item.id;
    elsif item.kind = 'goods' then
      if qty > item.stock_qty then raise exception 'Only % of % are in stock', trim_scale(item.stock_qty), item.name; end if;
      -- Weighted average cost; the last of the stock takes whatever value is left, so nothing is stranded.
      cost := case when qty = item.stock_qty then item.stock_value_paise else round(item.stock_value_paise * qty / item.stock_qty) end;
      cogs := cogs + cost;
      update public.acct_items set stock_qty = stock_qty - qty, stock_value_paise = stock_value_paise - cost where id = item.id;
    elsif p_kind = 'purchase' then
      services := services + taxable;
    end if;
    rows := rows || jsonb_build_object('item', item.id, 'qty', qty, 'rate', rate, 'tax_rate', item.tax_rate, 'taxable', taxable, 'tax', tax);
  end loop;

  total := t_taxable + t_cgst + t_sgst + t_igst;
  if p_kind = 'invoice' then
    update public.acct_businesses set next_invoice_no = next_invoice_no + 1 where id = p_business returning 'INV-' || lpad((next_invoice_no - 1)::text, 5, '0') into num;
    entry := acct_private.post(p_business, p_date, 'Invoice ' || num, 'invoice', doc, jsonb_build_array(
      jsonb_build_object('account', 'receivable', 'party', p_party, 'debit', total),
      jsonb_build_object('account', 'sales', 'credit', t_taxable),
      jsonb_build_object('account', 'output_cgst', 'credit', t_cgst),
      jsonb_build_object('account', 'output_sgst', 'credit', t_sgst),
      jsonb_build_object('account', 'output_igst', 'credit', t_igst),
      jsonb_build_object('account', 'cost_of_goods', 'debit', cogs),
      jsonb_build_object('account', 'inventory', 'credit', cogs)));
  else
    num := trim(coalesce(p_number, ''));
    if num = '' then raise exception 'Enter the supplier’s bill number'; end if;
    entry := acct_private.post(p_business, p_date, 'Bill ' || num, 'purchase', doc, jsonb_build_array(
      jsonb_build_object('account', 'inventory', 'debit', stock),
      jsonb_build_object('account', 'services_bought', 'debit', services),
      jsonb_build_object('account', 'input_cgst', 'debit', t_cgst),
      jsonb_build_object('account', 'input_sgst', 'debit', t_sgst),
      jsonb_build_object('account', 'input_igst', 'debit', t_igst),
      jsonb_build_object('account', 'payable', 'party', p_party, 'credit', total)));
  end if;

  insert into public.acct_documents (id, business_id, kind, number, party_id, doc_date, due_date, taxable_paise, cgst_paise, sgst_paise, igst_paise, total_paise, entry_id)
    values (doc, p_business, p_kind, num, p_party, p_date, p_due, t_taxable, t_cgst, t_sgst, t_igst, total, entry);
  insert into public.acct_document_lines (document_id, business_id, item_id, qty, rate_paise, tax_rate, taxable_paise, tax_paise)
    select doc, p_business, (r->>'item')::uuid, (r->>'qty')::numeric, (r->>'rate')::bigint, (r->>'tax_rate')::numeric, (r->>'taxable')::bigint, (r->>'tax')::bigint
    from jsonb_array_elements(rows) r;
  return doc;
end $$;

create or replace function public.acct_invoice(p_business uuid, p_customer uuid, p_date date, p_due date, p_lines jsonb) returns uuid
language sql security definer set search_path = public
as $$ select acct_private.document(p_business, 'invoice', p_customer, p_date, p_due, null, p_lines) $$;

create or replace function public.acct_purchase(p_business uuid, p_supplier uuid, p_date date, p_bill_number text, p_lines jsonb) returns uuid
language sql security definer set search_path = public
as $$ select acct_private.document(p_business, 'purchase', p_supplier, p_date, null, p_bill_number, p_lines) $$;

-- The only part of an invoice that may change afterwards, and not once its date is locked.
create or replace function public.acct_set_due_date(p_document uuid, p_due date) returns void
language plpgsql security definer set search_path = public
as $$
declare d public.acct_documents%rowtype;
begin
  select * into d from public.acct_documents where id = p_document;
  if not found then raise exception 'Not found'; end if;
  perform acct_private.need(d.business_id, array['owner', 'accountant']);
  perform acct_private.open_date(d.business_id, d.doc_date);
  update public.acct_documents set due_date = p_due where id = p_document;
end $$;

-- ── Money in and out ─────────────────────────────────────────────────────────

create or replace function acct_private.money_lines(p_direction text, p_party uuid, p_amount bigint) returns jsonb
language sql immutable
as $$ select case when p_direction = 'receipt'
  then jsonb_build_array(jsonb_build_object('account', 'bank', 'debit', p_amount), jsonb_build_object('account', 'receivable', 'party', p_party, 'credit', p_amount))
  else jsonb_build_array(jsonb_build_object('account', 'payable', 'party', p_party, 'debit', p_amount), jsonb_build_object('account', 'bank', 'credit', p_amount)) end $$;

create or replace function public.acct_money_in_or_out(p_business uuid, p_direction text, p_party uuid, p_date date, p_amount bigint) returns uuid
language plpgsql security definer set search_path = public
as $$
declare m uuid := gen_random_uuid(); entry uuid;
begin
  perform acct_private.need(p_business, array['owner', 'accountant']);
  if p_direction not in ('receipt', 'payment') or p_amount is null or p_amount <= 0 then raise exception 'Check the amount'; end if;
  if not exists (select 1 from public.acct_parties where id = p_party and business_id = p_business
      and kind = case when p_direction = 'receipt' then 'customer' else 'supplier' end) then
    raise exception 'Choose the right customer or supplier of this business';
  end if;
  entry := acct_private.post(p_business, p_date, initcap(p_direction), p_direction, m, acct_private.money_lines(p_direction, p_party, p_amount));
  insert into public.acct_money values (m, p_business, p_direction, p_party, p_date, p_amount, entry);
  return m;
end $$;

-- A correction keeps history: the old entry is reversed and a new one made. Both dates must be open.
create or replace function public.acct_correct_money(p_money uuid, p_date date, p_amount bigint) returns void
language plpgsql security definer set search_path = public
as $$
declare m public.acct_money%rowtype; reversal jsonb; entry uuid;
begin
  select * into m from public.acct_money where id = p_money for update;
  if not found then raise exception 'Not found'; end if;
  perform acct_private.need(m.business_id, array['owner', 'accountant']);
  if p_amount is null or p_amount <= 0 then raise exception 'Check the amount'; end if;
  select jsonb_agg(jsonb_build_object('account', account_code, 'party', party_id, 'debit', credit_paise, 'credit', debit_paise)) into reversal
    from public.acct_lines where entry_id = m.entry_id;
  perform acct_private.post(m.business_id, m.money_date, 'Correction: reversed ' || m.direction, 'reversal', m.id, reversal);
  entry := acct_private.post(m.business_id, p_date, 'Corrected ' || m.direction, m.direction, m.id, acct_private.money_lines(m.direction, m.party_id, p_amount));
  update public.acct_money set money_date = p_date, amount_paise = p_amount, entry_id = entry where id = p_money;
end $$;

-- ── Expense claims ───────────────────────────────────────────────────────────

create or replace function public.acct_submit_expense(p_business uuid, p_account text, p_date date, p_amount bigint, p_note text default '', p_receipt text default null) returns uuid
language plpgsql security definer set search_path = public
as $$
declare e uuid;
begin
  perform acct_private.need(p_business, array['owner', 'accountant', 'staff']);
  if not exists (select 1 from public.acct_accounts where business_id = p_business and code = p_account and expense_claim) then raise exception 'Choose an expense type'; end if;
  insert into public.acct_expenses (business_id, submitted_by, account_code, expense_date, amount_paise, note, receipt_path)
    values (p_business, auth.uid(), p_account, p_date, p_amount, coalesce(p_note, ''), p_receipt) returning id into e;
  return e;
end $$;

-- Only the owner decides, and nobody decides their own claim.
create or replace function public.acct_decide_expense(p_expense uuid, p_approve boolean) returns text
language plpgsql security definer set search_path = public
as $$
declare e public.acct_expenses%rowtype;
begin
  select * into e from public.acct_expenses where id = p_expense for update;
  if not found then raise exception 'Not found'; end if;
  perform acct_private.need(e.business_id, array['owner']);
  if e.submitted_by = auth.uid() then raise exception 'You cannot approve your own expense' using errcode = 'insufficient_privilege'; end if;
  if e.status <> 'submitted' then raise exception 'This claim has already been decided'; end if;
  if p_approve then
    perform acct_private.post(e.business_id, e.expense_date, 'Expense approved', 'expense', e.id, jsonb_build_array(
      jsonb_build_object('account', e.account_code, 'debit', e.amount_paise),
      jsonb_build_object('account', 'claims_payable', 'credit', e.amount_paise)));
  end if;
  update public.acct_expenses set status = case when p_approve then 'approved' else 'rejected' end, decided_by = auth.uid() where id = p_expense;
  return case when p_approve then 'approved' else 'rejected' end;
end $$;

create or replace function public.acct_reimburse_expense(p_expense uuid, p_date date) returns void
language plpgsql security definer set search_path = public
as $$
declare e public.acct_expenses%rowtype;
begin
  select * into e from public.acct_expenses where id = p_expense for update;
  if not found then raise exception 'Not found'; end if;
  perform acct_private.need(e.business_id, array['owner', 'accountant']);
  if e.submitted_by = auth.uid() and public.acct_role(e.business_id) <> 'owner' then raise exception 'Someone else must pay your claim' using errcode = 'insufficient_privilege'; end if;
  if e.status <> 'approved' then raise exception 'Only an approved claim can be paid'; end if;
  perform acct_private.post(e.business_id, p_date, 'Expense paid back', 'reimbursement', e.id, jsonb_build_array(
    jsonb_build_object('account', 'claims_payable', 'debit', e.amount_paise),
    jsonb_build_object('account', 'bank', 'credit', e.amount_paise)));
  update public.acct_expenses set status = 'reimbursed' where id = p_expense;
end $$;

-- ── Journals and the locked date ─────────────────────────────────────────────

create or replace function public.acct_journal(p_business uuid, p_date date, p_memo text, p_lines jsonb) returns uuid
language plpgsql security definer set search_path = public
as $$
begin
  perform acct_private.need(p_business, array['owner', 'accountant']);
  -- Accounts that are filled from documents are not written by hand, so that they keep agreeing with the documents.
  if exists (select 1 from jsonb_array_elements(p_lines) l where l->>'account' in ('receivable', 'payable', 'inventory', 'claims_payable') or l ? 'party') then
    raise exception 'Customer, supplier, stock and claim balances change only through their own records';
  end if;
  return acct_private.post(p_business, p_date, p_memo, 'journal', null, p_lines);
end $$;

-- The locked date only moves forward.
create or replace function public.acct_lock_through(p_business uuid, p_date date) returns void
language plpgsql security definer set search_path = public
as $$
begin
  perform acct_private.need(p_business, array['owner']);
  update public.acct_businesses set locked_through = p_date where id = p_business and (locked_through is null or p_date > locked_through);
  if not found then raise exception 'The locked date can only move forward'; end if;
end $$;

-- ── Reports (owner and accountant) ───────────────────────────────────────────

create or replace function public.acct_trial_balance(p_business uuid, p_to date default null)
returns table (code text, name text, kind text, debit_paise bigint, credit_paise bigint)
language plpgsql security definer set search_path = public stable
as $$
begin
  perform acct_private.need(p_business, array['owner', 'accountant']);
  return query
    select a.code, a.name, a.kind,
      greatest(coalesce(sum(l.debit_paise - l.credit_paise), 0), 0)::bigint,
      greatest(coalesce(sum(l.credit_paise - l.debit_paise), 0), 0)::bigint
    from public.acct_accounts a
    join public.acct_lines l on l.business_id = a.business_id and l.account_code = a.code
    join public.acct_entries e on e.id = l.entry_id and (p_to is null or e.entry_date <= p_to)
    where a.business_id = p_business
    group by a.code, a.name, a.kind
    having sum(l.debit_paise - l.credit_paise) <> 0
    order by a.code;
end $$;

create or replace function public.acct_party_balances(p_business uuid)
returns table (party_id uuid, name text, kind text, balance_paise bigint, oldest_unpaid_due date)
language plpgsql security definer set search_path = public stable
as $$
begin
  perform acct_private.need(p_business, array['owner', 'accountant']);
  return query
    with owed as (
      select p.id, p.name, p.kind,
        coalesce(sum(case when p.kind = 'customer' then l.debit_paise - l.credit_paise else l.credit_paise - l.debit_paise end), 0)::bigint as balance
      from public.acct_parties p
      left join public.acct_lines l on l.business_id = p.business_id and l.party_id = p.id and l.account_code in ('receivable', 'payable')
      where p.business_id = p_business
      group by p.id, p.name, p.kind),
    paid as (
      select m.party_id as id, sum(m.amount_paise)::bigint as total from public.acct_money m where m.business_id = p_business group by m.party_id),
    running as (
      select d.party_id as id, coalesce(d.due_date, d.doc_date) as due,
        sum(d.total_paise) over (partition by d.party_id order by d.doc_date, d.number) as billed
      from public.acct_documents d where d.business_id = p_business)
    -- Money settles the oldest documents first; the first one it does not fully cover is the oldest unpaid.
    select o.id, o.name, o.kind, o.balance,
      (select min(r.due) from running r where r.id = o.id and r.billed > coalesce((select total from paid where paid.id = o.id), 0))
    from owed o order by o.kind, o.name;
end $$;

-- ── Access rules ─────────────────────────────────────────────────────────────

do $$
declare t text;
begin
  foreach t in array array['acct_businesses','acct_members','acct_accounts','acct_parties','acct_items','acct_entries','acct_lines','acct_documents','acct_document_lines','acct_money','acct_expenses','acct_log'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('drop policy if exists "read" on public.%I', t);
  end loop;
end $$;
-- Reading only. Every change goes through the functions above.
create policy "read" on public.acct_businesses for select to authenticated using (public.acct_role(id) is not null);
create policy "read" on public.acct_members for select to authenticated using (user_id = auth.uid() or public.acct_role(business_id) = 'owner');
create policy "read" on public.acct_accounts for select to authenticated using (public.acct_role(business_id) in ('owner','accountant') or (expense_claim and public.acct_role(business_id) = 'staff'));
create policy "read" on public.acct_parties for select to authenticated using (public.acct_role(business_id) in ('owner','accountant'));
create policy "read" on public.acct_items for select to authenticated using (public.acct_role(business_id) in ('owner','accountant'));
create policy "read" on public.acct_entries for select to authenticated using (public.acct_role(business_id) in ('owner','accountant'));
create policy "read" on public.acct_lines for select to authenticated using (public.acct_role(business_id) in ('owner','accountant'));
create policy "read" on public.acct_documents for select to authenticated using (public.acct_role(business_id) in ('owner','accountant'));
create policy "read" on public.acct_document_lines for select to authenticated using (public.acct_role(business_id) in ('owner','accountant'));
create policy "read" on public.acct_money for select to authenticated using (public.acct_role(business_id) in ('owner','accountant'));
create policy "read" on public.acct_expenses for select to authenticated using (public.acct_role(business_id) in ('owner','accountant') or (submitted_by = auth.uid() and public.acct_role(business_id) = 'staff'));
create policy "read" on public.acct_log for select to authenticated using (public.acct_role(business_id) in ('owner','accountant'));

-- ── The change log ───────────────────────────────────────────────────────────

create or replace function acct_private.log_change() returns trigger
language plpgsql security definer set search_path = public
as $$
declare r jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end);
begin
  insert into public.acct_log (business_id, who, what, action, row_id, old_values, new_values)
  values (coalesce(r->>'business_id', r->>'id')::uuid, auth.uid(), tg_table_name, lower(tg_op), coalesce(r->>'id', r->>'user_id', r->>'code'),
    case when tg_op <> 'INSERT' then to_jsonb(old) end, case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return null;
end $$;

create or replace function acct_private.log_is_permanent() returns trigger
language plpgsql
as $$ begin raise exception 'The change log cannot be edited or erased'; end $$;

do $$
declare t text;
begin
  foreach t in array array['acct_businesses','acct_members','acct_accounts','acct_parties','acct_items','acct_entries','acct_lines','acct_documents','acct_document_lines','acct_money','acct_expenses'] loop
    execute format('drop trigger if exists log_change on public.%I', t);
    execute format('create trigger log_change after insert or update or delete on public.%I for each row execute function acct_private.log_change()', t);
  end loop;
end $$;
drop trigger if exists permanent on public.acct_log;
create trigger permanent before update or delete on public.acct_log for each row execute function acct_private.log_is_permanent();

-- ── Who may call what ────────────────────────────────────────────────────────

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'acct\\_%' loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'acct_private' loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;
`
