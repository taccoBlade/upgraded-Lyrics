#!/usr/bin/env bash
set -euo pipefail
: "${BACKUP_BUCKET:?}"
latest=$(aws s3api head-object --bucket "$BACKUP_BUCKET" --key status/last-verified --query LastModified --output text)
[[ -n "$latest" && "$latest" != None ]]
age_seconds=$(( $(date -u +%s) - $(date -u -d "$latest" +%s) ))
if (( age_seconds < 0 || age_seconds > 93600 )); then echo 'Verified backup is older than 26 hours or has an invalid timestamp.' >&2; exit 1; fi
echo "Most recent daily backup is $((age_seconds/3600)) hours old."
