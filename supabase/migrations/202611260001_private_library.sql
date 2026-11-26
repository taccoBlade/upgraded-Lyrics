begin;

create schema if not exists gatekeep_private;
revoke all on schema gatekeep_private from public, anon, authenticated;
create table gatekeep_private.launch (
  singleton boolean primary key default true check (singleton),
  allow_signup boolean not null default false,
  returning_alerts boolean not null default false
);
insert into gatekeep_private.launch default values;
create table gatekeep_private.invited_email (email text primary key);
create table public.gk_profiles (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null, created_at timestamptz not null default now()
);
create table public.gk_library_versions (
  owner_id uuid primary key references public.gk_profiles on delete cascade,
  revision bigint not null default 0, last_operation uuid,
  window_start timestamptz not null default now(), write_count int not null default 0
);
-- A stable ID is scoped to its owner and collection. References cannot cross accounts.
create table public.gk_library_records (
  owner_id uuid not null references public.gk_profiles on delete cascade,
  collection text not null check (collection in ('tracks','playlists','playlistEntries','favourites','listeningHistory','playbackSession','preferences')),
  id text not null check (length(id) between 1 and 320),
  data jsonb not null check (jsonb_typeof(data)='object' and octet_length(data::text)<=524288),
  parent_kind text generated always as (case when collection='playlistEntries' then 'playlists' end) stored,
  parent_id text generated always as (case when collection='playlistEntries' then data->>'playlistId' end) stored,
  primary key(owner_id,collection,id),
  check (collection <> 'playlistEntries' or (parent_id is not null and jsonb_typeof(data->'position')='number')),
  check (collection <> 'playlists' or coalesce(length(data->>'title') between 1 and 512,false)),
  check (id = coalesce(case collection when 'favourites' then data->>'trackId' when 'preferences' then data->>'key' when 'playbackSession' then data->>'key' else data->>'id' end,'')),
  foreign key(owner_id,parent_kind,parent_id) references public.gk_library_records(owner_id,collection,id) deferrable initially deferred
);
create index gk_playlist_items on public.gk_library_records(owner_id,parent_id) where parent_id is not null;
alter table public.gk_profiles enable row level security;
alter table public.gk_library_versions enable row level security;
alter table public.gk_library_records enable row level security;
revoke all on public.gk_profiles,public.gk_library_versions,public.gk_library_records from anon,authenticated,public;
grant select on public.gk_profiles,public.gk_library_versions,public.gk_library_records to authenticated;
create policy own_profile on public.gk_profiles for select to authenticated using (owner_id=(select auth.uid()));
create policy own_version on public.gk_library_versions for select to authenticated using (owner_id=(select auth.uid()));
create policy own_record on public.gk_library_records for select to authenticated using (owner_id=(select auth.uid()));

create table gatekeep_private.recovery_status (
  singleton boolean primary key default true check(singleton),
  last_verified_backup timestamptz, last_restore_drill timestamptz
);
insert into gatekeep_private.recovery_status default values;

create table gatekeep_private.outbox (
  subject uuid references auth.users(id) on delete cascade,
  event_id text primary key, kind text not null, display_name text not null,
  occurred_at timestamptz not null default now(), available_at timestamptz not null default now(),
  lease uuid, attempts int not null default 0, delivered_at timestamptz
);
create index gk_outbox_pending on gatekeep_private.outbox(available_at) where delivered_at is null;
revoke all on all tables in schema gatekeep_private from public,anon,authenticated;

create function gatekeep_private.register_google_user() returns trigger
language plpgsql security definer set search_path='' as $$
declare label text;
begin
  if new.raw_app_meta_data->>'provider' is distinct from 'google' then raise exception 'Provider disabled'; end if;
  if not (select allow_signup from gatekeep_private.launch) and not exists
    (select 1 from gatekeep_private.invited_email where email=lower(new.email)) then raise exception 'Registration is invite-only'; end if;
  label := left(coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'),''),'Listener'),80);
  insert into public.gk_profiles(owner_id,display_name) values(new.id,label);
  insert into public.gk_library_versions(owner_id) values(new.id);
  insert into gatekeep_private.outbox(event_id,kind,display_name,subject) values('register/'||new.id,'New account',label,new.id) on conflict do nothing;
  return new;
end $$;
-- Existing Google accounts retain their identity if staging already contains users.
insert into public.gk_profiles(owner_id,display_name,created_at)
  select id,left(coalesce(nullif(trim(raw_user_meta_data->>'full_name'),''),'Listener'),80),created_at
  from auth.users where raw_app_meta_data->>'provider'='google' on conflict do nothing;
insert into public.gk_library_versions(owner_id) select owner_id from public.gk_profiles on conflict do nothing;
create trigger gk_registered after insert on auth.users for each row execute function gatekeep_private.register_google_user();

create function gatekeep_private.session_created() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if (select returning_alerts from gatekeep_private.launch) then
    insert into gatekeep_private.outbox(event_id,kind,display_name,subject)
      select 'session/'||new.id,'Signed in',display_name,new.user_id from public.gk_profiles
      where owner_id=new.user_id and created_at < now()-interval '1 minute' on conflict do nothing;
  end if;
  return new;
end $$;
create trigger gk_explicit_session after insert on auth.sessions for each row execute function gatekeep_private.session_created();

create function public.gk_read_library(known_revision bigint, expected_owner uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
  select jsonb_build_object('revision',v.revision,'operation',v.last_operation,'records',
    case when v.revision<>known_revision then coalesce((select jsonb_agg(jsonb_build_object('collection',r.collection,'id',r.id,'data',r.data) order by r.collection,r.id)
    from public.gk_library_records r where r.owner_id=v.owner_id),'[]'::jsonb) end)
    from public.gk_library_versions v where v.owner_id=auth.uid() and v.owner_id=expected_owner
$$;

create function public.gk_commit_library(expected_owner uuid, expected_revision bigint, operation_id uuid, records jsonb) returns bigint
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
    (collection='preferences' and (id not in ('volume','visualizer','themeOverrides') or not (data?'value')
      or (id='volume' and (jsonb_typeof(data->'value')<>'number' or (data->>'value')::numeric not between 0 and 1))
      or (id='visualizer' and data->>'value' not in ('constellation','overworld','js-terminal','thermal-flir','swiss-editorial','void','riot-zone','spotify-card-3d','xerox-89','abyssal-trench'))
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

create function public.gk_claim_alerts() returns table(event_id text,kind text,display_name text,occurred_at timestamptz,lease uuid)
language plpgsql security definer set search_path='' as $$
begin
  delete from gatekeep_private.outbox e where e.occurred_at < now()-interval '30 days';
  insert into gatekeep_private.outbox(event_id,kind,display_name)
    select 'daily/'||to_char(now() at time zone 'UTC','YYYY-MM-DD'),'Daily summary',
    'New accounts yesterday: '||count(*)||'. Database available. Backup: '||
    (select case when last_verified_backup is null then 'unverified' when last_verified_backup<now()-interval '26 hours' then 'overdue' else 'verified' end ||
    '. Last restore drill: '||coalesce(to_char(last_restore_drill at time zone 'UTC','YYYY-MM-DD'),'unverified') from gatekeep_private.recovery_status)
    from public.gk_profiles
    where created_at >= (date_trunc('day',now() at time zone 'UTC') at time zone 'UTC') - interval '1 day'
    and created_at<date_trunc('day',now() at time zone 'UTC') at time zone 'UTC'
    on conflict do nothing;
  return query with pending as (select e.event_id from gatekeep_private.outbox e where e.delivered_at is null and e.available_at<=now()
    and e.attempts<8 order by e.occurred_at limit 8 for update skip locked)
  update gatekeep_private.outbox e set lease=gen_random_uuid(),attempts=e.attempts+1,available_at=now()+make_interval(secs=>60*power(2,e.attempts)::int)
    from pending p where e.event_id=p.event_id returning e.event_id,e.kind,e.display_name,e.occurred_at,e.lease;
end $$;
create function public.gk_ack_alert(event_key text, lease_id uuid) returns void language sql security definer set search_path='' as $$
  update gatekeep_private.outbox set delivered_at=now(),lease=null where event_id=event_key and lease=lease_id
$$;
revoke all on all functions in schema gatekeep_private from public,anon,authenticated;
revoke all on function public.gk_read_library(bigint,uuid),public.gk_commit_library(uuid,bigint,uuid,jsonb),public.gk_claim_alerts(),public.gk_ack_alert(text,uuid) from public,anon,authenticated;
grant execute on function public.gk_read_library(bigint,uuid),public.gk_commit_library(uuid,bigint,uuid,jsonb) to authenticated;
grant execute on function public.gk_claim_alerts(),public.gk_ack_alert(text,uuid) to service_role;
commit;
