import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildSearchApp } from '../../services/search/src/app.js';
import { buildStorageApp } from '../../services/storage/src/app.js';

describe('Search Engine (BM25/Trie/Fuzzy) & CAS Multipart Storage', () => {
  it('ranks BM25 matches, tolerates typos, filters by tenant/facets, and autocompletes', async () => {
    const { app } = buildSearchApp();
    await app.inject({
      method: 'POST',
      url: '/internal/index',
      payload: {
        id: 'p1', tenantId: 't1', title: 'Industrial Thermal Printer',
        description: 'Fast label printing for warehouses', category: 'Electronics', priceCents: 14900,
      },
    });
    await app.inject({
      method: 'POST',
      url: '/internal/index',
      payload: {
        id: 'p2', tenantId: 't2', title: 'Industrial Thermal Printer Secret',
        description: 'Other tenant', category: 'Electronics', priceCents: 14900,
      },
    });

    const exact = await app.inject({ method: 'GET', url: '/api/v1/search?tenantId=t1&q=thermal+printer' });
    expect(exact.json().items.map((x: { id: string }) => x.id)).toEqual(['p1']);

    const fuzzy = await app.inject({ method: 'GET', url: '/api/v1/search?tenantId=t1&q=thrmal+printr' });
    expect(fuzzy.json().items[0].id).toBe('p1');

    const auto = await app.inject({ method: 'GET', url: '/api/v1/search/autocomplete?prefix=indus' });
    expect(auto.json().suggestions).toContain('industrial thermal printer');
    await app.close();
  });

  it('supports resumable chunked uploads, SHA-256 deduplication, and TTL expiry purge', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'nexus-cas-'));
    try {
      const { app, store } = buildStorageApp(dir);
      const init = await app.inject({
        method: 'POST',
        url: '/api/v1/uploads/init',
        payload: { tenantId: 't1', filename: 'invoice.txt', contentType: 'text/plain', totalChunks: 2 },
      });
      const { uploadId } = init.json();

      await app.inject({
        method: 'PUT',
        url: `/api/v1/uploads/${uploadId}/chunk/1`,
        payload: { tenantId: 't1', dataBase64: Buffer.from('-WORLD').toString('base64') },
      });
      const st = await app.inject({ method: 'GET', url: `/api/v1/uploads/${uploadId}/status?tenantId=t1` });
      expect(st.json().receivedChunks).toEqual([1]);

      await app.inject({
        method: 'PUT',
        url: `/api/v1/uploads/${uploadId}/chunk/0`,
        payload: { tenantId: 't1', dataBase64: Buffer.from('HELLO').toString('base64') },
      });
      const done = await app.inject({
        method: 'POST',
        url: `/api/v1/uploads/${uploadId}/complete`,
        payload: { tenantId: 't1' },
      });
      const obj1 = done.json().object;
      expect(obj1.deduplicated).toBe(false);

      // Identical content deduplicates blob on disk
      const obj2 = store.putBuffer('t1', 'copy.txt', 'text/plain', Buffer.from('HELLO-WORLD'), 1);
      expect(obj2.sha256).toBe(obj1.sha256);
      expect(obj2.deduplicated).toBe(true);

      const fetched = await app.inject({ method: 'GET', url: `/api/v1/objects/${obj1.objectId}?tenantId=t1` });
      expect(Buffer.from(fetched.json().dataBase64, 'base64').toString()).toBe('HELLO-WORLD');

      // Cross-tenant object fetch blocked
      const other = await app.inject({ method: 'GET', url: `/api/v1/objects/${obj1.objectId}?tenantId=t2` });
      expect(other.statusCode).toBe(404);

      expect(store.purgeExpired(Date.now() + 1000)).toBe(1);
      await app.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
