#!/bin/bash
# Compile a firmware .ino on a normal computer with fake hardware (stub/), then replay recordings through it.
# Run from the repo root:
#   tools/sim/firmware_replay/build.sh firmware/rep_counter_v18/rep_counter_v18.ino
#   /tmp/fwsim workout                      # full hands-free workout: curls, presses, raises, by-hand
#   /tmp/fwsim single <recording.csv> <mode 0-4> <seed>   # one set after 30 s of random moving around
#   /tmp/fwsim idle <mode 0-4>              # 20 min of moving around: should give 0 sets
#   /tmp/fwsim manual <recording.csv> <mode> # old tap-to-start flow
set -e
D=$(dirname "$0")
(echo '#include "Arduino.h"'; cat "$1") > "$D/sketch.cpp"
g++ -std=c++17 -O1 -I"$D/stub" -o /tmp/fwsim "$D/main.cpp"
rm "$D/sketch.cpp"
echo "built /tmp/fwsim"
