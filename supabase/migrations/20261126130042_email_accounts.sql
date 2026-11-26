create or replace function gatekeep_private.register_google_user() returns trigger
language plpgsql security definer set search_path='' as $$
declare label text;
begin
  if coalesce(new.raw_app_meta_data->>'provider','') not in ('google','email') then raise exception 'Provider disabled'; end if;
  if not (select allow_signup from gatekeep_private.launch) and not exists
    (select 1 from gatekeep_private.invited_email where email=lower(new.email)) then raise exception 'Registration is invite-only'; end if;
  label := left(coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'),''),'Listener'),80);
  insert into public.gk_profiles(owner_id,display_name) values(new.id,label);
  insert into public.gk_library_versions(owner_id) values(new.id);
  if new.email_confirmed_at is not null or new.raw_app_meta_data->>'provider' = 'google' then
    insert into gatekeep_private.outbox(event_id,kind,display_name,subject) values('register/'||new.id,'New account',label,new.id) on conflict do nothing;
  end if;
  return new;
end $$;

create function gatekeep_private.email_confirmed() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  insert into gatekeep_private.outbox(event_id,kind,display_name,subject)
    select 'register/'||new.id,'New account',display_name,new.id
    from public.gk_profiles where owner_id=new.id on conflict do nothing;
  return new;
end $$;
create trigger gk_email_confirmed after update of email_confirmed_at on auth.users
for each row when (old.email_confirmed_at is null and new.email_confirmed_at is not null)
execute function gatekeep_private.email_confirmed();