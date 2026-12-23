#!/bin/sh
# The whole trip of a backup, against throwaway servers (F0-20): dump a database, store it in an
# S3 bucket, restore it under another name and compare. It also breaks each step on purpose: a
# backup that fails in silence is worse than none. Needs Docker and `pnpm install`. CI runs it.
set -eu
cd "$(dirname "$0")/../.."

image=sm-backup-test
net=sm-backup-net
# New ones on every run: nothing here opens anything else.
random() { od -An -N12 -tx1 /dev/urandom | tr -d ' \n'; }
root_pass="$(random)"
reader_pass="$(random)"
bucket_pass="$(random)"
# The same server, seen from this computer and from another container.
admin="mongodb://root:$root_pass@127.0.0.1:27018"
admin_in="mongodb://root:$root_pass@sm-backup-mongo:27017"
reader="mongodb://copy:$reader_pass@sm-backup-mongo:27017"
copies="$(mktemp -d)"
log="$(mktemp)"

clean() {
  docker rm -f sm-backup-mongo sm-backup-s3 >/dev/null 2>&1 || true
  docker network rm "$net" >/dev/null 2>&1 || true
}
trap clean EXIT
clean

say() { printf '\n== %s\n' "$1"; }
die() {
  echo "FAILED: $1" >&2
  exit 1
}
mongo_js() { docker exec -i sm-backup-mongo mongosh --quiet -u root -p "$root_pass" --eval "$1"; }

# The same variables as in Railway, with other values.
backup() {
  uri="$1"
  shift
  docker run --rm --network "$net" -e MONGODB_URI="$uri" -e BACKUP_TARGET=backup:copies \
    -e RCLONE_CONFIG_BACKUP_TYPE=s3 -e RCLONE_CONFIG_BACKUP_PROVIDER=Other \
    -e RCLONE_CONFIG_BACKUP_ENDPOINT=http://sm-backup-s3:8080 \
    -e RCLONE_CONFIG_BACKUP_ACCESS_KEY_ID=key -e RCLONE_CONFIG_BACKUP_SECRET_ACCESS_KEY="$bucket_pass" \
    -e RCLONE_CONFIG_BACKUP_NO_CHECK_BUCKET=true "$@" "$image" >"$log" 2>&1
}
must_fail() {
  what="$1"
  shift
  if backup "$@"; then
    cat "$log"
    die "$what: it should have failed"
  fi
  grep -q 'backup FAILED' "$log" || { cat "$log"; die "$what: it failed without saying why"; }
  [ -e "$copies/copies/$old" ] || die "$what: a failed run deleted an older copy"
}

say 'Image and servers'
docker build -q -t "$image" -f ops/backup/Dockerfile .
docker network create "$net" >/dev/null
docker run -d --name sm-backup-mongo --network "$net" -p 27018:27017 \
  -e MONGO_INITDB_ROOT_USERNAME=root -e MONGO_INITDB_ROOT_PASSWORD="$root_pass" mongo:7.0.24 >/dev/null
# rclone also speaks S3 as a server: the upload takes the same road as in production.
mkdir "$copies/copies"
chmod -R 777 "$copies"
docker run -d --name sm-backup-s3 --network "$net" -v "$copies:/data" "$image" \
  rclone --config "" serve s3 --addr :8080 --auth-key "key,$bucket_pass" /data >/dev/null
tries=0
# Over TCP: while the image creates its first user, the server only listens inside the container.
until docker exec sm-backup-mongo mongosh --quiet --host "$(docker inspect -f \
  '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' sm-backup-mongo)" \
  -u root -p "$root_pass" --eval 'db.adminCommand("ping")' >/dev/null 2>&1; do
  tries=$((tries + 1))
  [ "$tries" -lt 30 ] || die 'mongod did not start'
  sleep 1
done

say 'A database like the real one'
MONGODB_URI="$admin/sightmapper?authSource=admin" pnpm --filter @sight-mapper/api migrate
mongo_js '
  const app = db.getSiblingDB("sightmapper");
  const at = new Date("2027-01-10T10:30:00Z");
  for (let i = 0; i < 300; i += 1) {
    app.marks.insertOne({ _id: `mark-${i}`, userId: `user-${i % 5}`, setupId: `setup-${i}`,
      distanceM: 18 + i, scaleValueMm: 12.345 + i, createdAt: at, deletedAt: null });
  }
  app.feedback.insertOne({ _id: "f-1", userId: "user-1", message: "¿Y el zurdo? 弓 ñ", createdAt: at });
' >/dev/null
mongo_js "db.getSiblingDB('admin').createUser({ user: 'copy', pwd: '$reader_pass',
  roles: [{ role: 'read', db: 'sightmapper' }] })" >/dev/null

old=sight-mapper-20260101T070000Z.archive.gz
recent=sight-mapper-20270101T070000Z.archive.gz
echo old >"$copies/copies/$old"
echo recent >"$copies/copies/$recent"
echo other >"$copies/copies/notes.txt"
touch -d '40 days ago' "$copies/copies/$old" "$copies/copies/notes.txt"

say 'What breaks says so, and deletes nothing'
must_fail 'wrong password' "mongodb://copy:$bucket_pass@sm-backup-mongo:27017/sightmapper?authSource=admin"
must_fail 'wrong database name' "$admin_in/typo?authSource=admin"
must_fail 'bucket out of reach' "$reader/sightmapper?authSource=admin" \
  -e RCLONE_CONFIG_BACKUP_SECRET_ACCESS_KEY=wrong

say 'A read-only user makes the copy'
backup "$reader/sightmapper?authSource=admin" || { cat "$log"; die 'the backup did not finish'; }
cat "$log"
if grep -Eq "$reader_pass|$bucket_pass" "$log"; then die 'a credential is in the log'; fi
[ ! -e "$copies/copies/$old" ] || die 'the copy past its days is still there'
[ -e "$copies/copies/$recent" ] || die 'a copy within its days was deleted'
[ -e "$copies/copies/notes.txt" ] || die 'a file that is not a copy was deleted'

say 'It comes back whole'
copy="$(cd "$copies/copies" && ls -t sight-mapper-*.archive.gz | head -1)"
docker run --rm --network "$net" -v "$copies:/data" --user 0 "$image" mongorestore \
  --uri "$admin_in/?authSource=admin" --archive="/data/copies/$copy" --gzip \
  --nsInclude 'sightmapper.*' --nsFrom 'sightmapper.*' --nsTo 'restored.*'
SOURCE_URI="$admin/sightmapper?authSource=admin" RESTORED_URI="$admin/restored?authSource=admin" \
  node scripts/check-restore.mjs
# Counts say how many; the server's own hash says that every document is the same.
mongo_js '
  const hash = (name) => JSON.stringify(db.getSiblingDB(name).runCommand({ dbHash: 1 }).collections);
  if (hash("sightmapper") !== hash("restored")) { print("the documents differ"); quit(1); }
'

say 'And the check notices a loss'
mongo_js 'db.getSiblingDB("restored").marks.deleteOne({ _id: "mark-7" })' >/dev/null
if SOURCE_URI="$admin/sightmapper?authSource=admin" \
  RESTORED_URI="$admin/restored?authSource=admin" node scripts/check-restore.mjs >/dev/null; then
  die 'check-restore did not notice a missing mark'
fi
echo 'OK'
