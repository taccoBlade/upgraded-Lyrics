-- Owner-only telemetry tables for Gatekeep Family Admin & Development Monitor.
-- Access is restricted strictly to service_role (server APIs); clients cannot query other accounts.
begin;

create table if not exists public.gk_telemetry_sessions (
  user_id uuid not null references auth.users(id) on delete cascade,
  device_id text not null check (length(device_id) between 8 and 80),
  device_label text not null default '',
  platform text not null default 'web-desktop',
  app_version text not null default 'web',
  user_agent_short text not null default '',
  is_playing boolean not null default false,
  is_buffering boolean not null default false,
  mode text not null default 'demo',
  track_id text not null default '',
  track_title text not null default '',
  track_artist text not null default '',
  track_album_art text not null default '',
  track_provider text not null default '',
  position_ms bigint not null default 0,
  duration_ms bigint not null default 0,
  visualizer_mode text not null default '',
  lite_mode boolean not null default false,
  flow_preset text not null default '',
  flow_status text not null default '',
  queue_length integer not null default 0,
  repeat_mode text not null default 'off',
  volume real not null default 1,
  screen_visible boolean not null default true,
  network_type text not null default '',
  rtt_ms integer not null default 0,
  stall_count integer not null default 0,
  error_count integer not null default 0,
  last_error text not null default '',
  started_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  meta jsonb not null default '{}'::jsonb,
  primary key (user_id, device_id)
);

create index if not exists idx_gk_telemetry_sessions_seen
  on public.gk_telemetry_sessions (last_seen_at desc);

create table if not exists public.gk_telemetry_events (
  id bigserial primary key,
  user_id uuid references auth.users(id) on delete cascade,
  device_id text not null default '',
  kind text not null,
  severity text not null default 'info' check (severity in ('info', 'warn', 'error')),
  track_id text not null default '',
  track_title text not null default '',
  track_artist text not null default '',
  provider text not null default '',
  duration_ms integer not null default 0,
  latency_ms integer not null default 0,
  message text not null default '',
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_gk_telemetry_events_created
  on public.gk_telemetry_events (created_at desc);

create index if not exists idx_gk_telemetry_events_user_created
  on public.gk_telemetry_events (user_id, created_at desc);

create index if not exists idx_gk_telemetry_events_severity_created
  on public.gk_telemetry_events (severity, created_at desc);

alter table public.gk_telemetry_sessions enable row level security;
alter table public.gk_telemetry_events enable row level security;

revoke all on public.gk_telemetry_sessions, public.gk_telemetry_events from public, anon, authenticated;

commit;
