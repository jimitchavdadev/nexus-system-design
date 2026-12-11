import { argon2Sync, createHash, randomBytes, timingSafeEqual } from 'node:crypto';

const MEMORY_KIB = 16_384;
const PASSES = 2;
const PARALLELISM = 1;
const TAG_LENGTH = 32;

export function hashPassword(password: string): string {
  const nonce = randomBytes(16);
  const derived = argon2Sync('argon2id', {
    message: password,
    nonce,
    parallelism: PARALLELISM,
    memory: MEMORY_KIB,
    passes: PASSES,
    tagLength: TAG_LENGTH,
  });
  return `argon2id$${MEMORY_KIB}$${PASSES}$${PARALLELISM}$${nonce.toString('hex')}$${derived.toString('hex')}`;
}

export function verifyPassword(password: string, encoded: string): boolean {
  const parts = encoded.split('$');
  if (parts.length !== 6 || parts[0] !== 'argon2id') return false;
  const [, memStr, passStr, parStr, nonceHex, hashHex] = parts;
  if (!nonceHex || !hashHex) return false;
  const derived = argon2Sync('argon2id', {
    message: password,
    nonce: Buffer.from(nonceHex, 'hex'),
    parallelism: Number(parStr),
    memory: Number(memStr),
    passes: Number(passStr),
    tagLength: TAG_LENGTH,
  });
  const expected = Buffer.from(hashHex, 'hex');
  return derived.length === expected.length && timingSafeEqual(derived, expected);
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}
