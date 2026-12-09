-- A user's MCP server connections, and (switched off for now) their own AI key. Both hold secrets, so the browser has
-- no access to either table at all: only the server reads them, after checking who is signed in. Safe to apply before
-- the code is deployed, and safe to run more than once.

create table if not exists public.user_mcp_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  url text not null check (char_length(url) <= 500),
  token_encrypted text,
  created_at timestamptz not null default now()
);
create index if not exists user_mcp_connections_user on public.user_mcp_connections (user_id);

create table if not exists public.user_ai_keys (
  user_id uuid primary key references auth.users (id) on delete cascade,
  anthropic_key_encrypted text not null,
  hint text not null default '',
  updated_at timestamptz not null default now()
);

alter table public.user_mcp_connections enable row level security;
alter table public.user_ai_keys enable row level security;
revoke all on public.user_mcp_connections, public.user_ai_keys from anon, authenticated;
grant all on public.user_mcp_connections, public.user_ai_keys to service_role;
