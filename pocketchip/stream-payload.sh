#!/bin/sh
# Receive exactly SIZE compressed bytes from stdin. Verify the stream and tar.
set -eu
set -o pipefail
size=$1 digest=$2 target=$3
work=$(mktemp -d /run/quartermaster.XXXXXX)
trap 'rm -rf "$work"' EXIT
mkfifo "$work/hash-input"
sha256sum <"$work/hash-input" >"$work/hash-output" & reader=$!
if /usr/bin/dd bs=4096 iflag=fullblock,count_bytes count="$size" status=none |
    tee "$work/hash-input" |
    /usr/bin/tar --use-compress-program=/usr/bin/gzip --xattrs --xattrs-include='*' \
        --xattrs-exclude='system.posix_acl_*' --no-acls --warning=no-timestamp \
        --numeric-owner -xf - -C "$target"; then
    wait "$reader"
    grep -qx "$digest  -" "$work/hash-output"
else
    kill "$reader" 2>/dev/null || true
    wait "$reader" 2>/dev/null || true
    exit 1
fi
