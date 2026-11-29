#!/usr/bin/env bash
# Keeps the last 30 daily dumps and the last 12 monthly ones.
#
# Retention is done here rather than with a bucket lifecycle rule so that the
# two schedules can differ, and so the decision is visible in the repository.
set -euo pipefail

: "${BACKUP_BUCKET:?BACKUP_BUCKET is not set}"
: "${R2_ENDPOINT:?R2_ENDPOINT is not set}"

# `aws s3 ls` exits 1 when nothing matches the prefix — an empty monthly
# folder for most of the first month — and with pipefail that stopped the
# whole job. Exit 1 is "empty"; anything else is still a real error.
listing() {
  local out rc=0
  out=$(aws s3 ls "s3://$BACKUP_BUCKET/$1" --endpoint-url "$R2_ENDPOINT") || rc=$?
  if [ "$rc" -ne 0 ] && [ "$rc" -ne 1 ]; then
    echo "$1: listing failed (exit $rc)" >&2
    return "$rc"
  fi
  [ -n "$out" ] && printf '%s\n' "$out"
  return 0
}

prune() {
  local prefix="$1" keep="$2"
  # Newest first; everything past `keep` goes.
  local doomed
  doomed=$(listing "$prefix" | awk '{print $4}' | sort -r | tail -n "+$((keep + 1))")

  if [ -z "$doomed" ]; then
    echo "$prefix: nothing to prune (keeping $keep)"
    return
  fi

  while IFS= read -r name; do
    [ -z "$name" ] && continue
    echo "$prefix: removing $name"
    aws s3 rm "s3://$BACKUP_BUCKET/$prefix$name" --endpoint-url "$R2_ENDPOINT"
  done <<< "$doomed"
}

prune "db/daily/" 30
prune "db/monthly/" 12
