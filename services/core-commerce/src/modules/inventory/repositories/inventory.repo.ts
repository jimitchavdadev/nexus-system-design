import type { PoolClient } from 'pg';

export interface InventoryRow {
  id: string;
  product_id: string;
  sku_code: string;
  on_hand: number;
  reserved: number;
  version: number;
}

export async function insertInventoryItem(
  client: PoolClient,
  tenantId: string,
  productId: string,
  skuCode: string,
  onHand: number
): Promise<InventoryRow> {
  const res = await client.query<InventoryRow>(
    `INSERT INTO inventory_items (tenant_id, product_id, sku_code, on_hand)
     VALUES ($1, $2, $3, $4) RETURNING *`,
    [tenantId, productId, skuCode, onHand]
  );
  return res.rows[0]!;
}

export async function lockInventoryByProducts(
  client: PoolClient,
  sortedProductIds: string[]
): Promise<InventoryRow[]> {
  const res = await client.query<InventoryRow>(
    `SELECT id, product_id, sku_code, on_hand, reserved, version
     FROM inventory_items
     WHERE product_id = ANY($1::uuid[])
     ORDER BY product_id ASC
     FOR UPDATE`,
    [sortedProductIds]
  );
  return res.rows;
}

export async function incrementReserved(
  client: PoolClient,
  productId: string,
  qty: number
): Promise<void> {
  await client.query(
    `UPDATE inventory_items
     SET reserved = reserved + $2, version = version + 1, updated_at = now()
     WHERE product_id = $1`,
    [productId, qty]
  );
}

export async function insertReservation(
  client: PoolClient,
  tenantId: string,
  orderId: string,
  productId: string,
  qty: number
): Promise<void> {
  await client.query(
    `INSERT INTO inventory_reservations (tenant_id, order_id, product_id, qty, status, expires_at)
     VALUES ($1, $2, $3, $4, 'HELD', now() + interval '15 minutes')`,
    [tenantId, orderId, productId, qty]
  );
}

export async function commitOrderReservations(client: PoolClient, orderId: string): Promise<void> {
  const res = await client.query<{ product_id: string; qty: number }>(
    `UPDATE inventory_reservations SET status = 'COMMITTED'
     WHERE order_id = $1 AND status = 'HELD' RETURNING product_id, qty`,
    [orderId]
  );
  for (const row of res.rows) {
    await client.query(
      `UPDATE inventory_items
       SET on_hand = on_hand - $2, reserved = reserved - $2, version = version + 1, updated_at = now()
       WHERE product_id = $1`,
      [row.product_id, row.qty]
    );
  }
}

export async function releaseOrderReservations(client: PoolClient, orderId: string): Promise<void> {
  const res = await client.query<{ product_id: string; qty: number; status: string }>(
    `SELECT product_id, qty, status FROM inventory_reservations
     WHERE order_id = $1 AND status IN ('HELD', 'COMMITTED') ORDER BY product_id ASC FOR UPDATE`,
    [orderId]
  );
  for (const row of res.rows) {
    if (row.status === 'HELD') {
      await client.query(
        `UPDATE inventory_items SET reserved = reserved - $2, version = version + 1, updated_at = now()
         WHERE product_id = $1`,
        [row.product_id, row.qty]
      );
    } else if (row.status === 'COMMITTED') {
      await client.query(
        `UPDATE inventory_items SET on_hand = on_hand + $2, version = version + 1, updated_at = now()
         WHERE product_id = $1`,
        [row.product_id, row.qty]
      );
    }
  }
  await client.query(
    `UPDATE inventory_reservations SET status = 'RELEASED' WHERE order_id = $1 AND status IN ('HELD', 'COMMITTED')`,
    [orderId]
  );
}

export async function adjustOnHand(client: PoolClient, productId: string, delta: number): Promise<InventoryRow | null> {
  const res = await client.query<InventoryRow>(
    `UPDATE inventory_items
     SET on_hand = on_hand + $2, version = version + 1, updated_at = now()
     WHERE product_id = $1 AND (on_hand + $2) >= reserved RETURNING *`,
    [productId, delta]
  );
  return res.rows[0] ?? null;
}

export async function listInventory(client: PoolClient): Promise<InventoryRow[]> {
  const res = await client.query<InventoryRow>(
    'SELECT id, product_id, sku_code, on_hand, reserved, version FROM inventory_items ORDER BY sku_code ASC'
  );
  return res.rows;
}
