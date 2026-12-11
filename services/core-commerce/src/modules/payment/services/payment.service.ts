import { randomUUID } from 'node:crypto';
import { ConflictError, canTransitionPayment } from '@nexus/shared-types';
import type { PoolClient } from 'pg';
import * as repo from '../repositories/payment.repo.js';

export interface ChargeResult {
  payment: repo.PaymentIntentRow;
  succeeded: boolean;
}

export async function executePaymentInTx(
  client: PoolClient,
  input: {
    tenantId: string;
    orderId: string;
    idempotencyKey: string;
    amountCents: number;
    currency: string;
    simulateOutcome?: 'SUCCEED' | 'FAIL';
  }
): Promise<ChargeResult> {
  const existing = await repo.findPaymentByIdempotency(client, input.idempotencyKey);
  if (existing) {
    if (existing.order_id !== input.orderId || existing.amount_cents !== input.amountCents) {
      throw new ConflictError('PAYMENT_IDEMPOTENCY_MISMATCH', 'Payment idempotency key mismatch');
    }
    return { payment: existing, succeeded: existing.status === 'SUCCEEDED' };
  }

  const created = await repo.insertPaymentIntent(client, {
    tenantId: input.tenantId,
    orderId: input.orderId,
    idempotencyKey: input.idempotencyKey,
    txRef: `tx_${randomUUID().slice(0, 12)}`,
    amountCents: input.amountCents,
    currency: input.currency,
  });

  if (!canTransitionPayment(created.status, 'PROCESSING')) {
    throw new ConflictError('INVALID_PAYMENT_STATE', 'Cannot start payment processing');
  }
  const processing = await repo.transitionPaymentRow(client, created.id, 'CREATED', 'PROCESSING');

  if (input.simulateOutcome === 'FAIL') {
    const failed = await repo.transitionPaymentRow(
      client, processing.id, 'PROCESSING', 'FAILED', 'Simulated gateway decline'
    );
    return { payment: failed, succeeded: false };
  }

  const succeeded = await repo.transitionPaymentRow(client, processing.id, 'PROCESSING', 'SUCCEEDED');
  await repo.insertDoubleEntryLedger(client, input.tenantId, succeeded.id, input.amountCents, 'CAPTURE');
  return { payment: succeeded, succeeded: true };
}

export async function refundOrderPaymentInTx(
  client: PoolClient,
  tenantId: string,
  orderId: string
): Promise<repo.PaymentIntentRow | null> {
  const payment = await repo.findPaymentByOrderId(client, orderId);
  if (!payment || payment.status !== 'SUCCEEDED') return payment;

  if (!canTransitionPayment(payment.status, 'REFUND_PENDING')) return payment;
  const pending = await repo.transitionPaymentRow(client, payment.id, 'SUCCEEDED', 'REFUND_PENDING');
  const refunded = await repo.transitionPaymentRow(client, pending.id, 'REFUND_PENDING', 'REFUNDED');
  await repo.insertDoubleEntryLedger(client, tenantId, refunded.id, refunded.amount_cents, 'REFUND');
  return refunded;
}
