-- SECURITY, from the live audit of 7 Dec. Safe to run now (every caller in the code is the server), and safe to run twice.

-- 1. Functions that run with full rights and could be called by anyone, signed in or not. The credit ones add or reset balances for every account.
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('add_daily_credits', 'monthly_credit_reset', 'reset_daily_credits', 'reset_monthly_credits',
                        'increment_agent_memory_run_count', 'increment_app_use', 'increment_flow_run_count', 'rls_auto_enable')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;

-- 2. "Service role insert" rules that actually let EVERYONE insert. The server does not need a rule at all.
drop policy if exists "service role insert credit_usage" on public.credit_usage;
drop policy if exists "service role insert mcp_messages" on public.mcp_messages;
drop policy if exists "service role insert safety_reports" on public.safety_reports;
drop policy if exists "service role insert waitlist" on public.ai_employee_waitlist;
drop policy if exists "anyone can record a page view" on public.page_views;

-- 3. Usage records and subscriptions are written only by the server (limits and money depend on them).
revoke insert, update, delete on public.credit_usage, public.subscriptions from anon, authenticated;
