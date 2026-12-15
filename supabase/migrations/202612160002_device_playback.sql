-- No catalog or account data is stored here. Realtime authorizes a private topic per user.
create policy gatekeep_devices_receive on realtime.messages
for select to authenticated
using (
  (select realtime.topic()) = 'gatekeep-devices:' || (select auth.uid())::text
  and extension in ('broadcast', 'presence')
);

create policy gatekeep_devices_send on realtime.messages
for insert to authenticated
with check (
  (select realtime.topic()) = 'gatekeep-devices:' || (select auth.uid())::text
  and extension in ('broadcast', 'presence')
);
