#!/usr/bin/env bash
# Copy agent reports + screenshots from the (volatile) scratch workdir into the repo.
# usage: bash sync.sh <workdir>   e.g. bash sync.sh "C:/Users/Admin/AppData/Local/Temp/claude/s/<session>/scratchpad/ux"
set -euo pipefail
W="${1:?workdir required}"; D="$(cd "$(dirname "$0")" && pwd)/runs/$(date +%Y-%m-%d)"
mkdir -p "$D"; cp -r "$W/reports" "$D/" 2>/dev/null || true
for x in a b c d; do [ -d "$W/shots-$x" ] && cp -r "$W/shots-$x" "$D/"; done
ls -R "$D" | head -50
