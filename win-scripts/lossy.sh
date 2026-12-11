#!/bin/bash
# In a running co-op level, through udp-proxy.mjs: game steps for each "delay jitter loss% burst".
cd C:/Users/lutra/git/baselines/win-scripts || exit 1
for c in "$@"; do set -- $c; curl -s "http://127.0.0.1:8799/set?delay=$1&jitter=$2&loss=$3&burst=$4" >/dev/null; sleep 4; echo "== delay $1 jitter $2 loss $3% x$4"
curl -s "http://127.0.0.1:8799/set?delay=$1" >/dev/null
for p in 9333 9334; do node edge-cdp.mjs $p localhost tests/mp-steps.js & done; wait; curl -s http://127.0.0.1:8799/ | grep -o '"st".*'; done; curl -s "http://127.0.0.1:8799/set?delay=0&jitter=0&loss=0&burst=1" >/dev/null
