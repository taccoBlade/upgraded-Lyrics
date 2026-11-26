#!/usr/bin/env bash
set -euo pipefail
umask 077
: "${SUPABASE_DB_URL:?}" "${BACKUP_BUCKET:?}" "${AGE_RECIPIENT:?}"
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
export PGSSLMODE=verify-full
supabase db dump --db-url "$SUPABASE_DB_URL" --role-only -f "$work/roles.sql"
supabase db dump --db-url "$SUPABASE_DB_URL" -f "$work/schema.sql"
supabase db dump --db-url "$SUPABASE_DB_URL" --use-copy --data-only -f "$work/data.sql"
# Version the project-owned migration as the authoritative source for triggers on managed auth tables.
cp -r supabase/migrations "$work/migrations"
for part in schema data; do test -s "$work/$part.sql"; done
grep -q 'gk_library_records' "$work/schema.sql"
grep -Eq 'COPY .*auth.*users' "$work/data.sql"
stamp=$(date -u +%Y-%m-%dT%H-%M-%SZ)
(cd "$work" && sha256sum *.sql migrations/*.sql > SHA256SUMS)
tar -czf - -C "$work" roles.sql schema.sql data.sql migrations SHA256SUMS | age -r "$AGE_RECIPIENT" -o "$work/archive.age"
hash=$(sha256sum "$work/archive.age" | cut -d' ' -f1)
tiers=(daily)
if [[ $(date -u +%u) == 7 ]]; then tiers+=(weekly); fi
if [[ $(date -u +%d) == 01 ]]; then tiers+=(monthly); fi
for tier in "${tiers[@]}"; do
  key="$tier/$stamp.tar.gz.age"
  aws s3 cp "$work/archive.age" "s3://$BACKUP_BUCKET/$key" --only-show-errors --sse AES256
  remote=$(aws s3 cp "s3://$BACKUP_BUCKET/$key" - --only-show-errors | sha256sum | cut -d' ' -f1)
  [[ "$remote" == "$hash" ]] || { echo 'Encrypted archive integrity check failed' >&2; exit 1; }
done
printf '%s %s\n' "$stamp" "$hash" | aws s3 cp - "s3://$BACKUP_BUCKET/status/last-verified" --only-show-errors --sse AES256
if [[ -n "${BACKUP_STATUS_DB_URL:-}" ]]; then
  psql -X -v ON_ERROR_STOP=1 "$BACKUP_STATUS_DB_URL" -c 'update gatekeep_private.recovery_status set last_verified_backup=now() where singleton'
fi
echo "Verified encrypted backup at $stamp"
