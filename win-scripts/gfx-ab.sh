#!/bin/bash
# Graphics A/B from a cold boot: frame split, WebGL calls and the CPU time of the browser's GPU
# process over 30 s.   usage: gfx-ab.sh "<extra URL params>" <name> [rom=sm3dl] [settle ms=45000]
cd C:/Users/lutra/git/baselines/win-scripts || exit 1
S=C:/Users/lutra/AppData/Local/Temp/claude/s/510859588834/scratchpad
ROM=${3:-sm3dl}
gpu() { powershell -NoProfile -Command "\$i=(Get-CimInstance Win32_Process -Filter \"Name='msedge.exe'\" | ? { \$_.CommandLine -match 'type=gpu-process' -and \$_.CommandLine -match 'edge-test|9333|user-data-dir' }).ProcessId; (Get-Process -Id \$i | Measure-Object CPU -Sum).Sum.ToString([cultureinfo]::InvariantCulture)"; }
powershell -NoProfile -ExecutionPolicy Bypass -File fresh-edge.ps1 -Angle d3d11 -Keep > /dev/null || exit 1
node edge-pickfile.mjs 9333 "" "http://localhost:8766/?mute$1" "C:/Users/lutra/roms/3ds/$ROM.3ds" 30 > /dev/null 2>&1
CDP_TIMEOUT_MS=90000 node edge-play.mjs 9333 localhost "wait:${4:-45000}" 0 $S/gfx-$2-a.png > /dev/null 2>&1
A=$(gpu)
CDP_TIMEOUT_MS=90000 node edge-play.mjs 9333 localhost "wait:30000" 0 $S/gfx-$2-b.png > /dev/null 2>&1
B=$(gpu)
echo "== $2 ($ROM)"
python -I -c "print('gpu process CPU: %.2f s per 30 s' % ($B-$A))"
timeout 20 node edge-cdp.mjs 9333 localhost tests/gfxstats.js | python -I -c "import sys,json; print(json.loads(sys.stdin.read()))"
