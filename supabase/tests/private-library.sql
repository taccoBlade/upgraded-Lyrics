-- Run as postgres against an isolated Supabase test database after the migration.
\set ON_ERROR_STOP on
begin;
insert into gatekeep_private.invited_email values ('listener-a@example.invalid'),('listener-b@example.invalid');
insert into auth.users(id,email,raw_app_meta_data,raw_user_meta_data,created_at)
values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','listener-a@example.invalid','{"provider":"google"}','{}',now()),
       ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','listener-b@example.invalid','{"provider":"google"}','{}',now());
create function pg_temp.denied(statement text) returns void language plpgsql as $$
begin
  begin execute statement; exception when insufficient_privilege then return; end;
  raise exception 'Expected insufficient privilege';
end $$;
set local role anon;
select pg_temp.denied('select * from public.gk_library_records');
select pg_temp.denied('insert into public.gk_library_records default values');
select pg_temp.denied('update public.gk_library_records set data=data');
select pg_temp.denied('delete from public.gk_library_records');
select pg_temp.denied('select public.gk_claim_alerts()');
select pg_temp.denied('select public.gk_allow_activity()');
select pg_temp.denied('select * from public.gk_library_versions');
select pg_temp.denied('select * from public.gk_profiles');
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true);
do $$
declare me uuid:=auth.uid(); op uuid:=gen_random_uuid(); records jsonb:='[{"collection":"playlists","id":"one","data":{"id":"one","title":"A"}}]';
begin
 if public.gk_commit_library(me,0,op,records)<>1 or public.gk_commit_library(me,0,op,records)<>1 then raise exception 'Idempotency failed'; end if;
 if jsonb_array_length(public.gk_read_library(-1,me)->'records')<>1 then raise exception 'Owner read failed';end if;
 begin perform public.gk_commit_library(me,0,gen_random_uuid(),records); raise exception 'Missed revision conflict';exception when serialization_failure then null;end;
end $$;
select pg_temp.denied('insert into public.gk_library_records default values');
select pg_temp.denied('update public.gk_library_records set data=data');
select pg_temp.denied('delete from public.gk_library_records');
select set_config('request.jwt.claim.sub','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',true);
do $$
declare other_id uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
begin
 if exists(select 1 from public.gk_library_records) or public.gk_read_library(-1,other_id) is not null then raise exception 'Other account visible';end if;
 begin perform public.gk_commit_library(other_id,1,gen_random_uuid(),'[]');exception when raise_exception then
   if sqlerrm='Invalid library request' then return;end if;raise;
 end;
 raise exception 'Other account writable';
end $$;
select pg_temp.denied('insert into public.gk_library_records default values');
select pg_temp.denied('update public.gk_library_records set data=data');
select pg_temp.denied('delete from public.gk_library_records');
do $$
declare me uuid:=auth.uid(); rev bigint;
begin
  begin
    perform public.gk_commit_library(me,0,gen_random_uuid(),'[{"collection":"playlistEntries","id":"e","data":{"id":"e","playlistId":"one","originalTitle":"Unmatched","position":0}}]');
    set constraints all immediate;
    raise exception 'Cross-owner parent reference accepted';
  exception when foreign_key_violation then null; end;
  rev:=public.gk_commit_library(me,0,gen_random_uuid(),'[{"collection":"playlists","id":"same","data":{"id":"same","title":"Initial"}}]');
  rev:=public.gk_commit_library(me,rev,gen_random_uuid(),'[{"collection":"playlists","id":"same","data":{"id":"same","title":"Renamed"}}]');
  if public.gk_read_library(-1,me)#>>'{records,0,data,title}' <> 'Renamed' then raise exception 'Rename failed';end if;
  rev:=public.gk_commit_library(me,rev,gen_random_uuid(),'[]');
  if jsonb_array_length(public.gk_read_library(-1,me)->'records')<>0 then raise exception 'Owner delete failed';end if;
end $$;
select pg_temp.denied('select * from gatekeep_private.outbox');
select pg_temp.denied('select public.gk_claim_alerts()');
do $$
declare me uuid:=auth.uid(); rev bigint; value jsonb;
begin
  if exists(select 1 from public.gk_profiles where owner_id<>me)
    or exists(select 1 from public.gk_library_versions where owner_id<>me)
    then raise exception 'Foreign account metadata visible'; end if;
  if not public.gk_allow_activity() or public.gk_allow_activity()
    then raise exception 'Activity rate limit failed'; end if;
  select revision into strict rev from public.gk_library_versions where owner_id=me;
  foreach value in array array['0','1','3','6','9','12']::jsonb[] loop
    rev:=public.gk_commit_library(me,rev,gen_random_uuid(),jsonb_build_array(jsonb_build_object(
      'collection','preferences','id','crossfadeSeconds','data',jsonb_build_object('key','crossfadeSeconds','value',value))));
  end loop;
  foreach value in array array['-1','13','1.5','null','"6"']::jsonb[] loop
    begin
      perform public.gk_commit_library(me,rev,gen_random_uuid(),jsonb_build_array(jsonb_build_object(
        'collection','preferences','id','crossfadeSeconds','data',jsonb_build_object('key','crossfadeSeconds','value',value))));
      raise exception 'Invalid crossfade accepted';
    exception when raise_exception then
      if sqlerrm <> 'Invalid library record' then raise; end if;
    end;
  end loop;
end $$;
rollback;
