-- SECURITY. The rules "profiles: own" and "projects: own" let a signed-in person change their own rows, which is right for their name and their
-- project, but also covered their credits, plan and the "this domain is verified" mark: all editable from the browser. These guards stop that.
-- Only requests made as the person (roles anon and authenticated) are limited. The server (service_role) and database functions are not.
-- Apply AFTER the matching code is live. Safe to run twice.

create or replace function public.guard_profile_money() returns trigger language plpgsql as $$
declare
  col text;
begin
  if current_user not in ('anon', 'authenticated') then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'DELETE' then
    raise exception 'Accounts are removed from Settings.' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' then
    -- A row the person creates for themselves never starts with more than a new account gets.
    new.plan := 'free';
    new.credits := least(coalesce(new.credits, 0), 30);
    return new;
  end if;
  foreach col in array array['id', 'email', 'credits', 'plan', 'daily_credits', 'credits_reset_at', 'role', 'is_admin', 'stripe_customer_id',
    'dodo_customer_id', 'subscription_id', 'subscription_status', 'referral_code', 'referred_by', 'welcome_sent', 'affiliate_pending_usd',
    'affiliate_paid_usd', 'is_student', 'student_verified', 'mfa_enabled']
  loop
    if (to_jsonb(new) -> col) is distinct from (to_jsonb(old) -> col) then
      raise exception 'This account field cannot be changed from here: %', col using errcode = '42501';
    end if;
  end loop;
  return new;
end $$;

drop trigger if exists guard_profile_money on public.profiles;
create trigger guard_profile_money before insert or update or delete on public.profiles
  for each row execute function public.guard_profile_money();

create or replace function public.guard_project_trust() returns trigger language plpgsql as $$
begin
  if current_user not in ('anon', 'authenticated') then return new; end if;
  if tg_op = 'INSERT' then
    new := jsonb_populate_record(new, jsonb_build_object('custom_domain_verified', false, 'is_demo', false));
    return new;
  end if;
  if (to_jsonb(new) -> 'is_demo') is distinct from (to_jsonb(old) -> 'is_demo') then
    raise exception 'This project field cannot be changed from here: is_demo' using errcode = '42501';
  end if;
  -- A different domain has not been checked yet, and only the server may mark one as checked.
  if (to_jsonb(new) ->> 'custom_domain') is distinct from (to_jsonb(old) ->> 'custom_domain') then
    new := jsonb_populate_record(new, jsonb_build_object('custom_domain_verified', false));
  elsif (to_jsonb(new) -> 'custom_domain_verified') is distinct from (to_jsonb(old) -> 'custom_domain_verified') then
    raise exception 'A domain is marked as verified only by the server.' using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists guard_project_trust on public.projects;
create trigger guard_project_trust before insert or update on public.projects
  for each row execute function public.guard_project_trust();

-- Subscription records are written only by the payment webhooks.
revoke insert, update, delete on public.subscriptions from anon, authenticated;
