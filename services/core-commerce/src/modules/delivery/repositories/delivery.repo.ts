import type { PoolClient } from 'pg';

export interface CourierRow {
  id: string;
  tenant_id: string;
  name: string;
  lat: number;
  lng: number;
  available: boolean;
  active_load: number;
  rating: number;
}

export async function insertCourier(
  client: PoolClient,
  tenantId: string,
  name: string,
  lat: number,
  lng: number
): Promise<CourierRow> {
  const res = await client.query<CourierRow>(
    'INSERT INTO couriers (tenant_id, name, lat, lng) VALUES ($1, $2, $3, $4) RETURNING *',
    [tenantId, name, lat, lng]
  );
  return res.rows[0]!;
}

export async function listCouriers(client: PoolClient): Promise<CourierRow[]> {
  const res = await client.query<CourierRow>('SELECT * FROM couriers ORDER BY created_at DESC');
  return res.rows;
}

export async function updateCourierLocation(
  client: PoolClient,
  courierId: string,
  lat: number,
  lng: number,
  available: boolean
): Promise<CourierRow | null> {
  const res = await client.query<CourierRow>(
    'UPDATE couriers SET lat = $2, lng = $3, available = $4 WHERE id = $1 RETURNING *',
    [courierId, lat, lng, available]
  );
  return res.rows[0] ?? null;
}

export async function upsertDeliveryAssignment(
  client: PoolClient,
  tenantId: string,
  orderId: string,
  courierId: string,
  etaMinutes: number
) {
  await client.query(
    'UPDATE couriers SET active_load = active_load + 1 WHERE id = $1',
    [courierId]
  );
  const res = await client.query(
    `INSERT INTO deliveries (tenant_id, order_id, courier_id, status, eta_minutes, attempt_count)
     VALUES ($1, $2, $3, 'ASSIGNED', $4, 1)
     ON CONFLICT (tenant_id, order_id)
     DO UPDATE SET courier_id = EXCLUDED.courier_id, status = 'ASSIGNED',
                   eta_minutes = EXCLUDED.eta_minutes, attempt_count = deliveries.attempt_count + 1, updated_at = now()
     RETURNING *`,
    [tenantId, orderId, courierId, etaMinutes]
  );
  return res.rows[0];
}

export async function updateDeliveryStatus(
  client: PoolClient,
  deliveryId: string,
  status: 'PICKED_UP' | 'IN_TRANSIT' | 'DELIVERED' | 'FAILED',
  podHash?: string
) {
  const res = await client.query(
    `UPDATE deliveries SET status = $2, pod_hash = COALESCE($3, pod_hash), updated_at = now()
     WHERE id = $1 RETURNING *`,
    [deliveryId, status, podHash ?? null]
  );
  const row = res.rows[0];
  if (row && (status === 'DELIVERED' || status === 'FAILED') && row.courier_id) {
    await client.query('UPDATE couriers SET active_load = GREATEST(0, active_load - 1) WHERE id = $1', [
      row.courier_id,
    ]);
  }
  return row ?? null;
}

export async function listDeliveries(client: PoolClient) {
  const res = await client.query(
    `SELECT d.*, c.name AS courier_name, c.lat AS courier_lat, c.lng AS courier_lng
     FROM deliveries d LEFT JOIN couriers c ON c.tenant_id = d.tenant_id AND c.id = d.courier_id
     ORDER BY d.created_at DESC LIMIT 100`
  );
  return res.rows;
}
