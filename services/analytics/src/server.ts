import { logJson } from '@nexus/observability';
import { buildAnalyticsApp } from './app.js';

const port = Number(process.env.ANALYTICS_PORT ?? 8107);
const { app } = buildAnalyticsApp();

await app.listen({ port, host: '127.0.0.1' });
logJson('info', 'analytics', 'listening', { url: `http://127.0.0.1:${port}` });
