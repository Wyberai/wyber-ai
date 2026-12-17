-- ============================================================
-- Insights: what visitors DO on a published app, not only that they came
-- ============================================================
-- The tracker (lib/analytics/track-snippet.ts) already posts one row per page load to page_views. This adds a second, small table for
-- what happens on the page: taps on call / WhatsApp / email / UPI links, other button and link taps, form submissions, how far down
-- people scroll, how long they stay and how fast the page loads. Rows never hold what a visitor typed or any personal detail: only a
-- short name for the action, a number where it has one, the kind of device and the country the request came from.
-- Safe to run more than once. The app keeps working before it is run (the new data simply is not there yet).

alter table public.page_views add column if not exists country text;
alter table public.page_views add column if not exists device  text;

create table if not exists public.analytics_events (
  id          uuid primary key default uuid_generate_v4(),
  project_id  uuid not null references public.projects(id) on delete cascade,
  session_id  text not null,
  kind        text not null check (kind in ('contact', 'click', 'form', 'scroll', 'time', 'vital')),
  name        text not null default '',
  path        text not null default '/',
  value       numeric,
  country     text,
  device      text,
  created_at  timestamptz default now()
);

alter table public.analytics_events enable row level security;

-- Written by the beacon endpoint with the service key; no one writes from a browser directly.
drop policy if exists "owners read own analytics_events" on public.analytics_events;
create policy "owners read own analytics_events"
  on public.analytics_events for select
  using (
    exists (
      select 1 from public.projects p
      where p.id = analytics_events.project_id
        and p.user_id = auth.uid()
    )
  );

grant select on public.analytics_events to authenticated;
grant select, insert on public.analytics_events to service_role;

create index if not exists idx_analytics_events_project_created on public.analytics_events(project_id, created_at);
create index if not exists idx_analytics_events_project_kind on public.analytics_events(project_id, kind);
