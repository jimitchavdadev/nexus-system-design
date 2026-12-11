# NEXUS — Database & Storage Engine Selection Report

> **Target Envelope:** Designed for a local Linux workstation (`<= 16 GiB RAM`, `<= 10 GB` hard total disk ceiling).

---

## 1. Selection Criteria

1. **Strict ACID & Concurrency Semantics** for orders, inventory reservations, and double-entry financial ledgers.
2. **Low Memory & Disk Overhead** so multiple local datastores coexist within `<= 1.5 GB` disk and `<= 2.5 GB` RAM.
3. **Workload Fit Without Bloat:** Cover relational OLTP, key-value caching, embedded multi-region replication, BM25/vector search, WAL/LSM storage internals, and CAS blob storage without running unnecessary multi-gigabyte JVM clusters.

---

## 2. Primary Local Data Stores (Implemented & Runtime-Backed)

| Store | Role in NEXUS | Why Chosen | Alternatives Considered | Disk / RAM Budget |
|---|---|---|---|---|
| **PostgreSQL 18** | System of Record: Identity, Tenants, Catalog, Orders, Inventory, Ledger, Delivery, Outbox/Inbox. | Already installed natively (`18.7`) and lightweight in Docker (`postgres:17-alpine`); supports MVCC, `SERIALIZABLE`/SSI, `SELECT FOR UPDATE`, `SKIP LOCKED`, JSONB (document model), GIN full-text, logical replication / CDC, and partitioning. | MySQL (weaker DDL/CTE/SSI ergonomics), CockroachDB (too heavy for laptop RAM). | ≤ 600 MB disk / ~150–300 MB RAM |
| **Redis (7-alpine)** | Caching (cache-aside, read/write-through), distributed token-bucket rate limiter, session store, geo index, Redis Streams, Pub/Sub presence. | Sub-ms in-memory speed; demonstrates TTL, LRU/LFU eviction, Lua atomic rate limits, Redlock/fencing experiments, Streams consumer groups. | Memcached (lacks Streams, Lua, sorted sets, geo). | ≤ 100 MB disk / ~64–128 MB RAM |
| **SQLite (3.54)** | Embedded regional edge replicas, local lab state, lightweight analytics/queue demos, and comparison baseline vs client-server DBs. | Installed natively (`3.54.1`), zero daemon RAM, WAL mode, FTS5, ideal for multi-region localhost simulations and offline/edge replicas. | DuckDB (great for OLAP analytics — optional Python/Node binding in Phase 7). | ≤ 150 MB disk / < 30 MB RAM |
| **Embedded WAL / LSM-Tree Engine (`laboratories/storage-engines/`)** | Storage Internals & Recovery: Append-only WAL, MemTable + SSTable LSM-tree, Bloom filters, Merkle anti-entropy, XOR erasure coding. | Zero external runtime dependency; implements compaction, write/read/space amplification telemetry, and crash recovery directly. | Reading theory alone without working implementation. | ≤ 100 MB disk / < 50 MB RAM |
| **Search & Vector Engine (`services/search/`)** | Product search, autocomplete, faceted filtering, local RAG vector retrieval. | Built-in TypeScript BM25 inverted index + vector store runs in < 100 MB RAM without JVM startup overhead. | Always-on Elasticsearch/OpenSearch JVM (~2 GB RAM). | ≤ 150 MB disk / ~80 MB RAM |
| **Local Object Storage (`services/storage/` + optional MinIO)** | Product images, PDF invoices, Proof of Delivery photos, chunked/resumable uploads, SHA-256 deduplication. | Content-addressable local FS adapter runs with zero daemon RAM in Lightweight mode; MinIO container provides S3-compatible API in Full profile. | Cloud S3/GCS (strictly forbidden). | ≤ 300 MB disk / 0–150 MB RAM |

---

## 2. Database Ownership & Isolation Rules

- **Schema-per-Context / No Cross-Context Joins:** No cross-domain SQL `JOIN`s across bounded contexts. `Order` stores snapshots of SKU price/title and interacts with `Inventory` / `Payment` strictly via module facades (`core-commerce`) or HTTP/gRPC/events (`services/*`).
- **Max Growth Guards:** PostgreSQL tables for logs/events/pings include retention controls (`scripts/cleanup`) and storage auditing (`scripts/storage-audit.sh`) so datasets stay well inside the 1.5 GB database cap.
