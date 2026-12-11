#!/usr/bin/env bash
set -euo pipefail

MODE="${1:-canary}"
BLUE_WEIGHT="${2:-90}"
GREEN_WEIGHT="${3:-10}"
OUT_DIR="data/generated/nginx"
mkdir -p "$OUT_DIR"

if [ "$MODE" = "rollback" ]; then
  BLUE_WEIGHT=100; GREEN_WEIGHT=0
elif [ "$MODE" = "promote" ]; then
  BLUE_WEIGHT=0; GREEN_WEIGHT=100
fi

cat > "${OUT_DIR}/upstream-weights.conf" <<CONF
upstream nexus_canary {
  server 127.0.0.1:8101 weight=${BLUE_WEIGHT};
  server 127.0.0.1:8111 weight=${GREEN_WEIGHT};
}
CONF

echo "Generated ${MODE} traffic split: blue=${BLUE_WEIGHT}% green=${GREEN_WEIGHT}% -> ${OUT_DIR}/upstream-weights.conf"
