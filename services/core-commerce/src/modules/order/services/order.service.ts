import { createHash } from 'node:crypto';
import { withRetryableTenantTx } from '@nexus/db';
import {
  ConflictError,
  NotFoundError,
  ValidationError,
  type AuthContext,
} from '@nexus/shared-types';
import type { Pool } from 'pg';
import { insertAuditLog } from '../../audit/index.js';
import { clearCartInTx } from '../../cart/index.js';
import { findProductsByIds } from '../../catalog/index.js';
import { commitStockInTx, releaseStockInTx, reserveStockInTx } from '../../inventory/index.js';
import { enqueueNotificationInTx } from '../../notification/index.js';
import { enqueueOutboxInTx } from '../../outbox/index.js';
import { executePaymentInTx, refundOrderPaymentInTx } from '../../payment/index.js';
import * as repo from '../repositories/order.repo.js';

export interface PlaceOrderInput {
  idempotencyKey: string;
  items: Array<{ productId: string; qty: number }>;
  simulatePayment?: 'SUCCEED' | 'FAIL';
  simulatePostPaymentFailure?: boolean;
  clearCart?: boolean;
}

function hashRequest(input: PlaceOrderInput): string {
  const normalized = {
    items: [...input.items].sort((a, b) => a.productId.localeCompare(b.productId)),
    simulatePayment: input.simulatePayment ?? 'SUCCEED',
    simulatePostPaymentFailure: Boolean(input.simulatePostPaymentFailure),
  };
  return createHash('sha256').update(JSON.stringify(normalized)).digest('hex');
}

export async function placeOrder(
  pool: Pool,
  auth: AuthContext,
  input: PlaceOrderInput,
  correlationId: string
) {
  if (input.items.length === 0) throw new ValidationError('Order must contain at least one item');
  const reqHash = hashRequest(input);

  return withRetryableTenantTx(pool, auth.tenantId, async (client) => {
    const existing = await repo.findOrderByIdempotency(client, input.idempotencyKey);
    if (existing) {
      if (existing.request_hash !== reqHash) {
        throw new ConflictError('IDEMPOTENCY_MISMATCH', 'Idempotency-Key reused with different payload');
      }
      const items = await repo.listOrderItems(client, existing.id);
      return { order: existing, items, replayed: true };
    }

    const productIds = input.items.map((i) => i.productId);
    const products = await findProductsByIds(client, productIds);
    const byId = new Map(products.map((p) => [p.id, p]));

    let totalCents = 0;
    const resolvedLines = input.items.map((line) => {
      const product = byId.get(line.productId);
      if (!product) throw new NotFoundError(`Product ${line.productId}`);
      totalCents += product.price_cents * line.qty;
      return { product, qty: line.qty };
    });

    const order = await repo.insertOrder(client, {
      tenantId: auth.tenantId,
      customerId: auth.userId,
      idempotencyKey: input.idempotencyKey,
      requestHash: reqHash,
      totalCents,
      currency: resolvedLines[0]!.product.currency,
    });

    for (const line of resolvedLines) {
      await repo.insertOrderItem(client, {
        tenantId: auth.tenantId,
        orderId: order.id,
        productId: line.product.id,
        titleSnapshot: line.product.title,
        unitPriceCents: line.product.price_cents,
        qty: line.qty,
      });
    }

    await reserveStockInTx(client, auth.tenantId, order.id, input.items);

    const charge = await executePaymentInTx(client, {
      tenantId: auth.tenantId,
      orderId: order.id,
      idempotencyKey: `pay:${input.idempotencyKey}`,
      amountCents: totalCents,
      currency: order.currency,
      simulateOutcome: input.simulatePayment ?? 'SUCCEED',
    });

    let finalPayment = charge.payment;
    let finalStatus: 'CONFIRMED' | 'FAILED' = charge.succeeded ? 'CONFIRMED' : 'FAILED';
    if (charge.succeeded && input.simulatePostPaymentFailure) {
      await releaseStockInTx(client, order.id);
      finalPayment = (await refundOrderPaymentInTx(client, auth.tenantId, order.id)) ?? charge.payment;
      finalStatus = 'FAILED';
    } else if (charge.succeeded) {
      await commitStockInTx(client, order.id);
      if (input.clearCart) await clearCartInTx(client, auth.userId);
    } else {
      await releaseStockInTx(client, order.id);
    }

    const updated = await repo.updateOrderStatus(client, order.id, finalStatus);
    await enqueueOutboxInTx(client, {
      tenantId: auth.tenantId,
      aggregateType: 'order',
      aggregateId: order.id,
      eventType:
        finalStatus === 'CONFIRMED'
          ? 'OrderConfirmed.v1'
          : input.simulatePostPaymentFailure
            ? 'OrderCompensated.v1'
            : 'OrderFailed.v1',
      correlationId,
      payload: { orderId: order.id, totalCents, paymentStatus: finalPayment.status },
    });
    await enqueueNotificationInTx(
      client,
      auth.tenantId,
      auth.userId,
      finalStatus === 'CONFIRMED' ? 'Order Confirmed' : 'Order Failed / Compensated',
      `Order ${order.id.slice(0, 8)} is ${finalStatus} (Payment: ${finalPayment.status})`
    );
    await insertAuditLog(client, {
      tenantId: auth.tenantId,
      actorId: auth.userId,
      action: input.simulatePostPaymentFailure ? 'ORDER_COMPENSATED' : `ORDER_${finalStatus}`,
      resourceType: 'order',
      resourceId: order.id,
      correlationId,
      metadata: { totalCents, paymentStatus: finalPayment.status, txRef: finalPayment.tx_ref },
    });

    const items = await repo.listOrderItems(client, order.id);
    return { order: updated, payment: finalPayment, items, replayed: false };
  });
}
