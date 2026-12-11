import { createHmac, timingSafeEqual } from 'node:crypto';
import { UnauthorizedError, type AuthContext } from '@nexus/shared-types';

interface JwtPayload extends AuthContext {
  iat: number;
  exp: number;
}

function b64UrlEncode(data: string | Buffer): string {
  return Buffer.from(data).toString('base64url');
}

export function signAccessToken(
  claims: AuthContext,
  secret: string,
  ttlSeconds: number
): string {
  const now = Math.floor(Date.now() / 1000);
  const header = b64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = b64UrlEncode(JSON.stringify({ ...claims, iat: now, exp: now + ttlSeconds }));
  const signingInput = `${header}.${payload}`;
  const sig = createHmac('sha256', secret).update(signingInput).digest('base64url');
  return `${signingInput}.${sig}`;
}

export function verifyAccessToken(token: string, secret: string): AuthContext {
  const parts = token.split('.');
  if (parts.length !== 3) throw new UnauthorizedError('Malformed token');
  const [headerB64, payloadB64, sigB64] = parts as [string, string, string];
  const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8')) as { alg?: string };
  if (header.alg !== 'HS256') throw new UnauthorizedError('Unsupported JWT algorithm');

  const expectedSig = createHmac('sha256', secret)
    .update(`${headerB64}.${payloadB64}`)
    .digest('base64url');
  const a = Buffer.from(sigB64);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    throw new UnauthorizedError('Invalid token signature');
  }
  const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as JwtPayload;
  if (payload.exp <= Math.floor(Date.now() / 1000)) {
    throw new UnauthorizedError('Token expired');
  }
  return {
    userId: payload.userId,
    tenantId: payload.tenantId,
    role: payload.role,
    email: payload.email,
    sessionId: payload.sessionId,
  };
}
