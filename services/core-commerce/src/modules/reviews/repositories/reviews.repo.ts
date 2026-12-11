import type { PoolClient } from 'pg';

export async function insertReview(
  client: PoolClient,
  input: {
    tenantId: string;
    productId: string;
    authorId: string;
    parentId?: string;
    rating?: number;
    body: string;
  }
) {
  const res = await client.query(
    `INSERT INTO product_reviews (tenant_id, product_id, author_id, parent_id, rating, body)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [input.tenantId, input.productId, input.authorId, input.parentId ?? null, input.rating ?? null, input.body]
  );
  return res.rows[0];
}

export async function listReviews(client: PoolClient, productId: string) {
  const res = await client.query(
    `SELECT r.*, u.full_name AS author_name
     FROM product_reviews r
     JOIN users u ON u.tenant_id = r.tenant_id AND u.id = r.author_id
     WHERE r.product_id = $1
     ORDER BY r.upvotes DESC, r.created_at ASC`,
    [productId]
  );
  return res.rows;
}

export async function upvoteReview(client: PoolClient, reviewId: string) {
  const res = await client.query(
    'UPDATE product_reviews SET upvotes = upvotes + 1 WHERE id = $1 RETURNING *',
    [reviewId]
  );
  return res.rows[0] ?? null;
}
