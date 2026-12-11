# NEXUS — Performance, Capacity & Storage Report

---

## 1. Empirical Host & Runtime Measurements (Observed)

| Measurement | Observed Value |
|---|---|
| **Reference Workstation Profile** | `8` logical cores, `15–16 GiB` RAM, local NVMe storage |
| **Normal Profile A RSS** | `core-commerce` `~111 MB`, PG worker `~24 MB`, Vite dev `~180 MB` |
| **Project Directory Footprint** | `~187 MB` (source, docs, `node_modules` hard links, `tla2tools.jar`) |
| **NEXUS PostgreSQL Databases** | `~19–20 MB` (`nexus_dev` + `nexus_test`) |
| **Total Attributable Footprint** | **`~206 MB` / `10,240 MB` (`2.0%` of 10 GB hard ceiling)** |

## 2. Capacity Planning Calculations (Back-of-the-Envelope)

- **Baseline Small City Network (100 Merchants, 10,000 DAU):**
  - Avg Read RPS (10:1 R/W ratio): `~50 RPS` sustained, `~250 RPS` peak.
  - Avg Order Write RPS: `~5 RPS` sustained, `~25 RPS` peak.
  - Order record (~1.5 KB including items/payment/audit/outbox): `250k orders/mo ≈ 375 MB/mo` -> `~4.5 GB/yr` raw before compression/archival.
- **Latency Budget (Local Checkout `P95 <= 150 ms`):**
  - NGINX + Gateway Auth/Rate-Limit: `<= 5 ms`
  - Postgres `BEGIN + SET LOCAL + SELECT FOR UPDATE + INSERTs + COMMIT`: `<= 25 ms` (observed `~15–22 ms` in local integration tests)
  - Outbox async relay + Notification/Search projection: decoupled off critical path.
- **Scale Evolution (10x / 100x / 1000x):**
  - **10x:** Read replicas for catalog/analytics, Redis cache-aside (`Singleflight`), connection pooling (`PgBouncer`).
  - **100x:** Partition `orders`/`audit_logs` by `(tenant_id, created_at)`, shard by consistent-hash `tenant_id`, Redpanda multi-partition consumer groups.
  - **1000x:** Multi-region active-active catalog/edge CDN PoPs, strict regional home-sharding for OLTP inventory/ledger, CDC -> columnar OLAP lakehouse.
