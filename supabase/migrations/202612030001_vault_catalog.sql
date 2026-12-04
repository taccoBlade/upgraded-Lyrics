-- PROJECT VAULT: Independent Music Catalog Schema
create extension if not exists pg_trgm;

create table if not exists public.vault_artists (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  normalized_name text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.vault_albums (
  id uuid primary key default gen_random_uuid(),
  artist_id uuid references public.vault_artists(id) on delete set null,
  title text not null,
  normalized_title text not null,
  release_year integer,
  created_at timestamptz not null default now(),
  unique (artist_id, normalized_title)
);

create table if not exists public.vault_tracks (
  id uuid primary key default gen_random_uuid(),
  artist_id uuid references public.vault_artists(id) on delete set null,
  album_id uuid references public.vault_albums(id) on delete set null,
  title text not null,
  artist_name text not null,
  featured_artists text[] not null default '{}',
  album_title text,
  album_artist text,
  duration_ms integer,
  release_year integer,
  track_number integer,
  genre text,
  language text,
  audio_format text not null,
  bitrate_kbps integer,
  file_size_bytes bigint not null default 0,
  has_embedded_artwork boolean not null default false,
  isrc text,
  storage_provider text not null default 'google_drive',
  storage_file_id text not null,
  storage_parent_id text,
  storage_path text,
  md5_checksum text,
  recording_version text not null default 'original',
  availability_status text not null default 'available' check (availability_status in ('available', 'unavailable', 'unpublished')),
  distribution_permission text not null default 'private_authorized',
  metadata_confidence real not null default 0.5,
  analysis_status text not null default 'pending' check (analysis_status in ('pending', 'completed', 'failed', 'skipped')),
  search_text text not null default '',
  modified_time timestamptz,
  last_synced_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (storage_provider, storage_file_id)
);

create index if not exists idx_vault_tracks_md5 on public.vault_tracks (md5_checksum) where md5_checksum is not null;
create index if not exists idx_vault_tracks_avail on public.vault_tracks (availability_status);
create index if not exists idx_vault_tracks_search_trgm on public.vault_tracks using gin (search_text gin_trgm_ops);

create table if not exists public.vault_audio_analysis (
  track_id uuid primary key references public.vault_tracks(id) on delete cascade,
  bpm real,
  musical_key text,
  energy real,
  loudness_lufs real,
  vocal_activity real,
  bass_energy real,
  language text,
  genre text,
  subgenre text,
  mood text,
  profile jsonb not null default '{}',
  analyzed_at timestamptz not null default now()
);

create table if not exists public.vault_sync_state (
  root_folder_id text primary key,
  changes_page_token text,
  last_sync_at timestamptz,
  last_sync_status text,
  total_indexed integer not null default 0,
  api_calls_last_sync integer not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.vault_import_logs (
  id uuid primary key default gen_random_uuid(),
  storage_file_id text,
  file_name text,
  status text not null check (status in ('indexed', 'duplicate', 'failed', 'skipped', 'unavailable')),
  detail text,
  created_at timestamptz not null default now()
);

alter table public.vault_artists enable row level security;
alter table public.vault_albums enable row level security;
alter table public.vault_tracks enable row level security;
alter table public.vault_audio_analysis enable row level security;
alter table public.vault_sync_state enable row level security;
alter table public.vault_import_logs enable row level security;

drop policy if exists vault_artists_read on public.vault_artists;
create policy vault_artists_read on public.vault_artists for select to authenticated using (true);

drop policy if exists vault_albums_read on public.vault_albums;
create policy vault_albums_read on public.vault_albums for select to authenticated using (true);

drop policy if exists vault_tracks_read on public.vault_tracks;
create policy vault_tracks_read on public.vault_tracks for select to authenticated using (availability_status = 'available');

drop policy if exists vault_analysis_read on public.vault_audio_analysis;
create policy vault_analysis_read on public.vault_audio_analysis for select to authenticated using (true);
