import { randomBytes, randomUUID } from 'node:crypto';
import { withTenantTx, withTx } from '@nexus/db';
import { ConflictError, NotFoundError, UnauthorizedError, type UserRole } from '@nexus/shared-types';
import type { Pool, PoolClient } from 'pg';
import type { AppConfig } from '../../../config.js';
import { insertAuditLog } from '../../audit/index.js';
import * as repo from '../repositories/identity.repo.js';
import { hashPassword, sha256Hex, verifyPassword } from './crypto.js';
import { signAccessToken } from './jwt.js';

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  user: { id: string; tenantId: string; email: string; role: UserRole; fullName: string };
}

async function issueTokenPair(
  client: PoolClient,
  user: repo.UserRow,
  familyId: string,
  cfg: AppConfig
): Promise<AuthTokens & { sessionId: string }> {
  const rawRefresh = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + cfg.refreshTtlSeconds * 1000);
  const sessionId = await repo.insertRefreshSession(
    client, user.tenant_id, user.id, familyId, sha256Hex(rawRefresh), expiresAt
  );
  const accessToken = signAccessToken(
    { userId: user.id, tenantId: user.tenant_id, role: user.role, email: user.email, sessionId },
    cfg.jwtSecret,
    cfg.accessTtlSeconds
  );
  return {
    sessionId,
    accessToken,
    refreshToken: `${user.tenant_id}.${rawRefresh}`,
    user: { id: user.id, tenantId: user.tenant_id, email: user.email, role: user.role, fullName: user.full_name },
  };
}

export async function registerUser(
  pool: Pool,
  cfg: AppConfig,
  input: { tenantSlug: string; email: string; password: string; fullName: string; role: UserRole },
  correlationId: string
): Promise<AuthTokens> {
  const tenant = await withTx(pool, (c) => repo.findTenantBySlug(c, input.tenantSlug));
  if (!tenant) throw new NotFoundError('Tenant');

  try {
    return await withTenantTx(pool, tenant.id, async (client) => {
      const user = await repo.insertUser(
        client, tenant.id, input.email, hashPassword(input.password), input.role, input.fullName
      );
      await insertAuditLog(client, {
        tenantId: tenant.id, actorId: user.id, action: 'USER_REGISTERED',
        resourceType: 'user', resourceId: user.id, correlationId, metadata: { role: input.role },
      });
      return issueTokenPair(client, user, randomUUID(), cfg);
    });
  } catch (err: unknown) {
    if ((err as { code?: string })?.code === '23505') {
      throw new ConflictError('EMAIL_EXISTS', 'Account already exists for this tenant');
    }
    throw err;
  }
}

export async function loginUser(
  pool: Pool,
  cfg: AppConfig,
  input: { tenantSlug: string; email: string; password: string },
  correlationId: string
): Promise<AuthTokens> {
  const tenant = await withTx(pool, (c) => repo.findTenantBySlug(c, input.tenantSlug));
  if (!tenant) throw new UnauthorizedError('Invalid credentials');

  return withTenantTx(pool, tenant.id, async (client) => {
    const user = await repo.findUserByEmail(client, input.email);
    if (!user || !verifyPassword(input.password, user.password_hash)) {
      throw new UnauthorizedError('Invalid credentials');
    }
    await insertAuditLog(client, {
      tenantId: tenant.id, actorId: user.id, action: 'USER_LOGIN',
      resourceType: 'user', resourceId: user.id, correlationId,
    });
    return issueTokenPair(client, user, randomUUID(), cfg);
  });
}

export async function rotateRefreshToken(
  pool: Pool,
  cfg: AppConfig,
  compoundToken: string
): Promise<AuthTokens> {
  const [tenantId, rawToken] = compoundToken.split('.');
  if (!tenantId || !rawToken) throw new UnauthorizedError('Invalid refresh token');

  const outcome = await withTenantTx(pool, tenantId, async (client) => {
    const session = await repo.findSessionByTokenHash(client, sha256Hex(rawToken));
    if (!session) throw new UnauthorizedError('Refresh session not found');
    if (session.revoked_at) {
      await repo.revokeSessionFamily(client, session.family_id);
      return { reuseDetected: true as const };
    }
    if (session.expires_at.getTime() <= Date.now()) {
      throw new UnauthorizedError('Refresh token expired');
    }
    const user = await repo.findUserById(client, session.user_id);
    if (!user) throw new UnauthorizedError('User not found');
    const next = await issueTokenPair(client, user, session.family_id, cfg);
    await repo.markSessionRotated(client, session.id, next.sessionId);
    return { reuseDetected: false as const, tokens: next };
  });

  if (outcome.reuseDetected) {
    throw new UnauthorizedError('Refresh token reuse detected; session family revoked');
  }
  return outcome.tokens;
}
