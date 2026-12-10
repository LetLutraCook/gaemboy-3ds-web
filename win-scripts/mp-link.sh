#!/bin/bash
# Browser 1 creates a room, browser 2 joins it.
cd C:/Users/lutra/git/baselines/win-scripts || exit 1
S=C:/Users/lutra/AppData/Local/Temp/claude/s/510859588834/scratchpad
R=$(node edge-cdp.mjs 9333 "${MATCH:-localhost}" tests/mp-create.js); echo "$R"
C=$(echo "$R" | grep -oE '"code": *"[A-Z0-9]+"' | grep -oE '[A-Z0-9]{6}'); [ -n "$C" ] || exit 1
sed "s/CODE/$C/" tests/mp-join.js > $S/mp-join.js; node edge-cdp.mjs 9334 "${MATCH:-localhost}" $S/mp-join.js
