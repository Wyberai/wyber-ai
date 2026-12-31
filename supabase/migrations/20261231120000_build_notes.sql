-- What a person adds while their build is running.
create table if not exists public.build_notes (
  id uuid primary key default gen_random_uuid(),
  turn_id uuid not null,
  user_id uuid not null,
  note text not null,
  taken boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists build_notes_turn on public.build_notes (turn_id);
alter table public.build_notes enable row level security;
revoke all on public.build_notes from anon, authenticated;
