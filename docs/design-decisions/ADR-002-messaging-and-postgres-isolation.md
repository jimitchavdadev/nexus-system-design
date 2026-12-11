# ADR-002: Messaging Consolidation (Redpanda Primary) & PostgreSQL 18 Hardening

> **Status:** Accepted

---

## 1. Messaging Infrastructure Decision (2B)

- **Primary Event Backbone (Profile B):** **Redpanda** (single binary, Kafka-protocol compatible, `--memory=512M --smp=1`) handles all core domain event streaming, transactional outbox publishing, partitioned consumer groups, ordering, replay, and CDC streams.
- **RabbitMQ Reclassification:** RabbitMQ is **NOT** a mandatory runtime dependency for ordinary commerce workflows. It is strictly scoped to an optional Docker Compose profile (`--profile lab-rabbitmq`) for optional AMQP work-queue comparison.
- **Rationale:** Eliminates ~384 MB idle RAM overhead and dual-broker operational ambiguity.

---

## 2. PostgreSQL 18 Core Database Engineering Standards (2F)

Verified host runtime: **PostgreSQL 18.7** active on `127.0.0.1:5432` (with isolated databases `nexus_dev`, `nexus_test` in Profile A; `postgres:17-alpine` / `postgres:18-alpine` verified in Profile B on `:55432`).

### Mandatory Database Controls
1. **Database-Enforced Multi-Tenancy (RLS + Composite Keys):**
   - Runtime queries execute under a dedicated **non-superuser** role `nexus_app` (`NOSUPERUSER NOBYPASSRLS`).
   - All tenant-scoped tables enable `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` with policy `tenant_id = current_setting('app.current_tenant_id', true)::uuid`.
   - Every repository transaction sets `SELECT set_config('app.current_tenant_id', $1, true)` (`is_local = true`, scoped strictly to that transaction so pooled connections never leak tenant state).
   - Composite foreign keys `FOREIGN KEY (tenant_id, product_id)` prevent cross-tenant linking even if RLS were misconfigured.
2. **Transaction Boundaries & Isolation Levels:**
   - Standard catalog/order reads: `READ COMMITTED`.
   - Inventory reservation & double-entry ledger balance checks: explicit `BEGIN` transaction with `SELECT ... FOR UPDATE` in deterministic `(tenant_id, sku_id)` lock order **or** `SERIALIZABLE` with bounded retry (`3x` with jitter) on SQLSTATE `40001` (`serialization_failure`) / `40P01` (`deadlock_detected`).
   - Optimistic concurrency (`version INTEGER NOT NULL DEFAULT 1` checked in `WHERE version = $expected`) for catalog/merchant/cart updates.
3. **Constraints & Partial Indexes:**
   - Unique idempotency constraint: `UNIQUE (tenant_id, idempotency_key)` on `orders` and `payment_intents`.
   - Non-negative stock invariant: `CHECK (on_hand >= 0 AND reserved >= 0 AND reserved <= on_hand)`.
   - Partial indexes: `CREATE INDEX idx_outbox_pending ON outbox_events (created_at) WHERE published_at IS NULL;` and `CREATE UNIQUE INDEX uq_active_sku ON skus (tenant_id, sku_code) WHERE deleted_at IS NULL;`.
4. **Connection Pooling:**
   - Bounded `pg.Pool` per process (`max: 15`, `idleTimeoutMillis: 10000`, `connectionTimeoutMillis: 3000`, `statement_timeout = 5000ms`) so local Postgres max_connections is never exhausted during concurrency tests.
5. **Migration Rollback & Schema Evolution:**
   - Paired versioned SQL migrations (`NNN_name.up.sql` / `NNN_name.down.sql`) using **Expand-and-Contract** for backward-compatible zero-downtime transitions.
   - CI migration test verifies `up → seed → down → up` cleanly on a fresh database.
6. **Backup, Restore & Recovery Testing:**
   - Automated `scripts/db-backup.sh` (`pg_dump -Fc` with SHA-256 manifest) and `scripts/db-restore-verify.sh` that restores into a temporary `nexus_restore_verify` database and asserts row counts + ledger zero-sum invariants.
