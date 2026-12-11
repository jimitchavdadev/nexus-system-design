import { ForbiddenError, UnauthorizedError, type AuthContext, type UserRole } from '@nexus/shared-types';
import type { FastifyRequest } from 'fastify';
import { verifyAccessToken } from '../modules/identity/index.js';

declare module 'fastify' {
  interface FastifyRequest {
    auth?: AuthContext;
    correlationId: string;
  }
}

export function createAuthGuard(jwtSecret: string, allowedRoles?: readonly UserRole[]) {
  return async (req: FastifyRequest): Promise<void> => {
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) {
      throw new UnauthorizedError('Missing Bearer token');
    }
    const token = header.slice(7);
    const claims = verifyAccessToken(token, jwtSecret);
    req.auth = claims;
    if (allowedRoles && !allowedRoles.includes(claims.role)) {
      throw new ForbiddenError(`Role ${claims.role} cannot access this resource`);
    }
  };
}
