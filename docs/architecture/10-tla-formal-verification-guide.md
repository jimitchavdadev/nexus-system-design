# NEXUS — TLA+ Formal Verification: Bounds, Assumptions & Code Correspondence

> **Tooling:** `tools/tla/tla2tools.jar` (`TLC2 Version 2026.12.11.044615`) on OpenJDK 17 (`make verify-tla`).

---

## 1. Model-by-Model Bounds, Assumptions & Code Mapping

### 1.1 `InventoryReservation.tla`
- **TLC Result:** `1,381` states generated, `152` distinct states, depth `10`, `0` violations.
- **Finite Model Bounds:** `Buyers = {b1, b2, b3}`, `InitialStock = 2`. Small-scope symmetry (`3` buyers racing for `2` units) exhaustively exercises concurrent exhaustion, rejection, release, and commit interleavings.
- **Fault Assumptions Modeled:** `DuplicateMessage` and `DropMessage` over an unordered `msgs` bag simulate at-least-once / lossy network delivery.
- **Simplifying Abstractions vs Code:** Models single-SKU per-buyer unit holds (`heldBy[b] \in {0,1,2}`) rather than multi-SKU cart vector locks; abstracts away PostgreSQL connection pooling and lock-acquisition latency.
- **Invariants & Implementation Correspondence:**
  - `NoOverselling == (reserved + committed) <= InitialStock` & `NonNegative` ↔ `services/core-commerce/migrations/002_catalog_inventory.up.sql` (`CHECK (on_hand >= 0 AND reserved >= 0 AND reserved <= on_hand)`) + `inventory.service.ts` (`reserveStockInTx` sorting `productId ASC` + `SELECT ... FOR UPDATE`).
  - `Conservation == available + reserved + committed = InitialStock` ↔ `commitOrderReservations` & `releaseOrderReservations` in `inventory.repo.ts`.

### 1.2 `PaymentProcessing.tla`
- **TLC Result:** `2,242` states generated, `452` distinct states, depth `15`, `0` violations.
- **Finite Model Bounds:** `Orders = {o1, o2}`, `retries < 4`. Bounded retries ensure finite state space while testing retry storms across two concurrent orders.
- **Fault Assumptions Modeled:** Multiple queued `CHARGE` messages (`netQueue`) delivered across arbitrary interleavings (`StartProcessing`) even after an intent already transitioned to `PROCESSING` or `SUCCEEDED`.
- **Simplifying Abstractions vs Code:** Abstracts ledger row pairs (`CUSTOMER_CLEARING`, `MERCHANT_SETTLEMENT`) into `captureCount[o]` counter; models `TerminalStutter` explicitly once terminal/exhausted states are reached.
- **Invariants & Implementation Correspondence:**
  - `AtMostOneCapture == \A o \in Orders: captureCount[o] <= 1` ↔ `payment_intents` partial unique index `uq_order_succeeded_payment` (`003_cart_orders_payments_notifications.up.sql`) + `UNIQUE (tenant_id, idempotency_key)` + `findPaymentByIdempotency(..., FOR UPDATE)` in `payment.repo.ts`.
  - `ValidStates` ↔ `canTransitionPayment` in `packages/shared-types/src/states.ts` (`CREATED → PROCESSING → SUCCEEDED | FAILED → REFUND_PENDING → REFUNDED`).

### 1.3 `OrderLifecycle.tla`
- **TLC Result:** `45` states generated, `21` distinct states, depth `6`, `0` violations.
- **Finite Model Bounds:** Single order state machine with `retryMsg < 2` duplicate confirmation retries.
- **Fault Assumptions Modeled:** `DownstreamFailCompensate` models Scenario 3 (payment succeeded, downstream fulfilment failed → refund + stock release); `DuplicateConfirmRetry` models redundant retry delivery.
- **Invariants & Implementation Correspondence:**
  - `ConfirmedRequiresPaymentAndStock` ↔ `placeOrder` in `services/core-commerce/src/modules/order/services/order.service.ts` (transitions to `CONFIRMED` only when `charge.succeeded` and `commitStockInTx` succeed).
  - `FailedOrCancelledReleasesStock` ↔ `placeOrder` compensation block + `cancelOrder` in `order-lifecycle.service.ts` (`releaseStockInTx` + `refundOrderPaymentInTx`).
