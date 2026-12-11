import dgram from 'node:dgram';
import net from 'node:net';

export async function runTcpEchoRoundtrip(payload: string): Promise<{ echoed: string; rttMs: number }> {
  const server = net.createServer((sock) => {
    sock.on('data', (chunk) => sock.write(chunk));
  });
  await new Promise<void>((res) => server.listen(0, '127.0.0.1', res));
  const { port } = server.address() as net.AddressInfo;

  try {
    const t0 = performance.now();
    const echoed = await new Promise<string>((resolve, reject) => {
      const client = net.createConnection({ port, host: '127.0.0.1' }, () => client.write(payload));
      client.on('data', (d) => {
        client.end();
        resolve(d.toString());
      });
      client.on('error', reject);
    });
    return { echoed, rttMs: Number((performance.now() - t0).toFixed(2)) };
  } finally {
    await new Promise<void>((res) => server.close(() => res()));
  }
}

export async function runUdpEchoRoundtrip(payload: string): Promise<{ echoed: string; rttMs: number }> {
  const server = dgram.createSocket('udp4');
  server.on('message', (msg, rinfo) => {
    server.send(msg, rinfo.port, rinfo.address);
  });
  await new Promise<void>((res) => server.bind(0, '127.0.0.1', res));
  const { port } = server.address();

  try {
    const client = dgram.createSocket('udp4');
    const t0 = performance.now();
    const echoed = await new Promise<string>((resolve, reject) => {
      client.on('message', (msg) => {
        client.close();
        resolve(msg.toString());
      });
      client.on('error', reject);
      client.send(Buffer.from(payload), port, '127.0.0.1');
    });
    return { echoed, rttMs: Number((performance.now() - t0).toFixed(2)) };
  } finally {
    await new Promise<void>((res) => server.close(() => res()));
  }
}
