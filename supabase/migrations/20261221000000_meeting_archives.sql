create table public.meeting_archives (
  id text primary key check (id ~ '^[a-f0-9]{16}$'),
  owner_id text not null,
  name text not null check (char_length(name) between 1 and 180),
  started_at timestamptz not null,
  ended_at timestamptz not null,
  context jsonb not null
);
create index meeting_archives_owner_started_idx on public.meeting_archives (owner_id, started_at desc);
alter table public.meeting_archives enable row level security;
revoke all on public.meeting_archives from anon, authenticated;
grant select, insert, update, delete on public.meeting_archives to service_role;
