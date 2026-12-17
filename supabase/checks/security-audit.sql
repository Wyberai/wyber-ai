-- READ ONLY. One list of database settings worth a human look. Run in the Supabase SQL editor; paste the rows back. An empty result is the best result.
with
no_rls as (
  select 'TABLE WITHOUT ACCESS RULES' as problem, c.relname as object,
         'visitors or users may read or change it' as detail
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity
    and (has_table_privilege('anon', c.oid, 'select') or has_table_privilege('authenticated', c.oid, 'select')
      or has_table_privilege('authenticated', c.oid, 'insert') or has_table_privilege('authenticated', c.oid, 'update'))
),
open_policy as (
  select 'RULE THAT LETS EVERYONE IN' as problem, tablename || ' : ' || policyname as object, cmd || ' ' || coalesce(qual, '') || ' ' || coalesce(with_check, '') as detail
  from pg_policies
  where schemaname = 'public' and (coalesce(qual, '') = 'true' or coalesce(with_check, '') = 'true') and not roles = '{service_role}'
),
money_writes as (
  select 'USER CAN WRITE A RECORD THAT LIMITS OR MONEY DEPEND ON' as problem, tablename || ' : ' || policyname as object, cmd as detail
  from pg_policies
  where schemaname = 'public' and cmd in ('ALL', 'INSERT', 'UPDATE', 'DELETE')
    and tablename in ('credit_usage', 'subscriptions', 'payments', 'processed_payments', 'rate_limit_hits', 'app_orders', 'app_reminders', 'commerce_orders', 'marketplace_purchases', 'referrals', 'affiliate_commissions')
    and not roles = '{service_role}'
),
functions as (
  select 'DATABASE FUNCTION WITH FULL RIGHTS THAT ANYONE CAN CALL' as problem, p.proname as object,
         case when has_function_privilege('anon', p.oid, 'execute') then 'visitors can call it' else 'signed-in users can call it' end as detail
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prosecdef and p.prorettype <> 'trigger'::regtype
    and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))
),
buckets as (
  select 'PUBLIC FILE STORE' as problem, id as object, 'anyone with a link can open a file' as detail from storage.buckets where public
)
select * from no_rls union all select * from open_policy union all select * from money_writes union all select * from functions union all select * from buckets
order by 1, 2;
