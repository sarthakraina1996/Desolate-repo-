#!/bin/bash
# Bright Board by BrainADZ Live, version @VERSION@, for an Ubuntu server.
# Sets up a new server, or updates one that this kit set up:
#     sudo bash @NAME@
# The program itself follows after the last line of this script.
set -euo pipefail
umask 022
stop() { echo "$1" >&2; exit 1; }
[ "$(id -u)" = 0 ] || stop "Type sudo before it: sudo bash $0"
[ "$(uname -s) $(uname -m)" = "Linux @MACHINE@" ] || stop "This file is for a server with a @MACHINE@ processor. This one is $(uname -s) $(uname -m)."
self=$(readlink -f "$0")
[ "$(stat -c %s "$self")" = "$((@HEAD@ + @SIZE@))" ] || stop "The file did not arrive whole. Copy it to the server again."
[ "$(tail -c +$((@HEAD@ + 1)) "$self" | sha256sum | cut -d' ' -f1)" = "@SHA@" ] || stop "The file was damaged on the way. Copy it to the server again."
mkdir -p /opt/bright-board/releases
[ "$(df -Pk /opt/bright-board | awk 'NR==2{print $4}')" -gt 1500000 ] || stop "There is too little room on the disk: 1.5 GB is needed to unpack this. Nothing was changed."
# What a run that was cut off left behind.
find /opt/bright-board/releases -maxdepth 1 -name '.in-*' -mmin +720 -exec rm -rf --one-file-system {} +
from=$(mktemp -d /opt/bright-board/releases/.in-XXXXXX)
trap 'rm -rf --one-file-system "$from"' EXIT
tail -c +$((@HEAD@ + 1)) "$self" | tar -xz -C "$from" --no-same-owner
chmod 755 "$from"
"$from/runtime/node" --disable-warning=ExperimentalWarning "$from/kit/cli.js" arrived --from "$from" "$@"
exit
