import type { UserRole } from '@nexus/shared-types';
import type { PoolClient } from 'pg';

export interface TenantRow {
  id: string;
  slug: string;
  name: string;
  status: string;
}

export interface UserRow {
  id: string;
  tenant_id: string;
  email: string;
  password_hash: string;
  role: UserRole;
  full_name: string;
}

export interface SessionRow {
  id: string;
  tenant_id: string;
  user_id: string;
  family_id: string;
  expires_at: Date;
  revoked_at: Date | null;
}

export async function findTenantBySlug(client: PoolClient, slug: string): Promise<TenantRow | null> {
  const res = await client.query<TenantRow>('SELECT id, slug, name, status FROM tenants WHERE slug = $1', [slug]);
  return res.rows[0] ?? null;
}

export async function createTenant(client: PoolClient, slug: string, name: string): Promise<TenantRow> {
  const res = await client.query<TenantRow>(
    'INSERT INTO tenants (slug, name) VALUES ($1, $2) RETURNING id, slug, name, status',
    [slug, name]
  );
  return res.rows[0]!;
}

export async function insertUser(
  client: PoolClient,
  tenantId: string,
  email: string,
  passwordHash: string,
  role: UserRole,
  fullName: string
): Promise<UserRow> {
  const res = await client.query<UserRow>(
    `INSERT INTO users (tenant_id, email, password_hash, role, full_name)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, tenant_id, email, password_hash, role, full_name`,
    [tenantId, email.toLowerCase(), passwordHash, role, fullName]
  );
  return res.rows[0]!;
}

export async function findUserByEmail(client: PoolClient, email: string): Promise<UserRow | null> {
  const res = await client.query<UserRow>(
    'SELECT id, tenant_id, email, password_hash, role, full_name FROM users WHERE email = $1',
    [email.toLowerCase()]
  );
  return res.rows[0] ?? null;
}

export async function findUserById(client: PoolClient, userId: string): Promise<UserRow | null> {
  const res = await client.query<UserRow>(
    'SELECT id, tenant_id, email, password_hash, role, full_name FROM users WHERE id = $1',
    [userId]
  );
  return res.rows[0] ?? null;
}

export async function insertRefreshSession(
  client: PoolClient,
  tenantId: string,
  userId: string,
  familyId: string,
  tokenHash: string,
  expiresAt: Date
): Promise<string> {
  const res = await client.query<{ id: string }>(
    `INSERT INTO refresh_sessions (tenant_id, user_id, family_id, token_hash, expires_at)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [tenantId, userId, familyId, tokenHash, expiresAt]
  );
  return res.rows[0]!.id;
}

export async function findSessionByTokenHash(
  client: PoolClient,
  tokenHash: string
): Promise<SessionRow | null> {
  const res = await client.query<SessionRow>(
    `SELECT id, tenant_id, user_id, family_id, expires_at, revoked_at
     FROM refresh_sessions WHERE token_hash = $1`,
    [tokenHash]
  );
  return res.rows[0] ?? null;
}

export async function markSessionRotated(
  client: PoolClient,
  sessionId: string,
  replacedBy: string
): Promise<void> {
  await client.query(
    'UPDATE refresh_sessions SET revoked_at = now(), replaced_by = $2 WHERE id = $1',
    [sessionId, replacedBy]
  );
}

export async function revokeSessionFamily(client: PoolClient, familyId: string): Promise<void> {
  await client.query(
    'UPDATE refresh_sessions SET revoked_at = COALESCE(revoked_at, now()) WHERE family_id = $1',
    [familyId]
  );
}
