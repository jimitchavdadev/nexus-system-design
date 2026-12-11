# NEXUS — Security Architecture & Threat Model

> **Scope:** OWASP Top 10, Multi-Tenant Isolation, Authentication/Session Lifecycle, Privacy Engineering, and Network Security.

---

## 1. Threat Model (STRIDE Matrix)

| Threat | Attack Vector in NEXUS | Mitigation Implemented & Tested |
|---|---|---|
| **Spoofing (AuthN)** | Stolen refresh token, `alg=none` JWT forgery, weak password hashes. | Argon2id (`crypto.argon2Sync`), HS256 strict header check + `timingSafeEqual`, DB-backed refresh token rotation with **session-family revocation on reuse** (`tests/integration/commerce-lifecycle.test.ts`). |
| **Tampering (Price / State)** | Client alters cart price or forces invalid order/payment state jump. | Authoritative server-side price lookup from `products`, explicit FSM transition tables (`canTransitionOrder`, `canTransitionPayment`), DB `CHECK` constraints, `Idempotency-Key` SHA-256 payload-hash check. |
| **Repudiation** | Disputed order cancellation, stock edit, or admin change. | Append-only `audit_logs` table with `actor_id`, `tenant_id`, `correlation_id`, resource ID, and JSON metadata inside the mutation transaction. |
| **Information Disclosure (Cross-Tenant / IDOR)** | Tenant B reads Tenant A products/orders or exploits connection-pool state leak. | Dedicated `nexus_app` (`NOSUPERUSER NOBYPASSRLS`), `FORCE ROW LEVEL SECURITY` on all tenant tables, transaction-local `set_config('app.current_tenant_id', ..., true)`, composite `(tenant_id, id)` FKs (`tests/security/tenant-rbac-isolation.test.ts`). |
| **Denial of Service** | Traffic spikes, cache stampedes, slow-query exhaustion. | Token-bucket & sliding-window rate limiters, singleflight cache coalescing, bounded `pg.Pool` (`max: 15`, `statement_timeout: 5000ms`), Bulkhead concurrency cap, Circuit Breaker. |
| **Elevation of Privilege** | `CUSTOMER` invokes `RETAILER` or `ADMIN` endpoints. | Server-side RBAC middleware (`createAuthGuard(secret, ['ADMIN'])`) verified against signed JWT claims (`403 FORBIDDEN`). |

## 2. Privacy & Supply-Chain Controls
- **PII Tokenization:** `laboratories/security/privacy-security.ts` (`PiiTokenVault` using AES-256-GCM authenticated encryption).
- **Differential Privacy:** Laplace noise mechanism (`privateCount`) for privacy-preserving aggregate analytics.
- **Secret Rotation & SBOM:** `SecretRotationManager` (dual-key grace overlap) and CycloneDX 1.5 SBOM generator (`generateLocalSbom()`).
- **Network Isolation:** Profile B Compose separates `nexus_edge` from `nexus_internal` (`internal: true`), preventing outbound internet egress from data containers.
