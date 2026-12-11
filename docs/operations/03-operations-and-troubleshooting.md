# NEXUS — Operations & Troubleshooting Handbook

---

## 1. Operational Profiles & Lifecycle

| Action | Command | Notes |
|---|---|---|
| Initialize DB & roles | `make db-init && make migrate && make seed` | Uses host PG18 `:5432` with isolated `nexus_dev` / `nexus_test`. |
| Run Lite Stack (Profile A) | `make dev-lite` | Core API `:8101`, Portal `:3100` (~540 MB RAM). |
| Run Full Stack (Profile B) | `docker compose up -d` | Adds NGINX `:8088`, Redpanda `:19092`, Redis `:6380`, Prometheus `:9095`, Toxiproxy `:8474`. |
| Run Optional RabbitMQ Lab | `docker compose --profile lab-rabbitmq up -d rabbitmq-lab` | Optional AMQP lab only. |
| Verify Formal TLA+ Models | `make verify-tla` | Runs TLC on 3 specs via `tools/tla/tla2tools.jar`. |
| Audit Storage (< 10 GB) | `make storage-audit` | Warn 7 GB · Block 8 GB · Hard Fail 10 GB. |
| Measure Host & RSS RAM | `make measure-resources` | Saves timestamped report under `data/generated/resource-reports/`. |
| Backup & Verify Restore | `make db-backup && make db-restore-verify` | Verifies SHA-256 + restores into temp DB + checks ledger sum = 0. |

## 2. Troubleshooting Playbook

- **Error: `query would be affected by row-level security policy` during `pg_dump`:**  
  Expected when dumping as table owner on `FORCE ROW LEVEL SECURITY` tables. Always use `make db-backup` (which runs `pg_dump -U postgres`).
- **Error: `0` rows returned in manual `psql` session:**  
  `nexus_app` enforces RLS; set transaction scope `BEGIN; SELECT set_config('app.current_tenant_id', '<uuid>', true); ... COMMIT;`.
- **Error: `EADDRINUSE` on startup:**  
  Check occupied host ports (`ss -tulnp`). Adjust `.env` (`CORE_COMMERCE_PORT`, `PORTAL_PORT`) — defaults (`8101`, `3100`) avoid `:5432` and `:4000–4001`.
- **Storage Warning (`>= 7 GB`):**  
  Run `make clean-generated` and `docker system prune --filter "label=com.nexus.project=true"`. Never delete `nexus_dev` business tables automatically.
