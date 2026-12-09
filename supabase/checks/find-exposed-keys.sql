-- Looks for keys saved before they were hidden on the way in, and for uploaded files that should never have had a public link.
-- READ ONLY: it changes nothing. It shows where to look, never the key itself. Run it in the Supabase SQL editor.

with k as (
  select '(sk_(live|test)_[0-9a-zA-Z]{20,}|rk_(live|test)_[0-9a-zA-Z]{20,}|sk-ant-[A-Za-z0-9_-]{20,}|sk-(proj|svcacct|admin)-[A-Za-z0-9_-]{20,}|sk-[A-Za-z0-9]{32,}|whsec_[A-Za-z0-9]{24,}|sb_secret_[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{35}|ghp_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{22,}|xox[baprs]-[A-Za-z0-9-]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|postgres(ql)?://[^ ''"]+:[^ ''"@]+@)'::text as re
)
select 'chat message' as found_in, m.id::text as row_id, m.project_id::text as project_id, m.created_at::text as saved_at
  from public.project_messages m, k where m.content ~ k.re
union all
select 'first prompt of a project', p.id::text, p.id::text, p.created_at::text
  from public.projects p, k where p.initial_prompt ~ k.re
union all
select 'build record', g.id::text, g.project_id::text, g.created_at::text
  from public.generations g, k where g.prompt ~ k.re or g.response_text ~ k.re
union all
select 'uploaded file: ' || o.bucket_id, o.name, null, o.created_at::text
  from storage.objects o
  where o.name ~* '(\.env([._-][a-z0-9_-]+)?$|\.(pem|p12|pfx|keystore|jks)$|id_rsa|id_ed25519|service[-_]?account.*\.json$|credentials(\.json)?$)'
order by 1, 4 desc;
