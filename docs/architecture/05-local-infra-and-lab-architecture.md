# NEXUS — Local Infrastructure & Simulation Architecture

> **Design Target:** Multi-profile local execution (`Profile A` native lite, `Profile B` isolated Docker Compose, `Profile C` optional `k3d`) engineered for zero port collisions (`3100+`, `8100+`, `55432`, `6380`).

---

## 1. Local Infrastructure Architecture

### 1.1 Port Registry (Zero Host Collisions)

Because host PostgreSQL occupies `5432` and existing node processes occupy `4000–4001`, NEXUS standardizes dedicated non-conflicting port ranges configurable via `.env`:

| Port Range | Assignment |
|---|---|
| `3100–3119` | Frontend apps (`3100` unified Vite portal, `3101` docs/storybook if any) |
| `8100–8129` | Backend services (`8100` API Gateway, `8101` Core Commerce, `8102` Inventory, `8103` Payment, `8104` Delivery, `8105` Search, `8106` Notification, `8107` Analytics/Intel, `8108` DS Lab Controller) |
| `9100–9119` | gRPC internal ports (`9102` Inventory gRPC, `9103` Payment gRPC, `9104` Delivery gRPC) |
| `55432–55433` | Containerized PostgreSQL Primary (`55432`) & Read Replica (`55433`); Profile A uses host `:5432` with isolated DB `nexus_dev` |
| `6380` | Containerized Redis (avoids default `6379` collision) |
| `9092 / 19092` | Redpanda Kafka API (`19092` external) & Admin (`19644`) |
| `5673 / 15673` | RabbitMQ AMQP (`5673`) & Management UI (`15673`) |
| `9200–9201` | Local Object Storage (MinIO API `9200`, Console `9201`) |
| `8474 / 18474` | Toxiproxy control & proxied fault ports |
| `9090, 3100->3000, 16686, 3101` | Observability: Prometheus (`9095`), Grafana (`3200`), Jaeger (`16686`), Loki (`3110`) |
| `18000–18999` | Distributed Systems Lab ephemeral nodes (Raft, 3-Region simulator, multi-node KV) |

### 1.2 Three Execution Profiles

1. **Profile A — Lightweight Native (`make dev-lite`):**
   - Runs Frontend (`3100`), `core-commerce` (`8101`), and `ds-lab` (`8108`) natively via Node/TS + Go, backed by host PostgreSQL (`nexus_dev`) + SQLite/in-memory cache & bus.
   - **RAM Overhead:** ~500–900 MB. Ideal for coding Phases 1–2 and rapid test loops.
2. **Profile B — Full Local Stack (`make dev-full`):**
   - Docker Compose with NGINX L7 proxy, extracted services, Postgres Primary+Replica, Redis, Redpanda, RabbitMQ, MinIO, Toxiproxy, Prometheus, Grafana, Loki, Jaeger.
   - **RAM Overhead:** ~3.5–4.8 GB (explicit container `mem_limit` caps enforced in `docker-compose.yml` so the 15 GiB host never swaps heavily).
3. **Profile C — Kubernetes / IaC Verification (`make lab-k8s` — Optional):**
   - Because `kind`/`k3d` are not pre-installed and K8s control plane adds ~1.5–2 GB RAM, Kubernetes manifests + Helm/Terraform local-provider configs are validated and run on-demand with a lightweight single-node `k3d` cluster only after stopping Profile B containers, preserving RAM headroom.

### 1.3 Local Infrastructure Automation & CI
- **Terraform (Local Provider + Docker Provider):** Declaratively provisions local networks, volumes, Postgres schemas, and generated TLS certificates.
- **Local CI (`scripts/ci.sh` + `.github/workflows/ci.yml`):** Lint, typecheck, unit, integration, contract, concurrency, security, and storage-audit gates runnable identically via a single local command (`make test-all`).

---

## 2. Distributed Systems Laboratory Architecture

The Distributed Systems Lab (`services/ds-lab` + `laboratories/*`) is **not** static mock animations—it executes real multi-process/multi-actor local clusters over real localhost TCP/HTTP/gRPC sockets or deterministic simulation engines so every experiment is reproducible and observable.

```mermaid
flowchart TB
    UI["NEXUS DS Lab & Fault Console UI\n(React + Live Topology Graph)"]
    CTRL["Lab Controller API (Port 8108)\nExperiment Runner + Seeded Deterministic PRNG"]

    subgraph Engines["Executable Lab Engines"]
        RAFT["Raft Consensus Cluster\n(3-5 Nodes, Ports 18001-18005)"]
        QUORUM["CAP / Quorum KV Lab\n(N/R/W, Read Repair, Hinted Handoff, Merkle)"]
        CRDT["CRDT Collaborative Engine\n(G/PN-Counter, OR-Set, LWW, Ops Sync)"]
        STORE["Storage Engine Lab\n(WAL, MemTable, SSTable, Bloom, Compaction)"]
        REGION["3-Region Simulator\n(us-east, eu-west, ap-south on localhost)"]
        TOXIC["Fault & Network Proxy (Toxiproxy / TC Sim)\n(Latency, Jitter, Packet Loss, Partitions)"]
        JEPSEN["Consistency & Property Checker\n(Linearizability History + TLA+ Runner)"]
    end

    UI <-->|"REST + WebSocket Telemetry"| CTRL
    CTRL --> RAFT & QUORUM & CRDT & STORE & REGION & TOXIC & JEPSEN
```

### Key Lab Capabilities (Directly Mapping to Part H §10)
1. **Cluster Lifecycle:** Start/stop/kill/restart individual Raft, KV, or NEXUS microservice nodes.
2. **Network Faults:** Inject per-link latency (ms), jitter, packet drop %, bandwidth throttling, and asymmetric network partitions (`A | B,C`).
3. **Message Faults:** Duplicate delivery, delayed out-of-order delivery, dropped acks, and clock skew injection (`±Δt`).
4. **Concurrency & Consistency:** Trigger parallel checkout/inventory write storms under `READ COMMITTED`, `REPEATABLE READ`, `SERIALIZABLE`, Optimistic Locking, Pessimistic Locking, and Quorum `(R+W > N vs R+W <= N)` and verify invariants automatically.
5. **Reproducibility:** Every experiment outputs a deterministic JSON artifact (`seed`, `timeline`, `invariant_checks`, `metrics`, `postmortem_summary`) saved under `data/generated/lab-runs/` (auto-pruned by retention policy).
