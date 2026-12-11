import Fastify from 'fastify';
import { WebSocketServer, type WebSocket } from 'ws';

export function buildNotificationWsApp() {
  const app = Fastify({ logger: false });
  const rooms = new Map<string, Set<WebSocket>>();
  const sseClients = new Map<string, Set<(chunk: string) => void>>();
  const wss = new WebSocketServer({ noServer: true });

  app.server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const room = url.searchParams.get('room') ?? 'global';
    wss.handleUpgrade(req, socket, head, (ws) => {
      let set = rooms.get(room);
      if (!set) {
        set = new Set();
        rooms.set(room, set);
      }
      set.add(ws);
      ws.send(JSON.stringify({ type: 'PRESENCE_JOINED', room, activePeers: set.size }));

      ws.on('message', (raw) => {
        const msg = raw.toString();
        for (const peer of set!) {
          if (peer.readyState === 1) peer.send(JSON.stringify({ type: 'ROOM_MESSAGE', room, data: msg }));
        }
      });

      ws.on('close', () => {
        set?.delete(ws);
      });
    });
  });

  app.get('/health', async () => ({
    status: 'ok',
    service: 'notification-ws',
    activeRooms: rooms.size,
  }));

  app.get('/api/v1/stream', async (req, reply) => {
    const { tenantId = 'default' } = req.query as { tenantId?: string };
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });
    const send = (chunk: string) => reply.raw.write(`data: ${chunk}\n\n`);
    let set = sseClients.get(tenantId);
    if (!set) {
      set = new Set();
      sseClients.set(tenantId, set);
    }
    set.add(send);
    send(JSON.stringify({ type: 'SSE_CONNECTED', tenantId }));
    req.raw.on('close', () => set?.delete(send));
    return reply;
  });

  app.post('/internal/broadcast', async (req) => {
    const body = req.body as { room: string; tenantId?: string; payload: unknown };
    const msg = JSON.stringify({ type: 'EVENT_PUSH', room: body.room, payload: body.payload });
    let wsSent = 0;
    for (const peer of rooms.get(body.room) ?? []) {
      if (peer.readyState === 1) {
        peer.send(msg);
        wsSent += 1;
      }
    }
    let sseSent = 0;
    for (const fn of sseClients.get(body.tenantId ?? 'default') ?? []) {
      fn(msg);
      sseSent += 1;
    }
    return { wsSent, sseSent };
  });

  return { app, wss };
}
