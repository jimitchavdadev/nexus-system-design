import type { PoolClient } from 'pg';

export async function createWarehouse(
  client: PoolClient,
  tenantId: string,
  name: string,
  region: string,
  lat: number,
  lng: number
) {
  const res = await client.query(
    `INSERT INTO warehouses (tenant_id, name, region, lat, lng)
     VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [tenantId, name, region, lat, lng]
  );
  return res.rows[0];
}

export async function listWarehouses(client: PoolClient) {
  const res = await client.query('SELECT * FROM warehouses ORDER BY created_at DESC');
  return res.rows;
}

export async function upsertBatch(
  client: PoolClient,
  input: {
    tenantId: string;
    warehouseId: string;
    productId: string;
    batchCode: string;
    binCode: string;
    qty: number;
  }
) {
  const res = await client.query(
    `INSERT INTO warehouse_batches (tenant_id, warehouse_id, product_id, batch_code, bin_code, qty)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (tenant_id, warehouse_id, product_id, batch_code)
     DO UPDATE SET qty = warehouse_batches.qty + EXCLUDED.qty, bin_code = EXCLUDED.bin_code
     RETURNING *`,
    [input.tenantId, input.warehouseId, input.productId, input.batchCode, input.binCode, input.qty]
  );
  return res.rows[0];
}

export async function listBatches(client: PoolClient) {
  const res = await client.query(
    `SELECT wb.*, w.name AS warehouse_name, p.title AS product_title
     FROM warehouse_batches wb
     JOIN warehouses w ON w.tenant_id = wb.tenant_id AND w.id = wb.warehouse_id
     JOIN products p ON p.tenant_id = wb.tenant_id AND p.id = wb.product_id
     ORDER BY wb.created_at DESC`
  );
  return res.rows;
}

export async function executeStockTransfer(
  client: PoolClient,
  input: {
    tenantId: string;
    fromWarehouseId: string;
    toWarehouseId: string;
    productId: string;
    qty: number;
  }
) {
  const src = await client.query<{ id: string; qty: number }>(
    `SELECT id, qty FROM warehouse_batches
     WHERE warehouse_id = $1 AND product_id = $2 AND qty >= $3
     ORDER BY created_at ASC LIMIT 1 FOR UPDATE`,
    [input.fromWarehouseId, input.productId, input.qty]
  );
  if (!src.rows[0]) throw new Error('INSUFFICIENT_WAREHOUSE_BATCH_STOCK');

  await client.query('UPDATE warehouse_batches SET qty = qty - $2 WHERE id = $1', [
    src.rows[0].id,
    input.qty,
  ]);

  await upsertBatch(client, {
    tenantId: input.tenantId,
    warehouseId: input.toWarehouseId,
    productId: input.productId,
    batchCode: `XFER-${Date.now().toString(36)}`,
    binCode: 'RCV-01',
    qty: input.qty,
  });

  const tr = await client.query(
    `INSERT INTO stock_transfers (tenant_id, from_warehouse_id, to_warehouse_id, product_id, qty, status)
     VALUES ($1, $2, $3, $4, $5, 'RECEIVED') RETURNING *`,
    [input.tenantId, input.fromWarehouseId, input.toWarehouseId, input.productId, input.qty]
  );
  return tr.rows[0];
}
