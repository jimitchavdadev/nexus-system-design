import { resolve } from 'node:path';
import Fastify from 'fastify';
import { MultipartUploadManager } from './cas/multipart.js';
import { CasObjectStore } from './cas/store.js';

export function buildStorageApp(dataDir = resolve(process.cwd(), 'data/uploads')) {
  const app = Fastify({ logger: false });
  const store = new CasObjectStore(dataDir);
  const multipart = new MultipartUploadManager(store);

  app.get('/health', async () => ({ status: 'ok', service: 'storage' }));

  app.post('/api/v1/uploads/init', async (req, reply) => {
    const body = req.body as { tenantId: string; filename: string; contentType: string; totalChunks: number };
    const uploadId = multipart.init(body.tenantId, body.filename, body.contentType, body.totalChunks);
    return reply.status(201).send({ uploadId });
  });

  app.put('/api/v1/uploads/:uploadId/chunk/:index', async (req) => {
    const { uploadId, index } = req.params as { uploadId: string; index: string };
    const body = req.body as { tenantId: string; dataBase64: string };
    const received = multipart.putChunk(
      body.tenantId, uploadId, Number(index), Buffer.from(body.dataBase64, 'base64')
    );
    return { received };
  });

  app.get('/api/v1/uploads/:uploadId/status', async (req) => {
    const { uploadId } = req.params as { uploadId: string };
    const { tenantId } = req.query as { tenantId: string };
    return multipart.status(tenantId, uploadId);
  });

  app.post('/api/v1/uploads/:uploadId/complete', async (req, reply) => {
    const { uploadId } = req.params as { uploadId: string };
    const body = req.body as { tenantId: string };
    const meta = multipart.complete(body.tenantId, uploadId);
    return reply.status(201).send({ object: meta });
  });

  app.get('/api/v1/objects/:objectId', async (req, reply) => {
    const { objectId } = req.params as { objectId: string };
    const { tenantId } = req.query as { tenantId: string };
    const obj = store.getBuffer(tenantId, objectId);
    if (!obj) return reply.status(404).send({ error: 'Object not found or expired' });
    return { meta: obj.meta, dataBase64: obj.data.toString('base64') };
  });

  return { app, store, multipart };
}
