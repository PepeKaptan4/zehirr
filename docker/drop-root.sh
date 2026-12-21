#!/bin/sh
# SPDX-License-Identifier: Apache-2.0
# Run the service as the unprivileged user zehirr (uid 10001). Volumes created by zehirr 0.9.0 and
# earlier belong to root: when this starts as root, it hands the directories in ZEHIRR_DATA_DIRS
# over once, then drops root for good. Started as any other user, it just runs the command.
set -e
if [ "$(id -u)" = "0" ]; then
  for d in $ZEHIRR_DATA_DIRS; do
    mkdir -p "$d"
    [ "$(stat -c %u "$d")" = "10001" ] || chown -R 10001:10001 "$d"
  done
  exec setpriv --reuid=10001 --regid=10001 --clear-groups --inh-caps=-all "$@"
fi
exec "$@"
