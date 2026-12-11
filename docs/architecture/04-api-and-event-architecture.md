# NEXUS — API & Event-Driven Architecture

> **Scope:** External/Internal API Contracts (REST, GraphQL, gRPC, WebSockets, SSE, Webhooks) + Asynchronous Messaging, Outbox/Inbox, and Saga Architecture.

---

## 1. API Architecture

### 1.1 Protocol Selection by Use Case

| Protocol | Where Used in NEXUS | Rationale |
|---|---|---|
| **REST (HTTP/1.1 & HTTP/2, JSON)** | Public storefront, retailer/warehouse/delivery/admin CRUD, auth, checkout. | Universal browser ergonomics, OpenAPI 3.1 contracts, URL versioning (`/api/v1/...`, `/api/v2/...`), ETags, cursor/offset pagination, `Idempotency-Key` headers. |
| **GraphQL (BFF Aggregation)** | Storefront & Analytics composite views (`/graphql`). | Demonstrates schema-driven BFF aggregation (product + live inventory + reviews + merchant metadata in one round-trip) and N+1 DataLoader mitigation. |
| **gRPC + Protocol Buffers** | Internal service-to-service RPC (`Order ↔ Inventory`, `Order ↔ Payment`, `Order ↔ Delivery`, `Lab Nodes`). | Strong binary contracts in `packages/contracts/*.proto`, strict deadlines/timeouts, streaming telemetry, backward-compatible field evolution. |
| **WebSockets** | Live courier GPS tracking, real-time customer support chat, collaborative CRDT warehouse editing. | Bi-directional full-duplex messaging, presence heartbeats, fan-out/fan-in benchmarks. |
| **Server-Sent Events (SSE)** | Real-time order status timeline, low-stock alerts, live observability event stream. | Simpler HTTP-native server push comparison against WebSockets. |
| **HMAC-Signed Webhooks** | Merchant ERP/external local listener notifications (`order.paid`, `shipment.delivered`). | Exponential backoff retries, signature verification (`X-Nexus-Signature`), dead-letter inspection. |

### 1.2 Gateway, Versioning, Idempotency & Rate Limiting

- **API Gateway / BFF (`api-gateway`):** Enforces JWT validation, tenant extraction (`X-Tenant-ID` verified against token claims), distributed token-bucket / sliding-window rate limiting (per IP, per user, per tenant), correlation ID injection (`X-Correlation-ID`), and circuit breaking.
- **Idempotent Checkout (`POST /api/v1/orders`):**
  1. Client sends UUID `Idempotency-Key`.
  2. Server hashes `(tenant_id, user_id, idempotency_key, request_payload_hash)`.
  3. Same key + same payload replays stored response without re-running reservation or payment.
  4. Same key + different payload returns `409 Conflict` / `422`.
- **Versioning & Deprecation:** `/api/v1` and `/api/v2` coexist with `Deprecation` and `Sunset` response headers (RFC 8594) to demonstrate backward-compatible contract evolution.

---

## 2. Event-Driven Architecture

### 2.1 Transport Evolution Across Profiles

| Profile | Event Backbone | Semantics Demonstrated |
|---|---|---|
| **Profile A (Lightweight)** | In-process Typed Event Bus + PostgreSQL Transactional Outbox Poller + optional Redis Streams | Zero extra container RAM; still guarantees outbox durability and idempotent inbox consumption. |
| **Profile B (Full Infra)** | **Redpanda** (Kafka-compatible C++ single binary, far lighter than JVM Kafka + ZooKeeper) + **RabbitMQ** (for work queues & DLQ routing) | Partitioned consumer groups, offset commits, log compaction, DLQ, backpressure, and competing-worker queues. |

### 2.2 Transactional Outbox & Idempotent Inbox Pattern

```mermaid
sequenceDiagram
    participant C as Client
    participant O as Order Service
    participant DB as Postgres (Orders + Outbox)
    participant R as Outbox Relay
    participant B as Redpanda / Broker
    participant I as Inventory / Payment Consumer
    participant IB as Inbox Table (processed_events)

    C->>O: POST /orders (Idempotency-Key)
    O->>DB: BEGIN TX -> INSERT order + INSERT outbox_events -> COMMIT
    O-->>C: 202 Accepted (order_id, PENDING)
    R->>DB: Poll unpublished outbox rows (FOR UPDATE SKIP LOCKED)
    R->>B: Publish OrderCreated (event_id, partition_key=order_id)
    B->>I: Deliver OrderCreated (at-least-once)
    I->>IB: BEGIN TX -> INSERT event_id ON CONFLICT DO NOTHING
    alt New Event
        I->>I: Execute Domain Mutation
        I->>DB: COMMIT
    else Duplicate Delivery
        I-->>B: Ack immediately (No-op)
    end
```

### 2.3 Order Fulfilment Saga (Orchestration + Choreography)

- **Checkout Saga (Orchestrated by `OrderSagaOrchestrator`):**
  1. `OrderCreated` → Reserve stock in `Inventory` (with reservation lease TTL).
  2. `StockReserved` → Authorize & capture in `Payment`.
  3. **Happy Path:** `PaymentCaptured` → Confirm `Inventory` reservation → `OrderConfirmed` → Emit event for `Delivery` & `Notification`.
  4. **Compensation Path (Scenario 3):** If `PaymentCaptured` fails OR `Inventory` confirmation fails post-capture → trigger `RefundPayment` + `ReleaseStock` + transition order to `COMPENSATED_FAILED` with full audit trail.

### 2.4 Core Event Catalog (Versioned Envelope)

Every event follows a canonical envelope:
`{ event_id, event_type, schema_version, aggregate_type, aggregate_id, tenant_id, correlation_id, causation_id, occurred_at, lamport_ts, payload }`.

Primary domain topics:
- `nexus.orders.events` (`OrderCreated.v1`, `OrderConfirmed.v1`, `OrderCancelled.v1`, `OrderFailed.v1`)
- `nexus.inventory.events` (`StockReserved.v1`, `StockReleased.v1`, `StockCommitted.v1`, `StockAdjusted.v1`, `LowStockDetected.v1`)
- `nexus.payments.events` (`PaymentAuthorized.v1`, `PaymentCaptured.v1`, `PaymentFailed.v1`, `RefundIssued.v1`)
- `nexus.delivery.events` (`CourierAssigned.v1`, `CourierLocationUpdated.v1`, `DeliveryCompleted.v1`, `DeliveryFailed.v1`)
- `nexus.cdc.changes` (Normalized change events feeding Analytics & Search indexers)
