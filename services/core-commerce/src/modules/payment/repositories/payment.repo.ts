import type { PaymentStatus } from '@nexus/shared-types';
import type { PoolClient } from 'pg';

export interface PaymentIntentRow {
  id: string;
  tenant_id: string;
  order_id: string;
  idempotency_key: string;
  tx_ref: string;
  status: PaymentStatus;
  amount_cents: number;
  currency: string;
  failure_reason: string | null;
  version: number;
}

export async function findPaymentByIdempotency(
  client: PoolClient,
  idempotencyKey: string
): Promise<PaymentIntentRow | null> {
  const res = await client.query<PaymentIntentRow>(
    'SELECT * FROM payment_intents WHERE idempotency_key = $1 FOR UPDATE',
    [idempotencyKey]
  );
  return res.rows[0] ?? null;
}

export async function findPaymentByOrderId(
  client: PoolClient,
  orderId: string
): Promise<PaymentIntentRow | null> {
  const res = await client.query<PaymentIntentRow>(
    'SELECT * FROM payment_intents WHERE order_id = $1 ORDER BY created_at DESC LIMIT 1 FOR UPDATE',
    [orderId]
  );
  return res.rows[0] ?? null;
}

export async function insertPaymentIntent(
  client: PoolClient,
  input: {
    tenantId: string;
    orderId: string;
    idempotencyKey: string;
    txRef: string;
    amountCents: number;
    currency: string;
  }
): Promise<PaymentIntentRow> {
  const res = await client.query<PaymentIntentRow>(
    `INSERT INTO payment_intents (tenant_id, order_id, idempotency_key, tx_ref, status, amount_cents, currency)
     VALUES ($1, $2, $3, $4, 'CREATED', $5, $6) RETURNING *`,
    [input.tenantId, input.orderId, input.idempotencyKey, input.txRef, input.amountCents, input.currency]
  );
  return res.rows[0]!;
}

export async function transitionPaymentRow(
  client: PoolClient,
  id: string,
  fromStatus: PaymentStatus,
  toStatus: PaymentStatus,
  failureReason: string | null = null
): Promise<PaymentIntentRow> {
  const res = await client.query<PaymentIntentRow>(
    `UPDATE payment_intents
     SET status = $3, failure_reason = COALESCE($4, failure_reason), version = version + 1, updated_at = now()
     WHERE id = $1 AND status = $2 RETURNING *`,
    [id, fromStatus, toStatus, failureReason]
  );
  if (!res.rows[0]) throw new Error(`Concurrent payment transition conflict from ${fromStatus}`);
  return res.rows[0];
}

export async function insertDoubleEntryLedger(
  client: PoolClient,
  tenantId: string,
  paymentIntentId: string,
  amountCents: number,
  entryType: 'CAPTURE' | 'REFUND'
): Promise<void> {
  const sign = entryType === 'CAPTURE' ? 1 : -1;
  await client.query(
    `INSERT INTO ledger_entries (tenant_id, payment_intent_id, account_code, amount_signed, entry_type)
     VALUES ($1, $2, 'CUSTOMER_CLEARING', $3, $5),
            ($1, $2, 'MERCHANT_SETTLEMENT', $4, $5)`,
    [tenantId, paymentIntentId, -sign * amountCents, sign * amountCents, entryType]
  );
}

export async function listLedgerEntries(client: PoolClient, limit = 100) {
  const res = await client.query(
    'SELECT id, payment_intent_id, account_code, amount_signed, entry_type, created_at FROM ledger_entries ORDER BY created_at DESC LIMIT $1',
    [limit]
  );
  return res.rows;
}
