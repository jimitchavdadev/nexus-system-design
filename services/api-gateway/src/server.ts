import { logJson } from '@nexus/observability';
import { buildGatewayApp } from './app.js';

const port = Number(process.env.GATEWAY_PORT ?? 8100);
const { app } = buildGatewayApp();

await app.listen({ port, host: '127.0.0.1' });
logJson('info', 'api-gateway', 'listening', { url: `http://127.0.0.1:${port}` });
