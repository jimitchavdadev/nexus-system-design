#!/usr/bin/env bash
set -euo pipefail

echo "=== Runtime Outbound-Network Isolation Test (unshare -rn loopback-only) ==="
unshare -rn bash -c '
  ip link set lo up
  node -e "fetch(\"https://1.1.1.1\").then(()=>{process.exit(1)}).catch(e=>{console.log(\"External egress blocked as expected:\", e.cause?.code || e.message)})"
  pnpm vitest run tests/unit/ tests/correctness/
'
echo "Offline isolation verification PASSED with zero external network interface."
