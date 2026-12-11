#!/usr/bin/env bash
set -euo pipefail

DB_NAME="${1:-nexus_dev}"
BACKUP_DIR="data/backups"
mkdir -p "$BACKUP_DIR"
STAMP="$(date +%Y%m%d-%H%M%S)"
DUMP_FILE="${BACKUP_DIR}/${DB_NAME}-${STAMP}.dump"

pg_dump -h 127.0.0.1 -p 5432 -U postgres -Fc -f "$DUMP_FILE" "$DB_NAME"
sha256sum "$DUMP_FILE" > "${DUMP_FILE}.sha256"
echo "Backup created and checksummed: ${DUMP_FILE}"
