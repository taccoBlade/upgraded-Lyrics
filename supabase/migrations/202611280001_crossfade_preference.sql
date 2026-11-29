create or replace function public.gk_commit_library(expected_owner uuid, expected_revision bigint, operation_id uuid, records jsonb) returns bigint
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); v public.gk_library_versions%rowtype;
begin
  if uid is null or expected_owner is distinct from uid or operation_id is null or expected_revision is null or records is null or jsonb_typeof(records)<>'array' then raise exception 'Invalid library request'; end if;
  if octet_length(records::text)>4194304 or jsonb_array_length(records)>15000 then raise exception 'Library size limit reached'; end if;
  select * into strict v from public.gk_library_versions where owner_id=uid for update;
  if v.last_operation=operation_id then return v.revision; end if;
  if v.revision<>expected_revision then raise exception 'Library revision changed' using errcode='40001'; end if;
  if v.window_start>now()-interval '1 minute' and v.write_count>=20 then raise exception 'Retry library sync later'; end if;
  if records::text ~* '"(access_token|refresh_token|provider_token|client_secret)"[[:space:]]*:' or records::text ~* '"(data:|blob:|javascript:)' then raise exception 'Unsupported library content'; end if;
  if exists (select 1 from jsonb_to_recordset(records) as x(collection text,id text,data jsonb) where
    (collection='preferences' and (id not in ('volume','visualizer','themeOverrides','crossfadeSeconds') or not (data?'value')
      or (id='crossfadeSeconds' and (jsonb_typeof(data->'value')<>'number' or (data->>'value') !~ '^(0|[1-9]|1[0-2])$'))
      or (id='volume' and (jsonb_typeof(data->'value')<>'number' or (data->>'value')::numeric not between 0 and 1))
      or (id='visualizer' and data->>'value' not in ('constellation','overworld','js-terminal','thermal-flir','swiss-editorial','void','riot-zone','spotify-card-3d','xerox-89','abyssal-trench','type-garden'))
      or (id='themeOverrides' and jsonb_typeof(data->'value')<>'object')))
    or (collection='playbackSession' and (id<>'resume' or coalesce(jsonb_typeof(data#>'{value,queue}'),'null')<>'array' or jsonb_array_length(data#>'{value,queue}')>250))
    or (collection='tracks' and (coalesce(length(data->>'title'),0) not between 1 and 1024 or length(data->>'artist')>1024))
    or (collection='playlistEntries' and (coalesce(length(data->>'originalTitle'),0) not between 1 and 1024 or (data->>'position')::numeric not between 0 and 14999))
  ) then raise exception 'Invalid library record'; end if;
  if (select count(*) from jsonb_array_elements(records) a where a->>'collection'='listeningHistory')>120 then raise exception 'History limit exceeded'; end if;
  if exists (select 1 from jsonb_to_recordset(records) as x(collection text,id text,data jsonb) join public.gk_library_records r
    on r.owner_id=uid and r.collection='playlistEntries' and r.collection=x.collection and r.id=x.id where r.parent_id is distinct from x.data->>'playlistId') then raise exception 'Playlist item parent is immutable'; end if;
  delete from public.gk_library_records r where r.owner_id=uid and not exists(
    select 1 from jsonb_to_recordset(records) as x(collection text,id text) where x.collection=r.collection and x.id=r.id);
  insert into public.gk_library_records as r(owner_id,collection,id,data)
    select uid,x.collection,x.id,x.data from jsonb_to_recordset(records) as x(collection text,id text,data jsonb)
    on conflict(owner_id,collection,id) do update set data=excluded.data where r.data is distinct from excluded.data;
  update public.gk_library_versions set revision=v.revision+1,last_operation=operation_id,
    write_count=case when window_start>now()-interval '1 minute' then write_count+1 else 1 end,
    window_start=case when window_start>now()-interval '1 minute' then window_start else now() end where owner_id=uid;
  return v.revision+1;
end $$;

-- Returning activity notices may be requested by multiple application workers.
create table gatekeep_private.activity_window (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  last_notice timestamptz not null
);
alter table gatekeep_private.activity_window enable row level security;
revoke all on gatekeep_private.activity_window from public, anon, authenticated;
create function public.gk_allow_activity() returns boolean
language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null then return false; end if;
  insert into gatekeep_private.activity_window as w values(auth.uid(), now())
    on conflict(owner_id) do update set last_notice=excluded.last_notice
      where w.last_notice <= now()-interval '30 seconds';
  return found;
end $$;
revoke all on function public.gk_allow_activity() from public, anon;
grant execute on function public.gk_allow_activity() to authenticated;
