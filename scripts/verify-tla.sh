#!/usr/bin/env bash
set -euo pipefail

JAR="tools/tla/tla2tools.jar"
TLA_DIR="laboratories/formal-methods/tla"
WORK_DIR="data/generated/tlc-states"
mkdir -p "$WORK_DIR"

for MODEL in InventoryReservation PaymentProcessing OrderLifecycle; do
  echo "=== Running TLC Model Checker: ${MODEL} ==="
  java -cp "$JAR" tlc2.TLC -workers 2 -metadir "${WORK_DIR}/${MODEL}" \
    -config "${TLA_DIR}/${MODEL}.cfg" "${TLA_DIR}/${MODEL}.tla"
done
echo "All 3 TLA+ formal models verified with 0 invariant violations."
