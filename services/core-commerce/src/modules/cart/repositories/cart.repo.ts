import type { PoolClient } from 'pg';

export async function listCartItems(client: PoolClient, customerId: string) {
  const res = await client.query(
    `SELECT ci.id, ci.product_id, ci.qty, p.title, p.price_cents, p.currency,
            COALESCE(i.on_hand - i.reserved, 0) AS available
     FROM cart_items ci
     JOIN products p ON p.tenant_id = ci.tenant_id AND p.id = ci.product_id
     LEFT JOIN inventory_items i ON i.tenant_id = p.tenant_id AND i.product_id = p.id
     WHERE ci.customer_id = $1 AND p.deleted_at IS NULL AND p.status = 'ACTIVE'`,
    [customerId]
  );
  return res.rows;
}

export async function upsertCartItem(
  client: PoolClient,
  tenantId: string,
  customerId: string,
  productId: string,
  qty: number
) {
  const res = await client.query(
    `INSERT INTO cart_items (tenant_id, customer_id, product_id, qty)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (tenant_id, customer_id, product_id)
     DO UPDATE SET qty = EXCLUDED.qty, updated_at = now()
     RETURNING *`,
    [tenantId, customerId, productId, qty]
  );
  return res.rows[0];
}

export async function deleteCartItem(client: PoolClient, customerId: string, productId: string): Promise<void> {
  await client.query('DELETE FROM cart_items WHERE customer_id = $1 AND product_id = $2', [customerId, productId]);
}

export async function clearCartInTx(client: PoolClient, customerId: string): Promise<void> {
  await client.query('DELETE FROM cart_items WHERE customer_id = $1', [customerId]);
}
