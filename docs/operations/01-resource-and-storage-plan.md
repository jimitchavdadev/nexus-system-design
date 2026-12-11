# NEXUS — Resource Budget & Storage Governance

> **Reference Profile:** Local Linux Workstation (`8 vCPU`, `16 GiB RAM` class, `10 GB` hard total project ceiling).

---

## 1. RAM Budget & 3-Stage Empirical Measurement Protocol

Docker `mem_limit` caps alone do **not** guarantee a comfortable dev experience because host OS, IDE, browser, test runners, and container page cache compete for the `~8.3 GiB` available RAM.

### Mandatory Measurement Gates (`scripts/measure-resources.sh`)
NEXUS tracks host RSS and container memory across three operational states:
1. **State 1 — Idle Infrastructure:** `free -m`, host RSS, and `docker stats --no-stream` with infrastructure booted and zero traffic.
2. **State 2 — Normal Application Workload:** Storefront + Retailer + Admin UI open, steady simulated browse/checkout traffic (~20 RPS).
3. **State 3 — Peak Workload + Test Runners:** Integration/concurrency/k6 tests actively executing against the stack.

### Profile Envelopes (Revised after Redpanda Consolidation)
- **Profile A (`dev-lite`, Native):** Vite + `core-commerce` + host PostgreSQL (`nexus_dev`). Target total NEXUS RSS: **≤ 700 MB** (`< 10%` of available host RAM).
- **Profile B (`dev-full`, Docker Compose):** NGINX + extracted services + Postgres Primary/Replica + Redis + Redpanda (primary backbone) + MinIO + Toxiproxy + Prometheus/Loki/Jaeger/Grafana. RabbitMQ is **excluded** by default (`--profile lab-rabbitmq` only). Hard container cap sum: **≤ 4.0 GB**; Peak host + runner target headroom: **≥ 2.5 GiB free/available** during normal use.
- **Profile C (`k3d`, Optional):** Strictly mutually exclusive with Profile B (`make dev-full-down` before `make lab-k8s-up`).

---

## 2. Strict 10 GB Storage Constraint — Dual-Footprint Accounting

NEXUS tracks **two distinct measurements** via `scripts/storage-audit.sh`:

1. **Project Directory Footprint:** Exact byte size of `$NEXUS_ROOT` (source, docs, local `data/`, `dist/`, local `node_modules` links, `tools/tla/tla2tools.jar`).
2. **Total Attributable NEXUS Footprint (Hard 10 GB Ceiling):**
   `Total Footprint = Project Dir + NEXUS Docker Images/Volumes/Buildx + NEXUS PG DBs + NEXUS pnpm Store Slice + Local AI Model`
   *(Every NEXUS Docker image, container, and volume carries label `com.nexus.project=true` so attribution is exact and never mixes with unrelated host containers.)*

### Component Storage Allocation Budget (Total Attributable ≤ 10 GB)

| Budget Category | Hard Cap | Target Usage | Enforcement Mechanism |
|---|---:|---:|---|
| Source code, docs, diagrams, TLA+ tools/specs | 500 MB | ~60 MB | Text/Markdown + `tla2tools.jar` (~15 MB) |
| Databases & indexes (PG `nexus_*` + SQLite + LSM lab files) | 1,500 MB | ~300 MB | `pg_database_size` check + auto-vacuum + ping/event retention |
| Logs & observability data (Prometheus/Loki/Jaeger/app) | 1,000 MB | ~200 MB | Docker log rotation (`20m` x 3), Prometheus `512MB` TSDB cap |
| Test, seed, and simulation datasets | 1,000 MB | ~150 MB | Ephemeral `data/generated/` pruned manually/via retention |
| Build artifacts, pnpm store slice, Docker layers/volumes | 2,000 MB | ~1,100 MB | `pnpm` hard-linking, Alpine images, labeled `docker builder prune` |
| Optional Local AI Model (0 MB by default) | 3,000 MB | 0 MB | Deterministic RAG active at 0 MB; opt-in local model capped ≤ 2.5 GB |
| Safety Margin | 1,000 MB | — | Buffer against sudden test dumps |
| **TOTAL ATTRIBUTABLE HARD CEILING** | **10,000 MB (10 GB)** | **~1.81 GB** | **`scripts/storage-audit.sh`** |

### Guard Thresholds & Data Safety
- **7.0 GB (`WARN`):** Prints breakdown of Project vs Docker vs DB vs pnpm store.
- **8.0 GB (`SOFT BLOCK`):** Refuses optional load/dataset generation until pruned.
- **10.0 GB (`HARD FAIL`):** Blocks `make dev-*` and CI until total attributable footprint drops below cap.
- **Non-Destructive Guarantee:** Cleanup scripts (`make clean-logs`, `make clean-generated`) **never** auto-delete persistent business data (`nexus_dev` merchant/order/ledger tables) or primary migration seeds.
