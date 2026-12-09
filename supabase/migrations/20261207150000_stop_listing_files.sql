-- SECURITY. The "public read" rules on these stores did not only open a file by its link (a public store does that without any rule): they let anyone
-- LIST every file in the store, so other people's attachments, unpublished client previews and project ids could be collected. Safe to run now and twice.
drop policy if exists "project-assets public read" on storage.objects;
drop policy if exists "Public read published apps" on storage.objects;
drop policy if exists "wyber-assets: public read" on storage.objects;
drop policy if exists "Public thumbnail access" on storage.objects;

-- The editor replaces a project's thumbnail, which needs to see that one file. Only for a project the person may change.
drop policy if exists "thumbnails of your own projects" on storage.objects;
create policy "thumbnails of your own projects" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'project-thumbnails'
    and case when name ~ '^thumbnails/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'
             then public.can_edit_project((substring(name from 12 for 36))::uuid)
             else false end
  );
