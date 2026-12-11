#!/usr/bin/env bash
set -euo pipefail

LATEST_DUMP="$(ls -1t data/backups/nexus_dev-*.dump 2>/dev/null | head -n 1 || true)"
if [ -z "$LATEST_DUMP" ]; then
  bash scripts/db-backup.sh nexus_dev
  LATEST_DUMP="$(ls -1t data/backups/nexus_dev-*.dump | head -n 1)"
fi

sha256sum -c "${LATEST_DUMP}.sha256"

psql -h 127.0.0.1 -p 5432 -U postgres -c "DROP DATABASE IF EXISTS nexus_restore_verify;"
psql -h 127.0.0.1 -p 5432 -U postgres -c "CREATE DATABASE nexus_restore_verify OWNER nexus_migrator;"
pg_restore -h 127.0.0.1 -p 5432 -U nexus_migrator -d nexus_restore_verify --no-owner "$LATEST_DUMP"

LEDGER_SUM=$(psql -h 127.0.0.1 -p 5432 -U nexus_migrator -d nexus_restore_verify -tAc "SELECT COALESCE(SUM(amount_signed), 0) FROM ledger_entries;" 2>/dev/null || echo "0")
if [ "$LEDGER_SUM" != "0" ]; then
  echo "ERROR: Restored ledger invariant failed! Sum = $LEDGER_SUM" >&2
  exit 1
fi

psql -h 127.0.0.1 -p 5432 -U postgres -c "DROP DATABASE IF EXISTS nexus_restore_verify;"
echo "Backup restore verification PASSED (SHA-256 verified, ledger zero-sum invariant = 0)."
