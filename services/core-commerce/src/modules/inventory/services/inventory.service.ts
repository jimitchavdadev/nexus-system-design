import { InsufficientStockError, NotFoundError } from '@nexus/shared-types';
import type { PoolClient } from 'pg';
import * as repo from '../repositories/inventory.repo.js';

export interface ReserveLine {
  productId: string;
  qty: number;
}

export async function initStockInTx(
  client: PoolClient,
  tenantId: string,
  productId: string,
  skuCode: string,
  onHand: number
) {
  return repo.insertInventoryItem(client, tenantId, productId, skuCode, onHand);
}

export async function reserveStockInTx(
  client: PoolClient,
  tenantId: string,
  orderId: string,
  lines: ReserveLine[]
): Promise<void> {
  const sorted = [...lines].sort((a, b) => a.productId.localeCompare(b.productId));
  const ids = sorted.map((l) => l.productId);
  const locked = await repo.lockInventoryByProducts(client, ids);
  const byProduct = new Map(locked.map((r) => [r.product_id, r]));

  for (const line of sorted) {
    const row = byProduct.get(line.productId);
    if (!row) throw new NotFoundError(`Inventory for product ${line.productId}`);
    const available = row.on_hand - row.reserved;
    if (available < line.qty) {
      throw new InsufficientStockError(line.productId, line.qty, available);
    }
  }

  for (const line of sorted) {
    await repo.incrementReserved(client, line.productId, line.qty);
    await repo.insertReservation(client, tenantId, orderId, line.productId, line.qty);
  }
}

export async function commitStockInTx(client: PoolClient, orderId: string): Promise<void> {
  await repo.commitOrderReservations(client, orderId);
}

export async function releaseStockInTx(client: PoolClient, orderId: string): Promise<void> {
  await repo.releaseOrderReservations(client, orderId);
}
