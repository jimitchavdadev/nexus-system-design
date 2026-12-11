import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export function laplaceNoise(sensitivity: number, epsilon: number, u = Math.random() - 0.5): number {
  const scale = sensitivity / epsilon;
  const clamped = Math.max(-0.499999, Math.min(0.499999, u));
  return -scale * Math.sign(clamped) * Math.log(1 - 2 * Math.abs(clamped));
}

export function privateCount(trueCount: number, epsilon = 1.0, u?: number): number {
  return Math.max(0, Math.round(trueCount + laplaceNoise(1, epsilon, u)));
}

export class PiiTokenVault {
  private key: Buffer;
  private tokens = new Map<string, string>();

  constructor(secret = 'nexus-local-vault-key-32-bytes!!') {
    this.key = createHash('sha256').update(secret).digest();
  }

  tokenize(pii: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const enc = Buffer.concat([cipher.update(pii, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    const token = `tok_${createHash('sha256').update(pii).digest('hex').slice(0, 16)}`;
    this.tokens.set(token, `${iv.toString('hex')}.${tag.toString('hex')}.${enc.toString('hex')}`);
    return token;
  }

  detokenize(token: string): string | null {
    const packed = this.tokens.get(token);
    if (!packed) return null;
    const [ivHex, tagHex, encHex] = packed.split('.');
    const decipher = createDecipheriv('aes-256-gcm', this.key, Buffer.from(ivHex!, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex!, 'hex'));
    return decipher.update(Buffer.from(encHex!, 'hex')).toString('utf8') + decipher.final('utf8');
  }
}

export class SecretRotationManager {
  private versions = new Map<number, string>();
  public activeVersion = 1;

  constructor(initialSecret: string) {
    this.versions.set(1, initialSecret);
  }

  rotate(newSecret: string): number {
    this.activeVersion += 1;
    this.versions.set(this.activeVersion, newSecret);
    if (this.versions.size > 2) {
      const oldest = Math.min(...this.versions.keys());
      this.versions.delete(oldest);
    }
    return this.activeVersion;
  }

  verifyAnyValid(candidate: string): boolean {
    return [...this.versions.values()].includes(candidate);
  }
}

export function generateLocalSbom(rootDir = process.cwd()) {
  const pkg = JSON.parse(readFileSync(resolve(rootDir, 'package.json'), 'utf8')) as {
    name: string;
    version: string;
    devDependencies?: Record<string, string>;
  };
  return {
    bomFormat: 'CycloneDX',
    specVersion: '1.5',
    component: { name: pkg.name, version: pkg.version },
    dependencies: Object.entries(pkg.devDependencies ?? {}).map(([name, version]) => ({ name, version })),
  };
}
