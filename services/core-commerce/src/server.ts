import { logJson } from '@nexus/observability';
import { buildCoreApp } from './app.js';
import { loadConfig } from './config.js';

const cfg = loadConfig();
const { app } = buildCoreApp(cfg);

await app.listen({ port: cfg.port, host: '127.0.0.1' });
logJson('info', 'core-commerce', 'listening', { url: `http://127.0.0.1:${cfg.port}` });
