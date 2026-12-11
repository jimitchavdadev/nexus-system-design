# ADR-000: Technology Selection & Alternatives Analysis

> **Status:** Accepted  
> **Context:** Local-only platform tuned for a constrained Linux workstation (`<= 16 GiB RAM`, `<= 10 GB total disk cap`). Needs production-authentic backend, frontend, polyglot RPC, streaming, observability, storage internals, and formal verification without exhausting RAM or disk.

---

## Decision Summary

| Layer | Chosen Technology | Key Alternatives Evaluated | Why Chosen & Trade-Offs |
|---|---|---|---|
| **Frontend** | React 19 + TypeScript + Vite + Tailwind CSS | Next.js (SSR), Vue, SvelteKit | Pure SPA via Vite avoids SSR Node server overhead, keeps builds fast and compact, gives crisp component reuse across all 12 NEXUS modules. |
| **Primary Backend** | Node.js 26 + TypeScript + Fastify | Express, NestJS, Go-only, Python-only | Fastify has ~2–3x lower overhead than Express, built-in JSON schema validation/OpenAPI ergonomics, native TS ecosystem with Vitest/Playwright. |
| **Systems / Infra Services** | Go (`1.27`) for Delivery & Concurrency Nodes | Rust, C++, Node-only | Tiny ~15–25 MB binary RAM footprint, goroutines/channels ideal for geospatial matching, lock-free atomics, and low-latency RPC workers. |
| **Analytics & Local AI** | Deterministic TypeScript/Python engine + optional `llama.cpp`/Ollama | Hosted OpenAI/Anthropic (forbidden), PyTorch full stack (too heavy) | Deterministic statistical forecasting + TF-IDF/vector RAG works offline in <100 MB; optional local GGUF model (≤ 2.5 GB) if explicitly enabled. |
| **Primary OLTP DB** | PostgreSQL (`18.x` host / `17-alpine` Docker) | MySQL, CockroachDB | Rich concurrency primitives (`SKIP LOCKED`, advisory locks, `SERIALIZABLE` SSI), JSONB, logical replication, partitions. |
| **Cache & Coordination** | Redis (`7-alpine`) + custom in-memory LRU | Memcached, KeyDB | Supports TTL, LRU/LFU, Lua atomic scripts, Streams, Pub/Sub, Geo sets in ~64 MB RAM. |
| **Event Streaming & Queue** | Redpanda (`v24+` single binary) + optional RabbitMQ profile | Apache Kafka + ZooKeeper, NATS | Redpanda speaks the exact Kafka wire protocol without JVM/ZooKeeper (~400 MB vs ~2 GB RAM); RabbitMQ optional profile supports AMQP work-queue/DLQ semantics. |
| **Search & Vector** | Custom BM25 + Cosine engine (TS) | Always-on Elasticsearch cluster | Elasticsearch JVM takes ~2 GB RAM; custom inverted index + BM25 + Trie + vector search fits in <80 MB RAM with zero JVM overhead. |
| **Reverse Proxy & Chaos** | NGINX (`alpine`) + Toxiproxy (`shopify/toxiproxy`) | Envoy-only, HAProxy | NGINX is lightweight (~15 MB RAM) for L7 load balancing, TLS termination, and CDN edge caching simulation; Toxiproxy gives programmatic TCP fault injection. |
| **Observability** | OpenTelemetry + Prometheus + Loki + Jaeger (all-in-one) + Grafana | ELK Stack, Datadog (forbidden) | Loki + Prometheus + Jaeger consumes ~450 MB RAM vs ~3+ GB for ELK; OTel gives vendor-neutral instrumentation. |
| **Testing & Formal** | Vitest, Playwright, k6, fast-check (PBT), TLA+ (`tla2tools.jar` on Java 17) | Jest only, Locust | `fast-check` enables property-based concurrency/CRDT tests; Java 17 runs TLA+ TLC model checker natively via a ~15 MB JAR. |
| **Package Manager** | `pnpm` workspace monorepo | `npm` workspaces, `yarn`, Turborepo | `pnpm` hard-links packages in a content-addressable store, slashing `node_modules` disk usage by 50–70% — critical for the 10 GB cap. |

---

## Key Architectural Trade-Offs Accepted
1. **Modular Monolith -> Selective Extraction:** Avoids premature distributed operational overhead while enforcing hard module boundaries so domain extraction remains incremental.
2. **Redpanda over JVM Kafka & Custom BM25 over JVM Elasticsearch:** Trades JVM-specific cluster admin daemons for fast local startup and low memory footprint while preserving Kafka wire compatibility and search relevance quality.
3. **Deterministic AI Fallback Default:** Ensures zero multi-GB model downloads block startup or breach the 10 GB budget, while keeping an explicit local adapter for optional local LLMs.
