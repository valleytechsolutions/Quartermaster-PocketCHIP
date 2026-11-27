#!/bin/sh
xset -dpms s off s noblank
setxkbmap -layout us -option lv3:ralt_switch
cd /opt/quartermaster || exit
exec /usr/bin/python3 -m quartermaster --display pocketchip --no-splash
