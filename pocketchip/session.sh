#!/bin/sh
# Debian puts iw in /usr/sbin, outside the PocketCHIP user's login PATH.
export PATH="$PATH:/usr/sbin"
xset -dpms s off s noblank
cd /opt/quartermaster || exit
exec /usr/bin/python3 -m quartermaster --display pocketchip --no-splash
