import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { withTenantTx } from '@nexus/db';
import { findPaymentByOrderId, listLedgerEntries } from '../repositories/payment.repo.js';

export function registerPaymentRoutes(
  app: FastifyInstance,
  pool: Pool,
  requireAuth: (req: any) => Promise<void>,
  requireAdmin: (req: any) => Promise<void>
): void {
  app.get('/api/v1/payments/order/:orderId', { preHandler: requireAuth }, async (req) => {
    const { orderId } = req.params as { orderId: string };
    const payment = await withTenantTx(pool, req.auth!.tenantId, (c) => findPaymentByOrderId(c, orderId));
    return { payment };
  });

  app.get('/api/v1/admin/ledger', { preHandler: requireAdmin }, async (req) => {
    const entries = await withTenantTx(pool, req.auth!.tenantId, (c) => listLedgerEntries(c, 100));
    const netSum = entries.reduce((acc: number, e: { amount_signed: number }) => acc + e.amount_signed, 0);
    return { entries, netSum };
  });
}
