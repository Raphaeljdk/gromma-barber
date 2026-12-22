#!/usr/bin/env bash
# Requires a trusted Linux host, Docker with postgres:18 and GnuPG.
set -Eeuo pipefail
umask 077
: "${PGHOST:?}" "${PGDATABASE:?}" "${PGUSER:?}" "${PGPASSWORD:?}"
: "${BACKUP_DIR:?}" "${BACKUP_KEY_FILE:?}"
[[ -d "$BACKUP_DIR" && -w "$BACKUP_DIR" && -r "$BACKUP_KEY_FILE" ]]
[[ $(head -n 1 "$BACKUP_KEY_FILE" | wc -c) -gt 32 ]] || exit 2
exec 9>"$BACKUP_DIR/.gromma.lock"
flock -n 9 || exit 3
export PGPORT="${PGPORT:-5432}" PGSSLMODE="${PGSSLMODE:-verify-full}"
work=$(mktemp -d "$BACKUP_DIR/.verify.XXXXXXXX")
restore=""
cleanup(){
 if [[ -n "$restore" ]]; then docker rm -fv "$restore" >/dev/null || true; fi
 rm -rf -- "$work"
}
trap cleanup EXIT
export GNUPGHOME="$work/gnupg"
mkdir -m 700 "$GNUPGHOME"
stamp=$(date -u +%Y%m%dT%H%M%SZ)
gpg_options=(--batch --no-symkey-cache --pinentry-mode loopback --passphrase-file "$BACKUP_KEY_FILE")
# Stream directly to encrypted storage. Do not pass connection secrets on the command line.
docker run --rm --pull=never --network host \
 -e PGHOST -e PGPORT -e PGUSER -e PGPASSWORD -e PGDATABASE -e PGSSLMODE \
 postgres:18 pg_dump --no-owner --no-acl --format=custom --no-password \
 | gpg "${gpg_options[@]}" --symmetric --output "$work/db.gpg"
unset PGHOST PGUSER PGPASSWORD PGDATABASE PGPORT PGSSLMODE
# No access to the source network, no host mounts and no published ports.
restore=$(docker run -d --pull=never --network none -e POSTGRES_HOST_AUTH_METHOD=trust postgres:18 postgres -c listen_addresses=)
for attempt in {1..60}; do
 if docker exec "$restore" sh -c 'test "$(cat /proc/1/comm)" = postgres && pg_isready -q -U postgres'; then break; fi
 sleep 1
done
docker exec "$restore" createdb -U postgres restore_check
gpg "${gpg_options[@]}" --decrypt "$work/db.gpg" \
 | docker exec -i "$restore" pg_restore --exit-on-error --no-owner --no-privileges -U postgres -d restore_check
docker exec "$restore" psql -X -U postgres -d restore_check -v ON_ERROR_STOP=1 -q \
 -c 'SELECT id FROM "BarberShop" LIMIT 0; SELECT id FROM "Appointment" LIMIT 0; SELECT id FROM "CentralItem" LIMIT 0; SELECT id FROM "TenantDevice" LIMIT 0;' >/dev/null
mv "$work/db.gpg" "$BACKUP_DIR/gromma-$stamp.dump.gpg"
printf 'Backup validado em ambiente isolado · %s\n' "$stamp"
