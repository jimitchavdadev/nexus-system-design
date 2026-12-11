import { logJson } from '@nexus/observability';
import { buildIntelligenceApp } from './app.js';

const port = Number(process.env.INTELLIGENCE_PORT ?? 8110);
const { app } = buildIntelligenceApp();

await app.listen({ port, host: '127.0.0.1' });
logJson('info', 'intelligence', 'listening', { url: `http://127.0.0.1:${port}` });
