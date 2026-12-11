# NEXUS — Test Coverage Report, Workspace Accounting & Feature Verification

---

## 1. Empirical V8 Coverage Summary (`pnpm vitest run --coverage`)

- **Test Runner:** Vitest `3.2.7` + `@vitest/coverage-v8@3.2.7` executed against PostgreSQL `18.7` (`nexus_test`).
- **Vitest Result:** **`17` test files passed, `34` tests passed** (0 skipped).
- **Go Test Suites:** `services/delivery-go` (`1` test passed) + `laboratories/performance/lockfree-go` (`1` test passed).
- **TLA+ TLC Model Checking (`make verify-tla`):** `3` specs passed (`InventoryReservation`, `PaymentProcessing`, `OrderLifecycle`).
- **Offline Network-Namespace Suite (`make verify-offline`):** `8` test files (`21` tests) passed inside `unshare -rn` loopback-only namespace (`ENETUNREACH` on external IP).
- **Aggregate V8 Coverage (`4,465` instrumented lines across `packages/*/src`, `services/*/src`, `laboratories`, `simulations`):**
  - **Statements / Lines:** **`90.03%`** (`4,020 / 4,465`)
  - **Functions:** **`92.39%`** (`340 / 368`)
  - **Branches:** **`81.98%`** (`874 / 1,066`)

---

## 2. Workspace Package Breakdown (`18` pnpm projects)

Why `pnpm -r` reports `18 workspace projects`:
- **Root (`1`):** `nexus-platform` (`package.json`)
- **Apps (`1`):** `@nexus/portal` (`apps/portal`)
- **Shared TS Packages (`7`):** `@nexus/cache`, `@nexus/db`, `@nexus/event-schemas`, `@nexus/ids`, `@nexus/observability`, `@nexus/resilience`, `@nexus/shared-types` *(Note: `packages/contracts/` holds `.proto` definitions and has no `package.json`)*
- **TS Services (`7`):** `@nexus/analytics`, `@nexus/api-gateway`, `@nexus/core-commerce`, `@nexus/intelligence`, `@nexus/notification-ws`, `@nexus/search`, `@nexus/storage` *(Note: `services/delivery-go` is a Go module, not a pnpm package)*
- **Distributed Simulation Workspaces (`2`):** `@nexus/labs` (`laboratories/`), `@nexus/sims` (`simulations/`)
- **Total pnpm projects:** `1 + 1 + 7 + 7 + 2 = 18` (plus `2` Go modules and `1` Protobuf contract dir).

---

## 3. Feature-to-Test & Verification Status Traceability Matrix

| Feature / Subsystem | Verification Evidence | Operational Status |
|---|---|---|
| Registration, Argon2id, Refresh Rotation & Reuse Revocation | `tests/integration/commerce-lifecycle.test.ts` | **Operational & Tested** |
| Release Safety (Prod JWT/DB guard, Seed prod abort, Dev-only UI shortcuts) | `tests/security/release-safety-and-edge-guards.test.ts` | **Operational & Tested** |
| PostgreSQL 18 `NOBYPASSRLS` + `FORCE ROW LEVEL SECURITY` + RBAC + IDOR | `tests/security/tenant-rbac-isolation.test.ts` | **Operational & Tested** |
| Concurrent `stock=1` Two-Buyer Race | `tests/concurrency/inventory-race.test.ts` | **Operational & Tested** |
| Idempotent Orders, Payment FSM, Zero-Sum Ledger, Cancel/Refund | `tests/integration/commerce-lifecycle.test.ts` | **Operational & Tested** |
| Cart CRUD, Optimistic Product Price Conflict, Stock Bounds, Contacts | `tests/security/release-safety-and-edge-guards.test.ts` | **Operational & Tested** |
| Notification Retry/DLQ & Paired `up/down/up` Migrations | `tests/integration/notifications-migrations.test.ts` | **Operational & Tested** |
| Reviews/Upvotes, URL Shortener, Expiring Document Sharing | `tests/integration/reviews-sharing.test.ts` | **Operational & Tested** |
| Saga Compensation, Outbox/Inbox, Warehouse Transfer, Courier Dispatch | `tests/integration/saga-outbox-warehouse-delivery.test.ts` | **Operational & Tested** |
| Go Courier Matcher (`delivery-go`) & Lock-Free Counter (`lockfree-go`) | `go test -v ./...` in both Go modules | **Operational & Tested** |
| Gateway (REST v1/v2, GraphQL BFF, OpenAPI, Rate Limit) & Cache/Resilience | `tests/unit/gateway.test.ts`, `tests/unit/cache-resilience.test.ts` | **Operational & Tested** |
| Search (BM25/Trie/Fuzzy/Vector) & CAS Multipart Deduplicated Storage | `tests/unit/search-storage.test.ts` | **Operational & Tested** |
| Chaos/Circuit-Breaker, Traffic Spike Shedding, Prometheus, SLO | `tests/chaos/fault-injection-and-spike.test.ts` | **Operational & Tested** |
| Raft, Bully/Ring, Fencing, Quorum KV, CRDT Merge, LSM/WAL, 3-Region Failover | `tests/unit/consensus-crdt-storage-regions.test.ts`, `storage-lsm-erasure-sse-errors.test.ts` | **Tested (Sim/Engine)** |
| Analytics Windows/Watermarks/MapReduce & Local RAG/AI Inference Sims | `tests/integration/analytics-intelligence.test.ts` | **Operational & Tested** |
| TLA+ 3 Models (`InventoryReservation`, `PaymentProcessing`, `OrderLifecycle`) | `make verify-tla` (TLC) | **Formally Verified (Bounded)** |
| `fast-check` PBT & **Jepsen-style offline history invariant checker** | `tests/correctness/pbt-jepsen-privacy-labs.test.ts` | **Tested (Offline History Checker)** |
| Runtime Outbound-Network Isolation (`unshare -rn`) | `make verify-offline` (`8` suites, `21` tests, `ENETUNREACH` check) | **Verified Loopback-Only** |
| Portal React/TS Typecheck & Production Vite Bundle | `pnpm --filter @nexus/portal typecheck && build` | **Built Cleanly (No Live Playwright Run)** |
| `docker-compose.yml` (Profile B), `k3d` manifests, `terraform`, `k6`, `Playwright` | `docker compose config --quiet` only | **Configured (Unverified Live)** |
