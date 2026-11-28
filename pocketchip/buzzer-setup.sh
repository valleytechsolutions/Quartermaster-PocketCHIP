#!/bin/sh
set -eu

buzzer=/sys/class/leds/quartermaster-buzzer
/sbin/modprobe ledtrig-transient
echo transient > "$buzzer/trigger"
echo 1 > "$buzzer/state"
echo 160 > "$buzzer/duration"
chgrp quartermaster-buzzer "$buzzer/activate"
chmod 0620 "$buzzer/activate"
