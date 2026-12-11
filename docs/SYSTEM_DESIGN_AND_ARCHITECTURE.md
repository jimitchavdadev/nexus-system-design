# NEXUS — Purpose, Code Architecture & System Design

**NEXUS (Local Commerce & Logistics Intelligence Network)** is a local-first, multi-tenant commerce, warehouse operations, courier dispatch, observability, and distributed-systems engineering platform.

---

## 1. Purpose & Problem Statement

### 1.1 Real-World Business Problem
Small and medium-sized retailers, wholesalers, regional warehouses, and hyperlocal delivery fleets frequently operate across disconnected software systems (isolated POS terminals, manual stock spreadsheets, ad-hoc courier chat dispatch, and unintegrated payment processors). That fragmentation creates five high-severity failure modes:

1. **Inventory Overselling:** Concurrent buyer checkouts read stale stock counts and commit more units than physically exist on hand.
2. **Duplicate Orders & Double Charges:** Client network timeouts and retries create duplicate orders or double payment captures without strict idempotency enforcement.
3. **Payment–Fulfilment Split Brain:** Payment capture succeeds while inventory confirmation or downstream fulfilment fails, leaving money collected without reserved goods.
4. **Blind Logistics & Dispatch:** Couriers are allocated manually without distance scoring, workload balancing, or failure-safe reassignment.
5. **Fragile Operations & Cross-Tenant Risk:** Missing structured telemetry, unisolated tenant queries, and synchronous tight coupling turn transient single-node glitches into platform-wide outages.

### 1.2 Platform Scope & Participant Roles (`apps/portal`)
NEXUS unifies the entire order-to-delivery lifecycle inside one role-aware SPA (`apps/portal/src/components/`) backed by strict server-side RBAC and PostgreSQL Row-Level Security:

- **Storefront (`CustomerView`):** Product discovery, search, cart management, idempotent checkout, payment lifecycle, order tracking, cancellations, reviews, and short links.
- **Retailer Operations (`RetailerView`):** Multi-store catalog administration, optimistic-versioned pricing/promotions, order review, refunds, and revenue views.
- **Warehouse Operations (`WarehouseView`):** Multi-warehouse inventory counts, stock transfers, reservation tracking, and CRDT-backed concurrent operator note synchronization.
- **Delivery Dispatch (`DeliveryView`):** Courier availability management, geospatial dispatch assignment, route scoring, Proof of Delivery (PoD), and reassignment.
- **Administration & Observability (`AdminView`, `ObservabilityView`, `FaultConsoleView`):** Tenant governance, audit log inspection, RED latency percentiles, Prometheus metrics, SLO error-budget burn, and programmable fault injection.
- **Analytics, Intelligence & Cluster Operations (`AnalyticsView`, `IntelligenceView`, `ArchitectureExplorerView`, `InfraView`, `DsLabView`):** Event-time windowed metrics, deterministic local RAG & forecasting, interactive blast-radius explorer, and reproducible Raft/Quorum/CRDT/3-Region failover simulations.

### 1.3 Non-Negotiable Engineering Constraints
1. **100% Local-First Execution:** Zero runtime reliance on AWS, GCP, Azure, Supabase, Firebase, hosted brokers, or external LLM APIs.
2. **Database-Enforced Multi-Tenancy:** Every tenant table enforces PostgreSQL `FORCE ROW LEVEL SECURITY` via a `NOBYPASSRLS` application role paired with composite `(tenant_id, id)` foreign keys.
3. **Bounded `<= 10 GB` Total Footprint:** Audited continuously across source, PostgreSQL databases, labeled Docker images/volumes, generated data, backups, and optional models via `scripts/storage-audit.sh` (`Warn: 7 GB`, `Soft Block: 8 GB`, `Hard Fail: 10 GB`).
4. **Hardware-Conscious Runtime:** Built in TypeScript/Node, Go, and Vite without heavy JVM dependencies (Redpanda replaces JVM Kafka + ZooKeeper; custom BM25 + vector search replaces JVM Elasticsearch).

---

## 2. Code Architecture

### 2.1 Monorepo Topology (`18` pnpm Projects + `2` Go Modules + `.proto` Contracts)

```text
nexus-system-design/
├── apps/
│   └── portal/                 # React 19 + TypeScript + Vite + Tailwind CSS unified SPA
├── services/
│   ├── api-gateway/            # Edge REST v1/v2, GraphQL BFF, OpenAPI 3.1, Rate Limiter, LRU+Singleflight
│   ├── core-commerce/          # Bounded-context modular OLTP monolith (:8101)
│   ├── delivery-go/            # Go geospatial courier matching engine (:8104)
│   ├── search/                 # Custom BM25 inverted index, Trie autocomplete, Fuzzy & Cosine search (:8105)
│   ├── notification-ws/        # WebSocket room presence/fan-out + SSE push server (:8106)
│   ├── analytics/              # Tumbling windows, watermarks, late events, MapReduce, schema registry (:8107)
│   ├── storage/                # SHA-256 content-addressable store (CAS) + resumable multipart upload (:8109)
│   └── intelligence/           # RBAC/tenant-scoped local vector RAG & deterministic fallback engine (:8110)
├── packages/
│   ├── shared-types/           # Roles, Order/Payment FSM guards, typed domain AppErrors
│   ├── db/                     # pg.Pool wrapper, transaction-local RLS runner, retryable Tx, SQL migrator
│   ├── cache/                  # In-memory LRU cache + cache-aside/write-through/singleflight helpers
│   ├── resilience/             # TokenBucket, SlidingWindow, CircuitBreaker, Bulkhead, Jitter Retry, Chaos registry
│   ├── observability/          # Structured JSON logger, W3C traceparent spans, Prometheus /metrics, SLOs
│   ├── ids/                    # 64-bit Snowflake ID generator & monotonic ULID
│   ├── event-schemas/          # Lamport & Vector clock primitives + typed domain event contracts
│   └── contracts/              # delivery.proto (gRPC service definition)
├── laboratories/               # Consensus (Raft, Bully/Ring), Quorum KV, CRDTs, WAL/LSM/Erasure, SWIM/Chandy-Lamport, Go lock-free counter, TLA+ models & Jepsen checker, Privacy/SBOM
├── simulations/                # 3-region failover, primary-replica lag, consistent-hash shard rebalancing, traffic spike shedding
├── infrastructure/             # Dockerfiles, NGINX L7 LB config, Redpanda/Prometheus/Toxiproxy configs, k3d manifests, Terraform
├── scripts/                    # Line limits, arch fitness, DB init/backup/restore verify, TLA+ TLC runner, offline isolation verifier, storage audit
└── tests/                      # Unit, integration, concurrency, chaos, correctness (PBT/Jepsen), security & load scripts
```

### 2.2 Bounded Contexts & Layered Modularity (`services/core-commerce`)
Rather than prematurely scattering tightly coupled transactional tables across independent RPC networks, NEXUS structures its core OLTP domain as a strict **modular monolith** organized into isolated bounded contexts inside `services/core-commerce/src/modules/`:

```text
services/core-commerce/src/modules/<context>/
├── index.ts              # Public bounded-context facade (the ONLY allowed cross-module import surface)
├── routes/*.routes.ts    # Fastify HTTP transport, Zod schema validation, RBAC guards
├── services/*.service.ts # Domain use cases, FSM enforcement, locking & saga orchestration
└── repositories/*.repo.ts# Pure SQL persistence adapters executed inside withTenantTx(...)
```

**Implemented Bounded Contexts:**
`identity`, `catalog`, `inventory`, `cart`, `order`, `payment`, `warehouse`, `delivery`, `notification`, `outbox`, `reviews`, `sharing`, `audit`, `analytics-intel`, `observability`, and `lab`.

### 2.3 Automated Architectural Governance
Two automated scripts run on every `make lint` / `make test-all`:
1. **Bounded-Context Dependency Fitness (`scripts/check-arch-fitness.mjs`):** Parses import graphs across all `55` module files to fail the build if any bounded context imports another context's internal `repositories/`, `services/`, or `routes/`, bypassing `index.ts`.
2. **Cohesive File-Length Discipline (`scripts/check-line-limits.mjs`):** Keeps ordinary runtime files `.ts`/`.tsx`/`.go` at `<= 200` lines (with explicit rationale required up to `350` lines via `@line-limit-exception:`) so files stay cohesive without god-classes.

### 2.4 Production Release Safety Guards
- **`services/core-commerce/src/config.ts`:** When `NODE_ENV=production`, server boot immediately throws if `JWT_SECRET` or `DATABASE_URL` still match local development defaults.
- **`services/core-commerce/src/seed.ts`:** `assertSeedAllowed()` aborts execution if `NODE_ENV=production` so demo accounts/tenants can never accidentally seed production.
- **`apps/portal/src/components/AuthPanel.tsx`:** Demo quick-login buttons are gated behind `!import.meta.env.PROD` so Vite tree-shakes them completely out of production bundles (`vite build`).

---

## 3. System Design & Runtime Architecture

### 3.1 C4 Container & Network Data Flow

```mermaid
flowchart TB
    Browser["Web Portal (React 19 / Vite :3100)"] -->|"HTTP/1.1 · WS · SSE"| NGINX["NGINX L7 Reverse Proxy (:8088)"]
    NGINX --> GW["API Gateway / BFF (:8100)\nREST v1/v2 · GraphQL BFF · Token-Bucket · LRU Cache"]

    GW -->|"REST / Internal"| CORE["Core Commerce (:8101)\n16 Bounded Contexts · Saga Orchestrator"]
    GW -->|"Search"| SEARCH["Search Engine (:8105)\nBM25 · Prefix Trie · Levenshtein · Cosine Vector"]
    GW -->|"Media / PoD"| STORE["CAS Object Store (:8109)\nSHA-256 Dedup · Resumable Multipart"]

    CORE -->|"NOBYPASSRLS + FORCE RLS"| PG[("PostgreSQL 18 (:5432/:55432)\nOLTP · Outbox · Inbox · Double-Entry Ledger")]
    CORE -->|"Haversine Dispatch"| DELGO["Delivery Matcher (Go :8104)"]
    CORE -->|"Outbox SKIP LOCKED"| RP["Redpanda Event Stream (:19092)"]

    RP -->|"Live Updates"| WS["Realtime WS/SSE (:8106)"]
    RP -->|"Windowed Events"| ANALYTICS["Stream & Batch Analytics (:8107)"]
    ANALYTICS --> INTEL["Local Intelligence (:8110)\nRBAC RAG + Deterministic Forecasting"]
```

### 3.2 Edge Gateway & Read Acceleration (`services/api-gateway`)
- **API Versioning & Deprecation:** Exposes `/api/v1/legacy/orders` with RFC `Deprecation: true` and `Sunset` headers alongside `/api/v2/orders`, plus full **OpenAPI 3.1** spec at `/openapi.json` and a **GraphQL BFF** schema at `/graphql`.
- **Rate Limiting:** Distributed-compatible token-bucket and sliding-window limiters (`packages/resilience/src/rate-limiter.ts`).
- **Stampede-Protected Caching (`packages/cache`):** Combines LRU eviction, Cache-Aside, Read-Through, Write-Through helpers, and **Singleflight coalescing** so concurrent misses on a hot catalog key execute at most one upstream query.

### 3.3 Checkout, Concurrency, Saga & Outbox Sequence Flow

```mermaid
sequenceDiagram
    autonumber
    actor Buyer
    participant GW as API Gateway
    participant Order as Order & Saga Service
    participant Inv as Inventory Repo (PG18)
    participant Pay as Payment & Ledger Repo
    participant Outbox as Outbox Table (ACID)

    Buyer->>GW: POST /api/v1/orders (Idempotency-Key)
    GW->>Order: Forward with X-Correlation-ID & traceparent
    Order->>Order: Verify Idempotency-Key + SHA-256 payload hash
    Order->>Inv: Sort productIds ASC -> SELECT ... FOR UPDATE
    alt Insufficient Stock
        Inv-->>Order: Reject -> 409 INSUFFICIENT_STOCK (Rollback)
        Order-->>Buyer: 409 Conflict
    else Stock Reserved (reserved <= on_hand)
        Order->>Pay: Transition Payment CREATED -> PROCESSING -> SUCCEEDED + Double-Entry Ledger
        alt Downstream Confirmation Fails (Scenario 3 Fault)
            Order->>Inv: Compensate -> releaseStockInTx
            Order->>Pay: Compensate -> refundOrderPaymentInTx (REFUNDED + Reversal Ledger)
            Order->>Outbox: Record ORDER_COMPENSATED audit & outbox event
            Order-->>Buyer: 409/500 Triggered Compensation
        else Confirmed
            Order->>Inv: Commit stock decrement (on_hand -= qty, reserved -= qty)
            Order->>Outbox: INSERT INTO outbox_events (same ACID tx)
            Order-->>Buyer: 201 Created (CONFIRMED)
        end
    end
```

---

## 4. Data Architecture & PostgreSQL 18 Invariants

### 4.1 Database-Enforced Multi-Tenancy
Application-level `WHERE tenant_id = $1` filters are treated as defense-in-depth, **never** as the primary boundary:
- Runtime connections authenticate as `nexus_app` (`NOSUPERUSER NOBYPASSRLS`).
- Every tenant-owned table enables `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY`.
- Every database transaction runs through `withTenantTx` (`packages/db/src/tenant-tx.ts`), executing `SELECT set_config('app.current_tenant_id', $1, true)` (`is_local = true`). Because setting scope is strictly transaction-local, pooled connections (`pg.Pool max: 15`, `statement_timeout: 5000ms`) can never leak tenant context across requests.
- Cross-table relations use **composite foreign keys `(tenant_id, id)`** to reject cross-tenant references at the storage layer.

### 4.2 Inventory Concurrency Control & Double-Entry Ledger
- **No Overselling:** `reserveStockInTx` sorts cart SKUs lexicographically (`productId ASC`) prior to acquiring PostgreSQL `SELECT ... FOR UPDATE` row locks, preventing circular deadlocks (`40P01`). The database reinforces safety with `CHECK (on_hand >= 0 AND reserved >= 0 AND reserved <= on_hand)`. `withRetryableTenantTx` wraps `SERIALIZABLE` / contention transactions with bounded jitter retries on SQLSTATE `40001` / `40P01`.
- **Payment State Machine & Ledger:** `PaymentIntent` transitions are gated by explicit FSM transitions (`CREATED -> PROCESSING -> SUCCEEDED | FAILED -> REFUND_PENDING -> REFUNDED`), enforced by partial unique index `uq_order_succeeded_payment`, `UNIQUE (tenant_id, idempotency_key)`, and balanced `ledger_entries` rows (`CUSTOMER_CLEARING` / `MERCHANT_SETTLEMENT`) whose sum across every tenant/transaction equals `0`.
- **Schema Lifecycle & Recovery:** Migrations `001`–`005` under `services/core-commerce/migrations/` pair every `.up.sql` with a tested `.down.sql`. `scripts/db-backup.sh` and `scripts/db-restore-verify.sh` verify `pg_dump -Fc` + SHA-256 restore integrity and assert the ledger zero-sum invariant in a clean temporary database.

---

## 5. Subsystems, Search, Storage & Distributed Fault Tolerance

### 5.1 Specialized Local Services
- **Search (`services/search`):** Inverted-index BM25 scorer with tokenization/stemming, Prefix Trie autocomplete, Levenshtein fuzzy tolerance, and character n-gram cosine similarity (`~80 MB` footprint, zero JVM).
- **Content-Addressable Storage (`services/storage`):** Computes SHA-256 content hashes for block deduplication, maintains reference counts, supports resumable chunked multipart uploads, and enforces TTL purge policies.
- **Geospatial Courier Matcher (`services/delivery-go`):** Written in Go (`1.27`), ranks couriers using Haversine distance, active workload, rating, and priority flags; exposes gRPC contract (`packages/contracts/delivery.proto`) and HTTP health/match endpoints with deterministic TS fallback if unreachable.
- **Stream & Batch Analytics (`services/analytics`) + Local Intelligence (`services/intelligence`):** Tumbling event-time windows, bounded watermarks, late-event capture, MapReduce rollups, Schema Registry versioning, and tenant/RBAC-scoped local RAG with deterministic stockout & delay prediction fallback.

### 5.2 Distributed Systems & Formal Verification Engines
- **Consensus & Replication (`laboratories/consensus/`, `laboratories/distributed-systems/`, `simulations/`):** Leader election (Raft term/majority log replication, Bully, Ring), fencing tokens, tunable Quorum KV (`N=3, R=2, W=2`) with sloppy hints & auto read-repair, state-based CRDTs (`GCounter`, `PNCounter`, `ORSet`), and a 3-Region failover topology simulator.
- **Storage Internals (`laboratories/storage-engines/`):** Append-only CRC-protected WAL, MemTable + immutable SSTable LSM-tree with compaction metrics, Bloom filter, Merkle tree diff repair, and XOR parity erasure coding.
- **Observability & Chaos (`packages/observability/`, `packages/resilience/`):** Structured JSON logs with `X-Correlation-ID` + W3C `traceparent` distributed tracing, Prometheus text exposition (`/metrics`), tail latency quantiles (`P50/P90/P95/P99`), SLO error-budget calculation, Circuit Breaker (`CLOSED -> OPEN -> HALF_OPEN`), Bulkhead, and `ChaosFaultRegistry`.
- **Formal Methods (`laboratories/formal-methods/tla/`, `tools/tla/tla2tools.jar`):** Bounded exhaustive TLC model checking across **3 TLA+ specifications** (`InventoryReservation.tla` — `1,381` states, `PaymentProcessing.tla` — `2,242` states, `OrderLifecycle.tla` — `45` states) modeling network duplication, drops, and retries with `0` invariant violations, complemented by `fast-check` property-based tests and an offline Jepsen-style linearizability history checker.

---

## 6. Verification Evidence & Honest Operational Boundaries

| Check / Artifact | Execution Scope | Measured Result |
|---|---|---|
| **Static Fitness & Typecheck (`make lint`)** | All `18` pnpm workspaces + `55` module files | **Passed:** `0` line-limit or boundary violations |
| **Test Suite & V8 Coverage (`make test-all && make coverage`)** | Node/Fastify + real PostgreSQL `18.7` (`nexus_test`) | **Passed:** `17` files, `34` tests · **`90.03%`** lines, **`92.39%`** funcs, **`81.98%`** branches |
| **Go Test Suites** | `services/delivery-go` & `laboratories/performance/lockfree-go` | **Passed:** Both modules `go test -v ./...` green |
| **Formal Model Checking (`make verify-tla`)** | TLC2 via OpenJDK 17 | **Passed:** All `3` bounded models `0` errors |
| **Loopback-Only Offline Test (`make verify-offline`)** | `unshare -rn` isolated namespace (external IP -> `ENETUNREACH`) | **Passed:** `8` suites (`21` tests) with zero internet access |
| **Database Backup & Restore (`make db-backup && make db-restore-verify`)** | PostgreSQL `nexus_dev` -> SHA-256 -> temporary restore DB | **Passed:** Ledger sum verified `0` |
| **Storage Audit (`make storage-audit`)** | Project dir + `nexus_*` DBs + labeled Docker assets | **Passed:** **`223 MB / 10,240 MB`** hard cap |
| **Profile B Docker Compose, `k3d`, Terraform, `k6`, Playwright** | Config & manifests (`docker compose config --quiet`) | **Configured (Unverified Live)** — manifests validated structurally; not executed against live multi-container daemons or headless browser sessions |
