#!/bin/sh
# One copy of the database, sent to a private bucket (F0-20). Any failed step ends the run with an
# error, and the older copies are only pruned once the new one is stored and checked.
#
#   MONGODB_URI      read-only user, with the database name in it
#   BACKUP_TARGET    where rclone leaves the copies: `backup:<bucket>`
#   RCLONE_CONFIG_BACKUP_*  the `backup` remote (docs/runbooks/release-mvp.md)
#   BACKUP_KEEP_DAYS        optional, 30 by default
set -eu
umask 077

fail() {
  echo "backup FAILED: $1" >&2
  exit 1
}

# No config file: the remote comes whole from the environment.
remote() {
  rclone --config "" "$@"
}

[ -n "${MONGODB_URI:-}" ] || fail "MONGODB_URI is not set"
[ -n "${BACKUP_TARGET:-}" ] || fail "BACKUP_TARGET is not set"
keep_days="${BACKUP_KEEP_DAYS:-30}"
case "$keep_days" in
  '' | *[!0-9]* | 0*) fail "BACKUP_KEEP_DAYS must be a whole number of days, 1 or more" ;;
esac

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
name="sight-mapper-$(date -u +%Y%m%dT%H%M%SZ).archive.gz"

# In a file and not as an argument: arguments are visible to every process.
printf "uri: '%s'\n" "$(printf '%s' "$MONGODB_URI" | sed "s/'/''/g")" >"$work/mongodump.yaml"

mongodump --config "$work/mongodump.yaml" --archive="$work/$name" --gzip 2>"$work/dump.log" || {
  cat "$work/dump.log" >&2
  fail "mongodump did not finish"
}
cat "$work/dump.log"

# A wrong database name dumps nothing and still exits 0: night after night of empty copies.
grep -Eq 'done dumping .*\([1-9][0-9]* documents?\)' "$work/dump.log" ||
  fail "the dump has no documents: is the database name in MONGODB_URI right?"

size="$(wc -c <"$work/$name" | tr -d ' ')"
remote copyto "$work/$name" "$BACKUP_TARGET/$name" || fail "the upload did not finish"
stored="$(remote lsf --format s "$BACKUP_TARGET/$name")" || fail "the stored copy cannot be read"
[ "$stored" = "$size" ] || fail "the stored copy has ${stored:-no} bytes, expected $size"

remote delete "$BACKUP_TARGET" --max-depth 1 --include 'sight-mapper-*.archive.gz' \
  --min-age "${keep_days}d" || fail "the copy is stored, but the old ones were not pruned"

echo "backup OK: $name ($size bytes)"
