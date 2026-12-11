import { withRetryableTenantTx } from '@nexus/db';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  canTransitionOrder,
  type AuthContext,
} from '@nexus/shared-types';
import type { Pool } from 'pg';
import { insertAuditLog } from '../../audit/index.js';
import { releaseStockInTx } from '../../inventory/index.js';
import { enqueueNotificationInTx } from '../../notification/index.js';
import { enqueueOutboxInTx } from '../../outbox/index.js';
import { refundOrderPaymentInTx } from '../../payment/index.js';
import * as repo from '../repositories/order.repo.js';

export async function cancelOrder(
  pool: Pool,
  auth: AuthContext,
  orderId: string,
  correlationId: string
) {
  return withRetryableTenantTx(pool, auth.tenantId, async (client) => {
    const order = await repo.findOrderById(client, orderId);
    if (!order) throw new NotFoundError('Order');
    if (auth.role === 'CUSTOMER' && order.customer_id !== auth.userId) {
      throw new ForbiddenError('Cannot cancel another customer order');
    }
    if (!canTransitionOrder(order.status, 'CANCELLED')) {
      throw new ConflictError('INVALID_ORDER_STATE', `Cannot cancel order in status ${order.status}`);
    }

    await releaseStockInTx(client, order.id);
    const refund = await refundOrderPaymentInTx(client, auth.tenantId, order.id);
    const cancelled = await repo.updateOrderStatus(client, order.id, 'CANCELLED');

    await enqueueOutboxInTx(client, {
      tenantId: auth.tenantId,
      aggregateType: 'order',
      aggregateId: order.id,
      eventType: 'OrderCancelled.v1',
      correlationId,
      payload: { orderId: order.id, refundStatus: refund?.status ?? null },
    });
    await enqueueNotificationInTx(
      client,
      auth.tenantId,
      order.customer_id,
      'Order Cancelled',
      `Order ${order.id.slice(0, 8)} cancelled. Payment status: ${refund?.status ?? 'NONE'}`
    );
    await insertAuditLog(client, {
      tenantId: auth.tenantId,
      actorId: auth.userId,
      action: 'ORDER_CANCELLED',
      resourceType: 'order',
      resourceId: order.id,
      correlationId,
      metadata: { refundStatus: refund?.status ?? null },
    });

    return { order: cancelled, payment: refund };
  });
}

export async function fulfillOrder(pool: Pool, auth: AuthContext, orderId: string, correlationId: string) {
  return withRetryableTenantTx(pool, auth.tenantId, async (client) => {
    const order = await repo.findOrderById(client, orderId);
    if (!order) throw new NotFoundError('Order');
    if (!canTransitionOrder(order.status, 'FULFILLED')) {
      throw new ConflictError('INVALID_ORDER_STATE', `Cannot fulfill order in status ${order.status}`);
    }
    const updated = await repo.updateOrderStatus(client, order.id, 'FULFILLED');
    await enqueueNotificationInTx(
      client, auth.tenantId, order.customer_id, 'Order Fulfilled', `Order ${order.id.slice(0, 8)} dispatched.`
    );
    await insertAuditLog(client, {
      tenantId: auth.tenantId, actorId: auth.userId, action: 'ORDER_FULFILLED',
      resourceType: 'order', resourceId: order.id, correlationId,
    });
    return { order: updated };
  });
}
