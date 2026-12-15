create table public.gk_theme_remixes (
  theme text primary key check (length(theme) between 1 and 48),
  config jsonb not null check (jsonb_typeof(config) = 'object' and octet_length(config::text) <= 2048)
);
alter table public.gk_theme_remixes enable row level security;
revoke all on public.gk_theme_remixes from public, anon, authenticated;
grant select, insert, update on public.gk_theme_remixes to service_role;
