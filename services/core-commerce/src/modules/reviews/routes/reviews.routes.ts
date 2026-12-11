import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { NotFoundError, ValidationError } from '@nexus/shared-types';
import { withTenantTx } from '@nexus/db';
import * as repo from '../repositories/reviews.repo.js';

export function registerReviewRoutes(
  app: FastifyInstance,
  pool: Pool,
  requireAuth: (req: any) => Promise<void>
): void {
  app.get('/api/v1/products/:productId/reviews', { preHandler: requireAuth }, async (req) => {
    const { productId } = req.params as { productId: string };
    const items = await withTenantTx(pool, req.auth!.tenantId, (c) => repo.listReviews(c, productId));
    return { items };
  });

  app.post('/api/v1/products/:productId/reviews', { preHandler: requireAuth }, async (req, reply) => {
    const { productId } = req.params as { productId: string };
    const body = z
      .object({
        parentId: z.string().uuid().optional(),
        rating: z.number().int().min(1).max(5).optional(),
        body: z.string().min(2).max(1000),
      })
      .safeParse(req.body);
    if (!body.success) throw new ValidationError('Invalid review payload');
    const review = await withTenantTx(pool, req.auth!.tenantId, (c) =>
      repo.insertReview(c, {
        tenantId: req.auth!.tenantId,
        productId,
        authorId: req.auth!.userId,
        ...body.data,
      })
    );
    return reply.status(201).send({ review });
  });

  app.post('/api/v1/reviews/:id/upvote', { preHandler: requireAuth }, async (req) => {
    const { id } = req.params as { id: string };
    const updated = await withTenantTx(pool, req.auth!.tenantId, (c) => repo.upvoteReview(c, id));
    if (!updated) throw new NotFoundError('Review');
    return { review: updated };
  });
}
