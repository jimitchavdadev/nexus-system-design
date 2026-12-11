import type { PoolClient } from 'pg';

export interface ProductRow {
  id: string;
  store_id: string;
  title: string;
  description: string;
  category: string;
  price_cents: number;
  currency: string;
  status: string;
  version: number;
  on_hand?: number;
  reserved?: number;
}

export async function createStore(client: PoolClient, tenantId: string, ownerUserId: string, name: string) {
  const res = await client.query(
    'INSERT INTO stores (tenant_id, owner_user_id, name) VALUES ($1, $2, $3) RETURNING *',
    [tenantId, ownerUserId, name]
  );
  return res.rows[0];
}

export async function listStores(client: PoolClient) {
  const res = await client.query('SELECT id, name, owner_user_id, status, created_at FROM stores ORDER BY created_at DESC');
  return res.rows;
}

export async function insertProduct(
  client: PoolClient,
  input: {
    tenantId: string;
    storeId: string;
    title: string;
    description: string;
    category: string;
    priceCents: number;
    currency: string;
  }
): Promise<ProductRow> {
  const res = await client.query<ProductRow>(
    `INSERT INTO products (tenant_id, store_id, title, description, category, price_cents, currency)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
    [input.tenantId, input.storeId, input.title, input.description, input.category, input.priceCents, input.currency]
  );
  return res.rows[0]!;
}

export async function listActiveProducts(client: PoolClient, category?: string, search?: string): Promise<ProductRow[]> {
  const res = await client.query<ProductRow>(
    `SELECT p.id, p.store_id, p.title, p.description, p.category, p.price_cents, p.currency, p.status, p.version,
            COALESCE(i.on_hand, 0) AS on_hand, COALESCE(i.reserved, 0) AS reserved
     FROM products p
     LEFT JOIN inventory_items i ON i.tenant_id = p.tenant_id AND i.product_id = p.id
     WHERE p.deleted_at IS NULL AND p.status = 'ACTIVE'
       AND ($1::text IS NULL OR p.category = $1)
       AND ($2::text IS NULL OR p.title ILIKE '%' || $2 || '%')
     ORDER BY p.created_at DESC`,
    [category ?? null, search ?? null]
  );
  return res.rows;
}

export async function findProductsByIds(client: PoolClient, ids: string[]): Promise<ProductRow[]> {
  const res = await client.query<ProductRow>(
    `SELECT id, store_id, title, description, category, price_cents, currency, status, version
     FROM products WHERE id = ANY($1::uuid[]) AND deleted_at IS NULL AND status = 'ACTIVE'`,
    [ids]
  );
  return res.rows;
}

export async function updateProductPrice(
  client: PoolClient,
  productId: string,
  priceCents: number,
  expectedVersion: number
): Promise<ProductRow | null> {
  const res = await client.query<ProductRow>(
    `UPDATE products SET price_cents = $2, version = version + 1
     WHERE id = $1 AND version = $3 AND deleted_at IS NULL RETURNING *`,
    [productId, priceCents, expectedVersion]
  );
  return res.rows[0] ?? null;
}
