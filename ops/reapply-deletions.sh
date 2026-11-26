#!/usr/bin/env bash
# Run only against a newly restored, isolated project with traffic disabled.
set -euo pipefail
umask 077
: "${RECOVERY_DB_URL:?}" "${RESTORE_DB_URL:?}" "${RESTORE_PROJECT_REF:?}"
if [[ "${CONFIRM_ISOLATED_RESTORE:-}" != "$RESTORE_PROJECT_REF" || "$RESTORE_DB_URL" != *"$RESTORE_PROJECT_REF"* || "$RESTORE_DB_URL" == "$RECOVERY_DB_URL" ]]; then
  echo 'Check the isolated restore target and confirmation.' >&2; exit 2
fi
export PGSSLMODE=verify-full
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
cd "$work"
psql -X -v ON_ERROR_STOP=1 -A -t "$RECOVERY_DB_URL" -c 'select owner_id from public.gk_deletions order by owner_id' > owners.txt
psql -X -v ON_ERROR_STOP=1 --single-transaction "$RESTORE_DB_URL" <<'SQL'
create temporary table deleted_ids(id uuid primary key);
\copy deleted_ids from 'owners.txt'
delete from auth.users using deleted_ids where auth.users.id=deleted_ids.id;
update gatekeep_private.launch set allow_signup=false,returning_alerts=false;
-- Historical events must never replay against a restored notification worker.
delete from gatekeep_private.outbox;
SQL
