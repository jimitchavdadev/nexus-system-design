#!/usr/bin/env bash
set -euo pipefail

STAGE="${1:-snapshot}"
OUT_DIR="data/generated/resource-reports"
mkdir -p "$OUT_DIR"
STAMP="$(date -Iseconds)"
OUT_FILE="${OUT_DIR}/resource-${STAGE}-$(date +%Y%m%d-%H%M%S).txt"

{
  echo "=== NEXUS Resource Measurement (${STAGE}) @ ${STAMP} ==="
  echo "--- Host Memory (MiB) ---"
  free -m
  echo "--- NEXUS Node/Go/Vite Processes RSS (KB) ---"
  ps -eo pid,ppid,rss,pcpu,comm,args --sort=-rss | grep -E 'nexus|vite|tsx|vitest|postgres' | head -n 20 || true
  if command -v docker >/dev/null 2>&1 && docker ps -q --filter "label=com.nexus.project=true" | grep -q .; then
    echo "--- NEXUS Container Stats ---"
    docker stats --no-stream $(docker ps -q --filter "label=com.nexus.project=true")
  else
    echo "--- NEXUS Container Stats: none running ---"
  fi
} | tee "$OUT_FILE"
echo "Saved resource report: $OUT_FILE"
