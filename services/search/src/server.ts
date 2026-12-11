import { logJson } from '@nexus/observability';
import { buildSearchApp } from './app.js';

const port = Number(process.env.SEARCH_PORT ?? 8105);
const { app } = buildSearchApp();

await app.listen({ port, host: '127.0.0.1' });
logJson('info', 'search', 'listening', { url: `http://127.0.0.1:${port}` });
