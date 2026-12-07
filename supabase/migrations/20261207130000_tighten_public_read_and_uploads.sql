-- SECURITY, found by reading the live rules on 7 Dec. Safe to run twice. Safe to run before the matching code is live: the only visible effect until then
-- is that the /community page shows no apps to people who are not their owner.

-- 1. Anyone, signed in or not, could read EVERY column of every published project: its code, first prompt and project notes. Published pages are served
--    by the server, which does not need this rule.
drop policy if exists "public projects readable" on public.projects;
drop policy if exists "projects: public read" on public.projects;

-- 2. Any signed-in person could add files to the published-apps store under any project, including the text copy that is placed inside our own page.
--    Only the server publishes.
drop policy if exists "Auth users upload published apps" on storage.objects;

-- 3. Any signed-in person could add files into any project's attachment folder. Now only into a project they may change.
drop policy if exists "project-assets authenticated upload" on storage.objects;
create policy "project-assets authenticated upload" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'project-assets'
    and case when (storage.foldername(name))[1] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
             then public.can_edit_project(((storage.foldername(name))[1])::uuid)
             else false end
  );
