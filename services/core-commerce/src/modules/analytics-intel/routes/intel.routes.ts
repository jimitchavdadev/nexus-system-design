import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { ValidationError } from '@nexus/shared-types';
import { withTenantTx } from '@nexus/db';

export function registerAnalyticsIntelRoutes(
  app: FastifyInstance,
  pool: Pool,
  requireRetailerOrAdmin: (req: any) => Promise<void>
): void {
  app.get('/api/v1/analytics/summary', { preHandler: requireRetailerOrAdmin }, async (req) => {
    return withTenantTx(pool, req.auth!.tenantId, async (c) => {
      const kpis = await c.query<{
        total_orders: string;
        confirmed_gmv_cents: string;
        failed_orders: string;
      }>(
        `SELECT COUNT(*)::text AS total_orders,
                COALESCE(SUM(total_cents) FILTER (WHERE status IN ('CONFIRMED', 'FULFILLED')), 0)::text AS confirmed_gmv_cents,
                COUNT(*) FILTER (WHERE status = 'FAILED')::text AS failed_orders
         FROM orders`
      );
      const lowStock = await c.query(
        `SELECT p.id, p.title, i.sku_code, (i.on_hand - i.reserved) AS available
         FROM products p JOIN inventory_items i ON i.tenant_id = p.tenant_id AND i.product_id = p.id
         WHERE (i.on_hand - i.reserved) <= 5 ORDER BY available ASC`
      );
      const delayed = await c.query(
        `SELECT d.order_id, d.status, d.eta_minutes, c.name AS courier_name
         FROM deliveries d LEFT JOIN couriers c ON c.tenant_id = d.tenant_id AND c.id = d.courier_id
         WHERE d.eta_minutes >= 25 OR d.status = 'FAILED' ORDER BY d.eta_minutes DESC`
      );
      return {
        kpis: {
          totalOrders: Number(kpis.rows[0]!.total_orders),
          confirmedGmvCents: Number(kpis.rows[0]!.confirmed_gmv_cents),
          failedOrders: Number(kpis.rows[0]!.failed_orders),
        },
        lowStockRisks: lowStock.rows,
        deliveryDelays: delayed.rows,
      };
    });
  });

  app.post('/api/v1/intelligence/ask', { preHandler: requireRetailerOrAdmin }, async (req) => {
    const body = z.object({ question: z.string().min(3) }).safeParse(req.body);
    if (!body.success) throw new ValidationError('Question is required');

    const snapshot = await withTenantTx(pool, req.auth!.tenantId, async (c) => {
      const lowStock = await c.query<{ title: string; sku_code: string; available: number }>(
        `SELECT p.title, i.sku_code, (i.on_hand - i.reserved) AS available
         FROM products p JOIN inventory_items i ON i.tenant_id = p.tenant_id AND i.product_id = p.id
         WHERE (i.on_hand - i.reserved) <= 5 ORDER BY available ASC`
      );
      const delays = await c.query<{ order_id: string; eta_minutes: number; status: string }>(
        `SELECT order_id, eta_minutes, status FROM deliveries WHERE eta_minutes >= 25 OR status = 'FAILED'`
      );
      return { lowStock: lowStock.rows, delays: delays.rows };
    });

    const stockSummary = snapshot.lowStock.length
      ? snapshot.lowStock.map((s) => `${s.title} (${s.sku_code}: ${s.available} left)`).join('; ')
      : 'No SKUs currently below safety threshold.';
    const delaySummary = snapshot.delays.length
      ? snapshot.delays.map((d) => `Order ${d.order_id.slice(0, 8)} (${d.status}, ETA ${d.eta_minutes}m)`).join('; ')
      : 'No unusual delivery delays detected.';

    return {
      mode: process.env.OLLAMA_URL ? 'OPTIONAL_LOCAL_LLM_ENABLED' : 'DETERMINISTIC_LOCAL_ENGINE',
      question: body.data.question,
      answer: `Stockout Risk: ${stockSummary} | Delivery Delays: ${delaySummary}`,
      evidence: snapshot,
    };
  });
}
