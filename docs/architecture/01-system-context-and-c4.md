# NEXUS — System Context & C4 Architecture

> **Scope:** System Context Diagram + C4 Container & Component Architecture.

---

## 1. C4 Level 1 — System Context Diagram

All participants, simulated external systems, and the unified NEXUS boundary run entirely on localhost (`127.0.0.1` / local Docker bridge networks) with zero external internet runtime calls.

```mermaid
flowchart TB
    subgraph Users["Local Participant Personas (Browser / API Clients)"]
        CUST["Customer"]
        RET["Retailer & Supplier"]
        WH["Warehouse Operator"]
        DEL["Delivery Partner"]
        OPS["Ops Manager & Admin & Finance"]
        ENG["Platform Operator / SRE"]
    end

    NEXUS["NEXUS Platform\n(Local Commerce, Logistics,\nObservability & Distributed Systems Engine)"]

    subgraph LocalSim["Local-Only Simulated External Systems"]
        PAYSIM["Local Payment Gateway Simulator\n(Auth/Capture/Refund/Faults)"]
        MAPSIM["Local Geospatial & Route Simulator\n(Synthetic Grid / GPS Stream)"]
        NOTIFSIM["Local Notification Sink\n(In-App WS/SSE + Local SMTP/Webhook Trap)"]
        LLMSIM["Optional Local AI Model Server\n(Ollama/llama.cpp OR Deterministic Engine)"]
    end

    CUST -->|"Browse, Cart, Order, Track (HTTPS/WS)"| NEXUS
    RET -->|"Catalog, Pricing, Fulfilment, Forecasts"| NEXUS
    WH -->|"Stock, Batches, Transfers, Pick/Pack"| NEXUS
    DEL -->|"Availability, GPS, Route, PoD"| NEXUS
    OPS -->|"Tenants, Ledger, Incidents, BI, AI Queries"| NEXUS
    ENG -->|"Chaos, Fault Injection, DS Lab, Architecture Explorer"| NEXUS

    NEXUS <-->|"gRPC / HTTP + Idempotency"| PAYSIM
    NEXUS <-->|"Route & ETA Queries"| MAPSIM
    NEXUS -->|"Async Event Delivery"| NOTIFSIM
    NEXUS <-->|"RAG Context & Inference (Optional)"| LLMSIM
```

---

## 2. C4 Level 2 — Container Architecture

To honor **Development Philosophy (§5: modularity over unnecessary microservices)** and **Hardware-Aware Limits (15 GiB RAM host)**, NEXUS uses an **Evolvable Modular Monolith + Targeted Extraction** container architecture:

- **Core Commerce Platform (`nexus-core`):** Modular monolith in Phase 1–2 hosting bounded-context modules behind explicit ports/interfaces; extracts `payment`, `inventory`, `delivery`, `search`, and `intelligence` into independent processes in Phase 3+ to demonstrate real distributed-systems mechanics (network failures, sagas, circuit breakers, gRPC, replication).
- **Distributed Systems Lab Engine (`nexus-lab`):** Dedicated Go/Node runner executing consensus clusters (Raft), storage engine internals (LSM/WAL), CRDT workspaces, consistency/quorum labs, and fault/region simulations.

```mermaid
flowchart LR
    subgraph ClientTier["Web Applications (React + TypeScript + Vite + Tailwind)"]
        WEB["NEXUS Unified Portal\n(12 Role & Engineering Modules)"]
    end

    subgraph EdgeTier["Edge & Gateway"]
        NGINX["NGINX / Envoy Reverse Proxy\n(TLS, L7 Load Balancing, Static CDN Sim)"]
        GW["API Gateway / BFF\n(REST v1/v2, GraphQL, WS/SSE, Rate Limit, Auth)"]
    end

    subgraph ServiceTier["Application & Domain Services (Modular -> Extracted)"]
        CORE["Core Commerce Service\n(Identity, Tenant, Merchant, Catalog, Cart, Order)"]
        INV["Inventory & Warehouse Service\n(Reservations, Transfers, Batches, CRDT Ops)"]
        PAY["Payment & Ledger Simulator\n(gRPC/HTTP, Double-Entry Ledger, Refunds)"]
        DELSVC["Delivery & Dispatch Service\n(Geo-Matching, Route Sim, PoD)"]
        SEARCH["Search & Vector Service\n(Inverted Index, BM25, Hybrid Vector)"]
        NOTIF["Notification & Chat Service\n(WS/SSE Fan-out, Inbox/Outbox)"]
        INTEL["Analytics & Intelligence Service\n(Stream Aggs, Forecasts, Local RAG)"]
        LABSVC["DS Lab & Chaos Controller\n(Raft, Consistency, Storage, Toxiproxy Control)"]
    end

    subgraph DataTier["Local Data & Messaging Infrastructure"]
        PG["PostgreSQL 18\n(Isolated DB/Schemas per Bounded Context)"]
        REDIS["Redis\n(Cache, Token Bucket, Streams, Presence)"]
        BROKER["Redpanda / Kafka + RabbitMQ\n(Event Log + Work/DLQ Queues)"]
        OBJ["Local Object Store\n(MinIO or Content-Addressable FS)"]
        SQLITE["SQLite / Embedded Storage\n(Edge Region Replicas & Educational LSM/WAL)"]
    end

    subgraph ObsTier["Local Observability"]
        OTEL["OTel Collector -> Prometheus, Loki, Jaeger, Grafana"]
    end

    WEB --> NGINX --> GW
    GW --> CORE & INV & PAY & DELSVC & SEARCH & NOTIF & INTEL & LABSVC
    CORE & INV & PAY & DELSVC --> PG & REDIS & BROKER
    INV & DELSVC & CORE --> OBJ
    SEARCH --> PG & SQLITE
    INTEL --> BROKER & PG & SQLITE
    LABSVC --> SQLITE & REDIS
    ServiceTier -.->|"Metrics / Logs / Traces"| OTEL
```

---

## 3. C4 Level 3 — Component View (Checkout & Order Saga Example)

Inside the Order & Inventory checkout path, every cross-domain boundary enforces strict invariants:

```mermaid
flowchart TB
    API["Order Controller\n(Idempotency Middleware + RBAC)"]
    APP["PlaceOrder UseCase\n(Unit of Work)"]
    ORepo["Order Repository\n(PostgreSQL)"]
    Outbox["Transactional Outbox Writer\n(Same DB Tx as Order)"]
    Saga["Order Saga Orchestrator\n(State Machine)"]
    InvClient["Inventory Adapter\n(Local Module -> gRPC/HTTP + Circuit Breaker)"]
    PayClient["Payment Adapter\n(gRPC/HTTP + Retry + Idempotency Key)"]
    Relay["Outbox Relay Worker\n(Polls/CDC -> Kafka/Redpanda)"]

    API --> APP
    APP --> ORepo
    APP --> Outbox
    Relay -->|"Reads Unsent Events"| Outbox
    Relay -->|"Publishes OrderCreated"| Saga
    Saga -->|"1. ReserveStock (Fenced/Tx)"| InvClient
    Saga -->|"2. AuthorizeCapture"| PayClient
    Saga -->|"3. On Failure: Compensate"| PayClient & InvClient
```

---

## 4. C4 Level 4 — Local Deployment Topology (3 Execution Profiles)

| Profile | Processes & Containers | Purpose |
|---|---|---|
| **Profile A: Lightweight Native** | Vite dev server + `nexus-core` Node/TS process + host PostgreSQL (`5432` isolated DB `nexus_dev`) + in-process event bus / SQLite + optional single Redis container | Daily feature development, fast Vitest/Playwright feedback, minimal RAM (< 1.5 GB extra). |
| **Profile B: Full Local Infrastructure** | Docker Compose stack: NGINX + Gateway + extracted services (Node/TS + Go) + containerized Postgres (`55432` primary + `55433` replica) + Redis + Redpanda + RabbitMQ + MinIO + Prometheus/Loki/Jaeger/Grafana + Toxiproxy | End-to-end distributed workflows, chaos testing, load testing, full observability. |
| **Profile C: Educational Lab & Multi-Region** | Targeted lab runner (`nexus-lab` in Go/TS) spinning lightweight local Raft/CRDT/LSM/3-region simulated nodes on localhost ports (`18000–18999`) | Consensus, CAP/quorum, network partitions, Jepsen-style checks, TLA+ model checking without needing heavy K8s clusters. |
