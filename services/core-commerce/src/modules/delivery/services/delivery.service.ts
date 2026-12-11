import { ConflictError } from '@nexus/shared-types';
import type { PoolClient } from 'pg';
import * as repo from '../repositories/delivery.repo.js';

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function selectOptimalCourier(
  candidates: repo.CourierRow[],
  pickupLat: number,
  pickupLng: number,
  priority = 1
) {
  const available = candidates.filter((c) => c.available);
  if (available.length === 0) throw new ConflictError('NO_COURIERS', 'No available couriers');

  let best = available[0]!;
  let bestScore = Infinity;
  let bestDist = 0;

  for (const c of available) {
    const distKm = haversineKm(pickupLat, pickupLng, c.lat, c.lng);
    const score = distKm * 1.5 + c.active_load * 2.0 - c.rating * 0.4 - priority * 0.1;
    if (score < bestScore) {
      bestScore = score;
      best = c;
      bestDist = distKm;
    }
  }
  const etaMinutes = Math.max(5, Math.round(bestDist * 3 + 5 + best.active_load * 4));
  return { courier: best, distanceKm: Number(bestDist.toFixed(2)), etaMinutes, score: Number(bestScore.toFixed(3)) };
}

export async function assignBestCourierInTx(
  client: PoolClient,
  tenantId: string,
  orderId: string,
  pickupLat: number,
  pickupLng: number,
  priority = 1
) {
  const couriers = await repo.listCouriers(client);
  const match = selectOptimalCourier(couriers, pickupLat, pickupLng, priority);
  const delivery = await repo.upsertDeliveryAssignment(client, tenantId, orderId, match.courier.id, match.etaMinutes);
  return { delivery, match };
}
