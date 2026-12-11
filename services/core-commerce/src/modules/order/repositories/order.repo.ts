import type { OrderStatus } from '@nexus/shared-types';
import type { PoolClient } from 'pg';

export interface OrderRow {
  id: string;
  tenant_id: string;
  customer_id: string;
  idempotency_key: string;
  request_hash: string;
  status: OrderStatus;
  total_cents: number;
  currency: string;
  created_at: Date;
}

export async function findOrderByIdempotency(
  client: PoolClient,
  idempotencyKey: string
): Promise<OrderRow | null> {
  const res = await client.query<OrderRow>(
    'SELECT * FROM orders WHERE idempotency_key = $1',
    [idempotencyKey]
  );
  return res.rows[0] ?? null;
}

export async function findOrderById(client: PoolClient, orderId: string): Promise<OrderRow | null> {
  const res = await client.query<OrderRow>('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [orderId]);
  return res.rows[0] ?? null;
}

export async function insertOrder(
  client: PoolClient,
  input: {
    tenantId: string;
    customerId: string;
    idempotencyKey: string;
    requestHash: string;
    totalCents: number;
    currency: string;
  }
): Promise<OrderRow> {
  const res = await client.query<OrderRow>(
    `INSERT INTO orders (tenant_id, customer_id, idempotency_key, request_hash, status, total_cents, currency)
     VALUES ($1, $2, $3, $4, 'PENDING_PAYMENT', $5, $6) RETURNING *`,
    [input.tenantId, input.customerId, input.idempotencyKey, input.requestHash, input.totalCents, input.currency]
  );
  return res.rows[0]!;
}

export async function insertOrderItem(
  client: PoolClient,
  input: {
    tenantId: string;
    orderId: string;
    productId: string;
    titleSnapshot: string;
    unitPriceCents: number;
    qty: number;
  }
): Promise<void> {
  await client.query(
    `INSERT INTO order_items (tenant_id, order_id, product_id, title_snapshot, unit_price_cents, qty)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [input.tenantId, input.orderId, input.productId, input.titleSnapshot, input.unitPriceCents, input.qty]
  );
}

export async function updateOrderStatus(
  client: PoolClient,
  orderId: string,
  status: OrderStatus
): Promise<OrderRow> {
  const res = await client.query<OrderRow>(
    'UPDATE orders SET status = $2, updated_at = now() WHERE id = $1 RETURNING *',
    [orderId, status]
  );
  return res.rows[0]!;
}

export async function listOrders(client: PoolClient, customerId?: string) {
  const res = await client.query(
    `SELECT o.*, p.status AS payment_status, p.tx_ref
     FROM orders o
     LEFT JOIN payment_intents p ON p.tenant_id = o.tenant_id AND p.order_id = o.id
     WHERE ($1::uuid IS NULL OR o.customer_id = $1)
     ORDER BY o.created_at DESC LIMIT 100`,
    [customerId ?? null]
  );
  return res.rows;
}

export async function listOrderItems(client: PoolClient, orderId: string) {
  const res = await client.query('SELECT * FROM order_items WHERE order_id = $1', [orderId]);
  return res.rows;
}
