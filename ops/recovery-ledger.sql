-- Apply to the independent recovery project only. Access belongs to the server.
create table public.gk_deletions (
  owner_id uuid primary key,
  requested_at timestamptz not null default now()
);
alter table public.gk_deletions enable row level security;
revoke all on public.gk_deletions from public, anon, authenticated;
grant select,insert on public.gk_deletions to service_role;
