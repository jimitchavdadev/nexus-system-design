import { logJson } from '@nexus/observability';
import { buildStorageApp } from './app.js';

const port = Number(process.env.STORAGE_PORT ?? 8109);
const { app } = buildStorageApp();

await app.listen({ port, host: '127.0.0.1' });
logJson('info', 'storage', 'listening', { url: `http://127.0.0.1:${port}` });
