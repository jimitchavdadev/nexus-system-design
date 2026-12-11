# NEXUS — Domain-Driven Design Boundaries & Service Decomposition

> **Architectural Stance:** Core transactional domains operate inside a bounded modular monolith (`core-commerce`) with strict schema/module isolation, paired with independently deployed edge/compute/storage services (`api-gateway`, `delivery-go`, `search`, `notification-ws`, `storage`, `analytics`, `intelligence`).

---

## 1. Domain-Driven Design (DDD) Bounded Contexts

NEXUS partitions the business domain into **9 explicit Bounded Contexts**, each owning its ubiquitous language, invariants, and persistence schema.

| Bounded Context | Core Responsibility | Key Aggregates & Entities | Primary Invariant |
|---|---|---|---|
| **1. Identity & Tenancy** | Users, auth, RBAC/ABAC, multi-tenant isolation, KYB verification, quotas, audit trail. | `Tenant`, `User`, `RoleBinding`, `Session`, `ApiKey`, `AuditEntry` | Every tenant-owned entity carries a verified `tenant_id`; cross-tenant data leakage is impossible. |
| **2. Merchant & Catalog** | Retailers, stores, suppliers, products, SKUs, dynamic pricing, promotions, reviews, short URLs. | `Merchant`, `Store`, `Product`, `Sku`, `Promotion`, `Supplier`, `Review` | SKU prices and tenant ownership are authoritative here; snapshots are copied to orders at checkout. |
| **3. Inventory & Warehouse** | Warehouses, bins, batches/lots, stock levels, reservations, transfers, reconciliation, CRDT ops log. | `Warehouse`, `StockItem`, `BatchLot`, `Reservation`, `StockTransfer` | `reserved + committed <= on_hand` (under strong mode); reservations expire via lease TTL if unconfirmed. |
| **4. Order & Cart** | Shopping carts, checkout orchestration, order state machine, cancellations, return requests. | `Cart`, `Order`, `OrderLine`, `OrderSagaState`, `IdempotencyRecord` | An `idempotency_key` maps to at most one `Order`; state transitions follow a verified FSM. |
| **5. Payment & Ledger** | Simulated payment gateway, double-entry ledger, refunds, disputes, fraud screening hooks. | `PaymentIntent`, `LedgerAccount`, `LedgerEntry`, `Refund`, `Dispute` | Double-entry sum across debits & credits equals zero; at most one capture per intent. |
| **6. Delivery & Dispatch** | Couriers, availability, geo-tracking, matching/scoring, route plans, PoD, reassignments. | `Courier`, `DeliveryAssignment`, `RoutePlan`, `TrackingPing`, `ProofOfDelivery` | An active order has at most one active `ASSIGNED`/`IN_TRANSIT` courier at any instant. |
| **7. Notification & Comms** | Multi-channel dispatch (WS/SSE, simulated email/webhook), support chat, activity feeds. | `Notification`, `ChatThread`, `ChatMessage`, `WebhookEndpoint` | At-least-once delivery with client-side deduplication by `event_id`. |
| **8. Search & Discovery** | Inverted index, BM25 ranking, autocomplete trie, faceted filters, vector similarity. | `IndexedProduct`, `SearchDocument`, `VectorEmbedding` | Eventual consistency (sub-second CDC/event sync from Catalog & Inventory). |
| **9. Analytics & Intelligence** | CDC ingestion, windowed metrics, forecasts, anomaly detection, local RAG & agent tools. | `MetricWindow`, `DemandForecast`, `IncidentRecord`, `KnowledgeChunk` | Read-only isolation from OLTP locks; queries enforce tenant/role RBAC. |

---

## 2. Context Map (Upstream / Downstream Relationships)

```mermaid
flowchart LR
    ID["Identity & Tenancy\n(Conformist / Auth Core)"] -->|"JWT + TenantCtx"| CAT["Merchant & Catalog"]
    ID -->|"JWT + TenantCtx"| ORD["Order & Cart"]
    ID -->|"JWT + TenantCtx"| INV["Inventory & Warehouse"]

    CAT -->|"Published Language\n(Catalog Events)"| SEARCH["Search & Discovery"]
    CAT -->|"Price/SKU Snapshot"| ORD

    ORD -->|"Customer-Supplier\n(Saga Commands)"| INV
    ORD -->|"ACL + Idempotent RPC\n(Payment Gateway Sim)"| PAY["Payment & Ledger"]
    ORD -->|"OrderConfirmed Event"| DEL["Delivery & Dispatch"]

    ORD & INV & PAY & DEL -->|"Domain Events\n(Outbox -> Broker)"| NOTIF["Notification & Comms"]
    ORD & INV & PAY & DEL -->|"CDC / Event Stream"| INTEL["Analytics & Intelligence"]
```

- **Anti-Corruption Layer (ACL):** `Order` communicates with `Payment & Ledger` through a strict payment adapter interface so gateway failures, timeouts, and simulated provider quirks never leak into core order domain models.
- **Published Language:** All cross-context asynchronous events follow versioned schemas in `packages/event-schemas/` (`v1`, `v2`).

---

## 3. Proposed Service Decomposition & Evolution Strategy

### Why Modular Monolith First (Phases 1–2), Then Selective Extraction (Phase 3+)?
1. **Correctness & Velocity:** In Phase 1, starting with a modular monolith lets us verify domain invariants with ACID transactions before introducing network partitions and distributed failure modes.
2. **Authentic Microservice Extraction:** In Phase 3, extracting specific contexts into standalone local processes demonstrates the *actual* pain and solutions of microservices (database-per-service, Saga orchestration, Transactional Outbox, gRPC contracts, circuit breakers, distributed tracing) without creating 15 empty boilerplate services on day 1.

### Target Service & Process Inventory

| Service / Process | Runtime | Data Ownership | Phase Introduced | Justification |
|---|---|---|---|---|
| `api-gateway` | Node.js / TS (Fastify) | Stateless (Redis rate-limit/session) | Phase 2 (behind NGINX in Phase 5) | Edge routing, JWT validation, BFF aggregation, GraphQL endpoint, idempotency guard, rate limiting. |
| `core-commerce` | Node.js / TS (Fastify) | Postgres schema `commerce` (Identity, Tenant, Merchant, Catalog, Cart, Order) | Phase 1 | Cohesive OLTP core; keeps Phase 1 fast and reliable under low RAM. |
| `inventory-service` | Node.js / TS (extracted in Ph 3) | Postgres schema `inventory` (separate DB in Ph 3) + Redis leases | Phase 1 module → Phase 3 process | High-contention concurrency lab (optimistic vs pessimistic vs fenced lock, CRDT ops). |
| `payment-service` | Node.js / TS or Go | Postgres schema `ledger` (immutable double-entry) | Phase 1 module → Phase 3 process | Isolates financial state machine, gRPC payment simulator, chaos/crash testing. |
| `delivery-service` | Go (or TS) | Postgres schema `delivery` + Redis geo index | Phase 2 module → Phase 3 process | Demonstrates polyglot Go + gRPC service for geospatial matching, route sim, high-frequency GPS pings. |
| `search-service` | Go / TS | SQLite FTS5 / custom inverted+BM25+vector index | Phase 2 | Demonstrates search internals (tokenization, BM25, fuzzy, hybrid vector) without heavy JVM Elasticsearch RAM overhead in lightweight mode. |
| `notification-service` | Node.js / TS | Postgres `notifications` + Redis Pub/Sub | Phase 1 module → Phase 3 process | WebSocket/SSE fan-out, presence, real-time support chat, webhook dispatcher with DLQ. |
| `analytics-intel-service` | Python / TS | DuckDB / SQLite / Postgres read views + local vector index | Phase 4 / Phase 7 | Stream & batch aggregations, forecasting, anomaly detection, local RAG + deterministic/local-LLM engine. |
| `ds-lab-runner` | Go + Node.js / TS | Ephemeral SQLite / local WAL files | Phase 5–8 | Runs isolated Raft clusters, storage engine benchmarks, 3-region simulators, Jepsen fault tests, TLA+ runner. |
