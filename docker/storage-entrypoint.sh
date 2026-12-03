#!/bin/sh
# Prepares Fileaholic's private storage before Apache starts, then hands over
# to the PHP image's own entrypoint.
#
# STORAGE_PATH is resolved exactly like backend/lib/storage.php fh_storage_root():
#   unset/empty -> <backend>/storage
#   relative    -> <backend>/<STORAGE_PATH>
#   absolute    -> used as is (trailing slashes removed)
# This runs at container start (not only at build time) because a STORAGE_PATH
# set in the hosting dashboard, or a mounted disk, only exists at run time.
#
# Directories are owned by the Apache/PHP user (www-data) with mode 0770:
# no access for other users, no chmod 777.
set -u

BACKEND_DIR=/opt/fileaholic/backend
RUN_USER="${APACHE_RUN_USER:-www-data}"
RUN_GROUP="${APACHE_RUN_GROUP:-www-data}"

storage="${STORAGE_PATH:-}"
case "$storage" in
    '') storage="$BACKEND_DIR/storage" ;;
    /*) ;;
    *) storage="$BACKEND_DIR/$storage" ;;
esac
while [ "${storage%/}" != "$storage" ] && [ "$storage" != "/" ]; do
    storage="${storage%/}"
done

is_root=0
[ "$(id -u)" = "0" ] && is_root=1

# The storage root itself is only taken over when this script creates it, so a
# STORAGE_PATH pointing at a shared directory (e.g. /tmp) is never re-owned.
if [ ! -d "$storage" ]; then
    if mkdir -p "$storage"; then
        if [ "$is_root" = "1" ]; then
            chown "$RUN_USER:$RUN_GROUP" "$storage" && chmod 0770 "$storage" \
                || echo "[fileaholic] WARNING: could not set owner/permissions on $storage" >&2
        fi
    else
        echo "[fileaholic] WARNING: could not create storage directory $storage" >&2
    fi
fi

# Same areas as fh_storage_dir() accepts; these belong to Fileaholic alone.
for area in files tmp logs cache locks; do
    dir="$storage/$area"
    if ! mkdir -p "$dir"; then
        echo "[fileaholic] WARNING: could not create storage directory $dir" >&2
        continue
    fi
    if [ "$is_root" = "1" ]; then
        chown "$RUN_USER:$RUN_GROUP" "$dir" && chmod 0770 "$dir" \
            || echo "[fileaholic] WARNING: could not set owner/permissions on $dir" >&2
    fi
done

exec docker-php-entrypoint "$@"
