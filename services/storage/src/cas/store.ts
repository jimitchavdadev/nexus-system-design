import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export interface StoredObjectMeta {
  objectId: string;
  tenantId: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
  sha256: string;
  deduplicated: boolean;
  expiresAt: number | null;
  createdAt: number;
}

export class CasObjectStore {
  private objects = new Map<string, StoredObjectMeta>();
  private refCounts = new Map<string, number>();

  constructor(private readonly rootDir: string) {
    mkdirSync(join(rootDir, 'blobs'), { recursive: true });
    mkdirSync(join(rootDir, 'staging'), { recursive: true });
  }

  putBuffer(
    tenantId: string,
    filename: string,
    contentType: string,
    buf: Buffer,
    ttlMs?: number
  ): StoredObjectMeta {
    const sha256 = createHash('sha256').update(buf).digest('hex');
    const blobDir = join(this.rootDir, 'blobs', sha256.slice(0, 2));
    const blobPath = join(blobDir, sha256);
    const deduplicated = existsSync(blobPath);

    if (!deduplicated) {
      mkdirSync(blobDir, { recursive: true });
      writeFileSync(blobPath, buf);
    }

    this.refCounts.set(sha256, (this.refCounts.get(sha256) ?? 0) + 1);
    const meta: StoredObjectMeta = {
      objectId: randomUUID(),
      tenantId,
      filename,
      contentType,
      sizeBytes: buf.length,
      sha256,
      deduplicated,
      expiresAt: ttlMs ? Date.now() + ttlMs : null,
      createdAt: Date.now(),
    };
    this.objects.set(meta.objectId, meta);
    return meta;
  }

  getBuffer(tenantId: string, objectId: string): { meta: StoredObjectMeta; data: Buffer } | null {
    const meta = this.objects.get(objectId);
    if (!meta || meta.tenantId !== tenantId) return null;
    if (meta.expiresAt && meta.expiresAt <= Date.now()) return null;
    const blobPath = join(this.rootDir, 'blobs', meta.sha256.slice(0, 2), meta.sha256);
    return { meta, data: readFileSync(blobPath) };
  }

  purgeExpired(now = Date.now()): number {
    let purged = 0;
    for (const [id, meta] of this.objects) {
      if (meta.expiresAt && meta.expiresAt <= now) {
        this.objects.delete(id);
        const nextRef = (this.refCounts.get(meta.sha256) ?? 1) - 1;
        if (nextRef <= 0) {
          this.refCounts.delete(meta.sha256);
          const blobPath = join(this.rootDir, 'blobs', meta.sha256.slice(0, 2), meta.sha256);
          if (existsSync(blobPath)) unlinkSync(blobPath);
        } else {
          this.refCounts.set(meta.sha256, nextRef);
        }
        purged += 1;
      }
    }
    return purged;
  }
}
