import { randomUUID } from 'node:crypto';
import type { CasObjectStore, StoredObjectMeta } from './store.js';

interface UploadSession {
  uploadId: string;
  tenantId: string;
  filename: string;
  contentType: string;
  totalChunks: number;
  chunks: Map<number, Buffer>;
}

export class MultipartUploadManager {
  private sessions = new Map<string, UploadSession>();

  constructor(private readonly store: CasObjectStore) {}

  init(tenantId: string, filename: string, contentType: string, totalChunks: number): string {
    const uploadId = randomUUID();
    this.sessions.set(uploadId, {
      uploadId,
      tenantId,
      filename,
      contentType,
      totalChunks,
      chunks: new Map(),
    });
    return uploadId;
  }

  putChunk(tenantId: string, uploadId: string, chunkIndex: number, data: Buffer): number[] {
    const s = this.sessions.get(uploadId);
    if (!s || s.tenantId !== tenantId) throw new Error('Upload session not found');
    if (chunkIndex < 0 || chunkIndex >= s.totalChunks) throw new Error('Invalid chunk index');
    s.chunks.set(chunkIndex, data);
    return [...s.chunks.keys()].sort((a, b) => a - b);
  }

  status(tenantId: string, uploadId: string): { receivedChunks: number[]; totalChunks: number } {
    const s = this.sessions.get(uploadId);
    if (!s || s.tenantId !== tenantId) throw new Error('Upload session not found');
    return {
      receivedChunks: [...s.chunks.keys()].sort((a, b) => a - b),
      totalChunks: s.totalChunks,
    };
  }

  complete(tenantId: string, uploadId: string): StoredObjectMeta {
    const s = this.sessions.get(uploadId);
    if (!s || s.tenantId !== tenantId) throw new Error('Upload session not found');
    if (s.chunks.size !== s.totalChunks) {
      throw new Error(`Missing chunks (${s.chunks.size}/${s.totalChunks})`);
    }
    const ordered: Buffer[] = [];
    for (let i = 0; i < s.totalChunks; i += 1) ordered.push(s.chunks.get(i)!);
    this.sessions.delete(uploadId);
    return this.store.putBuffer(s.tenantId, s.filename, s.contentType, Buffer.concat(ordered));
  }
}
