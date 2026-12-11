import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { withTenantTx } from '@nexus/db';
import { listUserNotifications } from '../repositories/notification.repo.js';
import { dispatchNotificationsInTx } from '../services/notification.service.js';

export function registerNotificationRoutes(
  app: FastifyInstance,
  pool: Pool,
  requireAuth: (req: any) => Promise<void>
): void {
  app.get('/api/v1/notifications', { preHandler: requireAuth }, async (req) => {
    const items = await withTenantTx(pool, req.auth!.tenantId, (c) =>
      listUserNotifications(c, req.auth!.userId)
    );
    return { items };
  });

  app.post('/api/v1/notifications/dispatch', { preHandler: requireAuth }, async (req) => {
    const summary = await withTenantTx(pool, req.auth!.tenantId, (c) =>
      dispatchNotificationsInTx(c, false)
    );
    return summary;
  });
}
