# NEXUS — Local Commerce & Logistics Intelligence Network

**NEXUS** is a local-first, multi-tenant commerce, warehouse operations, courier dispatch, observability, and distributed-systems engineering platform.

It unifies storefronts, retailer inventory, multi-warehouse fulfillment, geospatial courier allocation, analytics, and local AI intelligence into one cohesive platform engineered for strict transactional correctness, fault tolerance, and offline execution.

---

## Core Engineering Highlights

- **100% Local-First Execution:** Runs completely locally on `localhost` / isolated Docker bridge networks (`internal: true`) with zero cloud SaaS or hosted AI dependencies.
- **Database-Enforced Multi-Tenancy:** Uses a dedicated `NOBYPASSRLS` PostgreSQL 18 application role, `FORCE ROW LEVEL SECURITY` with transaction-local `set_config`, and composite `(tenant_id, id)` foreign keys.
- **Zero-Overselling & Idempotent Finance:** Deterministic ascending-ID `SELECT ... FOR UPDATE` locks + `CHECK (reserved <= on_hand)`, SHA-256 payload-bound `Idempotency-Key` checkout, strict Payment FSM (`CREATED -> PROCESSING -> SUCCEEDED | FAILED -> REFUND_PENDING -> REFUNDED`), and a zero-sum double-entry ledger.
- **Distributed Reliability Primitives:** Transactional Outbox (`FOR UPDATE SKIP LOCKED`), idempotent Inbox deduplication, Saga compensating transactions, Circuit Breakers, Bulkhead concurrency limits, Token-Bucket/Sliding-Window rate limiters, and Singleflight LRU caching.
- **Specialized Engines:** Go Haversine courier matcher, custom BM25 + Trie + Fuzzy + Vector search engine, SHA-256 CAS chunked object store, WebSocket/SSE push server, and Raft/Quorum/CRDT/WAL/LSM simulations.
- **Formal & Property Verification:** Bounded TLA+ TLC verification (`InventoryReservation`, `PaymentProcessing`, `OrderLifecycle`), `fast-check` property-based tests, Jepsen-style linearizability history checker, and `unshare -rn` network-isolated offline verification.
- **Modular Governance & Strict Storage Ceiling:** Bounded contexts verified via `scripts/check-arch-fitness.mjs`, cohesive `<= 200`-line source discipline (`scripts/check-line-limits.mjs`), and hard `<= 10 GB` footprint auditing (`scripts/storage-audit.sh`, currently `223 MB`).

---

## Repository Structure

| Path | Responsibility |
|---|---|
| `apps/portal/` | Unified React 19 + TypeScript + Vite + Tailwind UI across Storefront, Retailer, Warehouse, Delivery, Analytics, AI, Admin, Observability, Chaos & Cluster views |
| `services/core-commerce/` | Modular OLTP monolith (`16` bounded contexts: identity, catalog, inventory, cart, order, payment, warehouse, delivery, outbox, audit, notifications, reviews, sharing) |
| `services/api-gateway/` | Versioned REST (`v1`/`v2` with Deprecation headers), GraphQL BFF, OpenAPI 3.1, rate limiter & Singleflight cache |
| `services/delivery-go/` | Go geospatial courier matching worker (`HaversineKm` + workload/priority scoring) |
| `services/search/` | Inverted-index BM25, Prefix Trie autocomplete, Levenshtein fuzzy & vector search |
| `services/storage/` | SHA-256 content-addressable store (CAS) with chunked multipart uploads |
| `services/notification-ws/` | WebSocket room presence/fan-out and Server-Sent Events (SSE) push server |
| `services/analytics/` & `services/intelligence/` | Event-time tumbling windows, watermarks, MapReduce & tenant/RBAC-scoped local RAG with deterministic fallback |
| `packages/` | Shared libraries: `db`, `cache`, `resilience`, `observability`, `ids`, `event-schemas`, `shared-types`, `contracts` (`.proto`) |
| `laboratories/` & `simulations/` | Raft, Bully/Ring, Quorum KV, CRDTs, WAL/LSM/Merkle, XOR Erasure Coding, TLA+ models, Jepsen-style checker, Privacy/SBOM, 3-Region failover & Spike shedding |
| `infrastructure/` & `scripts/` | Docker Compose (`Profile B`), NGINX, Redpanda/Prometheus/Toxiproxy configs, `k3d`, Terraform, TLA+, backup/restore & architectural fitness scripts |

---

## Quickstart (Profile A: Lightweight Native)

**Prerequisites:** Node.js 22+, `pnpm`, PostgreSQL 18 (local), Go 1.24+ (for Go services), OpenJDK 17+ (optional, for TLA+ TLC verification).

```bash
make setup            # Copy .env.example -> .env & pnpm install
make db-init          # Create isolated nexus_dev / nexus_test DBs & nexus_app (NOBYPASSRLS)
make migrate          # Apply paired SQL migrations (001-005)
make seed             # Seed acme-local dev tenant, store & SKUs (aborts in production)
make dev-lite         # Start Core Commerce (:8101) + Unified Portal (:3100)
```

> **Development Seed Accounts (`acme-local`, local dev only):** `customer@acme.local`, `retailer@acme.local`, `admin@acme.local` (password: `NexusPass123!`).  
> **Release Safety:** Setting `NODE_ENV=production` refuses boot with default dev `JWT_SECRET`/`DATABASE_URL`, aborts `seed.ts`, and strips demo login shortcuts from production UI bundles.

---

## Verification Commands

```bash
make test-all          # Line limits + Arch fitness + 18-workspace typecheck + Storage audit + 17 Vitest suites
make coverage          # V8 coverage report across packages, services, laboratories & simulations
make verify-tla        # Run TLC model checker on InventoryReservation, PaymentProcessing, OrderLifecycle
make verify-offline    # Run loopback-only suites inside unshare -rn namespace (zero external egress)
make db-backup         # pg_dump + SHA-256 checksum
make db-restore-verify # Restore into temporary DB & verify double-entry ledger zero-sum invariant
make measure-resources # Capture host RAM, RSS, and container memory snapshot
(cd services/delivery-go && go test -v ./...)
(cd laboratories/performance/lockfree-go && go test -v ./...)
```

> **Operational Status Note:** Core Commerce, Gateway, Search, Storage, Analytics, Intelligence, Go modules, formal TLA+ models, offline loopback suites, and DB backup/restore are verified locally (`17` Vitest files / `34` tests, `90.03%` line coverage). `docker-compose.yml` (`docker compose config --quiet` validated), `infrastructure/local-kubernetes/`, `infrastructure/terraform/main.tf`, `tests/load/k6-commerce.js`, and Playwright E2E are configured but unverified against live container daemons/browsers.

---

## Documentation

- **[Purpose, Code Architecture & System Design (Comprehensive Guide)](docs/SYSTEM_DESIGN_AND_ARCHITECTURE.md)**
- [Full Documentation Index](docs/README.md)
- [Domain Boundaries & Service Decomposition](docs/architecture/02-ddd-and-service-decomposition.md)
- [API & Event-Driven Architecture](docs/architecture/04-api-and-event-architecture.md)
- [TLA+ Formal Verification Bounds & Code Mapping](docs/architecture/10-tla-formal-verification-guide.md)
- [Security Architecture & Threat Model](docs/operations/02-security-and-threat-model.md)
- [Operations & Troubleshooting Handbook](docs/operations/03-operations-and-troubleshooting.md)
- [Test Coverage & Traceability Matrix](docs/operations/05-test-coverage-and-traceability.md)
