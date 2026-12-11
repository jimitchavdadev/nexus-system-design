# NEXUS — Risk Register & Architectural Trade-Offs

---

## 1. Project & Technical Risk Register

| ID | Risk | Likelihood | Impact | Mitigation Strategy |
|---|---|---|---|---|
| **R-01** | **RAM Exhaustion / Swap Thrashing on Local Workstation** (running Kafka+ES+K8s+IDE+Browser concurrently will OOM). | High | High | Use lightweight Redpanda instead of JVM Kafka, custom BM25+Vector instead of JVM Elasticsearch, enforce `mem_limit` in Docker Compose, separate Profile A (lite), Profile B (full), and Profile C (`k3d` mutually exclusive with Profile B). |
| **R-02** | **10 GB Storage Limit Breach** via `node_modules`, Docker build cache, logs, or load-test dumps. | High | High | Use `pnpm` content-addressable store, Alpine images, log rotation, Prometheus size caps, ephemeral `data/generated/` pruning, and automated `scripts/storage-audit.sh` warnings at 7 GB / blocks at 8 GB. |
| **R-03** | **Local Port Collisions** (common default ports `:5432`, `:6379`, `:3000`). | High | Medium | Dedicated non-conflicting port ranges (`3100+`, `8100+`, `9100+`, `55432+`, `6380`, `18000+`) configured via `.env`. |
| **R-04** | **Scope Explosion / Unverified Claims** across distributed subsystems. | High | High | Enforce honest verification status tagging (`Operational & Tested`, `Tested (Sim/Engine)`, `Formally Verified (Bounded)`, `Configured (Unverified Live)`) and zero placeholder UI controls. |
| **R-05** | **200-Line File Cap Friction** leading to cyclic imports or fragmented readability. | Medium | Medium | Strict layered module boundaries (`routes → services → repositories`), shared `packages/*` utilities, and automated `scripts/check-line-limits.mjs` + `scripts/check-arch-fitness.mjs` gates. |
| **R-06** | **Concurrent Overselling / Split-Brain Bugs** during Saga or service crashes. | Medium | Critical | Enforce DB `CHECK (reserved + committed <= on_hand)`, `SELECT FOR UPDATE` / fencing tokens, mandatory `Idempotency-Key`, Transactional Outbox + Inbox, verified by TLA+ & concurrency tests. |
| **R-07** | **Local AI Feature Unavailable Without GPU/Model.** | Medium | Medium | Deterministic TF-IDF/BM25 + SQL-backed RAG & rule-based forecasting is the default primary path; local GGUF/Ollama adapter is strictly optional. |

---

## 2. Core Architectural Trade-Off Summary

1. **Modular Monolith First → Selective Service Extraction** vs. **Day-1 Microservices:**  
   Avoids premature cross-service boilerplate on core OLTP domain workflows while isolating clean boundaries (`api-gateway`, `delivery-go`, `search`, `storage`, `notification-ws`, `analytics`, `intelligence`) over HTTP/gRPC/events.
2. **PostgreSQL Schemas + Purpose-Built Engines** vs. **Running 8 Production DB Clusters:**  
   Keeps local RAM under control while still providing faithful WAL/LSM storage, Merkle repair, quorum KV, and BM25/vector search implementations.
3. **Deterministic Local AI Fallback + Optional Local Model** vs. **Mandatory Multi-GB LLM:**  
   Guarantees 100% offline deterministic testability and keeps ~3 GB of storage budget unconsumed unless a local model is explicitly mounted.
4. **Cohesive ≤ 200 LOC File Cap:**  
   Prevents monolithic god-files and enforces single-responsibility layering across routes, services, and SQL adapters.
