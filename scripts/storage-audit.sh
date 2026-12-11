#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WARN_MB="${NEXUS_STORAGE_WARN_MB:-7168}"
BLOCK_MB="${NEXUS_STORAGE_BLOCK_MB:-8192}"
HARD_MB="${NEXUS_STORAGE_HARD_MB:-10240}"

to_mb() { echo $(( ($1 + 1048575) / 1048576 )); }
dir_bytes() { [ -d "$1" ] && du -sb "$1" | awk '{print $1}' || echo 0; }

PROJ_BYTES=$(du -sb "$ROOT_DIR" | awk '{print $1}')
PROJ_MB=$(to_mb "$PROJ_BYTES")
GEN_MB=$(to_mb "$(dir_bytes "$ROOT_DIR/data/generated")")
BACKUP_MB=$(to_mb "$(dir_bytes "$ROOT_DIR/data/backups")")
UPLOAD_MB=$(to_mb "$(dir_bytes "$ROOT_DIR/data/uploads")")
MODEL_MB=$(to_mb "$(dir_bytes "$ROOT_DIR/data/models")")

PG_BYTES=0
if command -v psql >/dev/null 2>&1 && pg_isready -h 127.0.0.1 -p 5432 >/dev/null 2>&1; then
  PG_BYTES=$(psql -h 127.0.0.1 -p 5432 -U postgres -tAc \
    "SELECT COALESCE(SUM(pg_database_size(datname)),0) FROM pg_database WHERE datname LIKE 'nexus_%';" 2>/dev/null || echo 0)
fi
PG_MB=$(to_mb "${PG_BYTES:-0}")

DOCKER_VOL_MB=0
DOCKER_IMG_MB=0
if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
  VOL_BYTES=$(docker volume ls -q --filter "label=com.nexus.project=true" 2>/dev/null \
    | xargs -r docker volume inspect --format '{{.Mountpoint}}' 2>/dev/null \
    | xargs -r du -sb 2>/dev/null | awk '{s+=$1} END{print s+0}' || echo 0)
  DOCKER_VOL_MB=$(to_mb "${VOL_BYTES:-0}")
  IMG_BYTES=$(docker images --filter "label=com.nexus.project=true" --format '{{.Size}}' 2>/dev/null \
    | python3 -c "
import sys, re
tot = 0
mult = {'B':1,'KB':1e3,'kB':1e3,'MB':1e6,'GB':1e9,'KiB':1024,'MiB':1048576,'GiB':1073741824}
for line in sys.stdin:
  m = re.match(r'^([0-9.]+)\s*([A-Za-z]+)$', line.strip())
  if m: tot += float(m.group(1)) * mult.get(m.group(2), 1)
print(int(tot))
" 2>/dev/null || echo 0)
  DOCKER_IMG_MB=$(to_mb "${IMG_BYTES:-0}")
fi

PNPM_STORE_MB=0
PNPM_DIR="${HOME}/.pnpm-store"
if [ -d "$PNPM_DIR" ]; then
  PNPM_STORE_MB=$(to_mb "$(du -sb "$PNPM_DIR" | awk '{print $1}')")
fi

# Project dir already includes hardlinks to pnpm-store and data/*; Docker images/volumes + PG DBs are external.
TOTAL_MB=$(( PROJ_MB + PG_MB + DOCKER_VOL_MB + DOCKER_IMG_MB ))

echo "=== NEXUS Storage Audit ==="
echo "  Project Directory (incl. code, docs, tools, data/*, node_modules): ${PROJ_MB} MB"
echo "    ├─ data/generated (logs, reports, TLC states) : ${GEN_MB} MB"
echo "    ├─ data/backups (pg_dump artifacts)           : ${BACKUP_MB} MB"
echo "    ├─ data/uploads (CAS object blobs)            : ${UPLOAD_MB} MB"
echo "    └─ data/models (optional local AI models)     : ${MODEL_MB} MB"
echo "  NEXUS PostgreSQL Databases (nexus_*)            : ${PG_MB} MB"
echo "  NEXUS Docker Images (label=com.nexus.project)   : ${DOCKER_IMG_MB} MB"
echo "  NEXUS Docker Volumes (label=com.nexus.project)  : ${DOCKER_VOL_MB} MB"
echo "  Shared Host pnpm Store (global, non-exclusive)  : ${PNPM_STORE_MB} MB"
echo "  Total Attributable NEXUS Footprint              : ${TOTAL_MB} MB / ${HARD_MB} MB hard cap"

if [ "$TOTAL_MB" -ge "$HARD_MB" ]; then
  echo "ERROR: Total NEXUS footprint (${TOTAL_MB} MB) exceeded 10 GB hard limit!" >&2
  exit 2
elif [ "$TOTAL_MB" -ge "$BLOCK_MB" ]; then
  echo "BLOCKED: Total NEXUS footprint (${TOTAL_MB} MB) >= ${BLOCK_MB} MB." >&2
  exit 1
elif [ "$TOTAL_MB" -ge "$WARN_MB" ]; then
  echo "WARNING: Total NEXUS footprint (${TOTAL_MB} MB) >= ${WARN_MB} MB."
fi
