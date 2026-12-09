-- GitHub tokens are for the server only. A signed-in person may see their own connection (name and picture), never the
-- token, and nobody else's row at all. Run AFTER the code that saves the token from the server is live. Safe to run twice.
alter table public.github_connections enable row level security;
drop policy if exists "own github row" on public.github_connections;
create policy "own github row" on public.github_connections for select to authenticated using (user_id = auth.uid());
revoke all on public.github_connections from anon, authenticated;
grant select (user_id, github_user_id, github_username, github_avatar, connected_at) on public.github_connections to authenticated;
