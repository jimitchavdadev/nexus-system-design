import { logJson } from '@nexus/observability';
import { buildNotificationWsApp } from './app.js';

const port = Number(process.env.NOTIFICATION_WS_PORT ?? 8106);
const { app } = buildNotificationWsApp();

await app.listen({ port, host: '127.0.0.1' });
logJson('info', 'notification-ws', 'listening', { url: `http://127.0.0.1:${port}` });
