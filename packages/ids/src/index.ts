import { randomBytes } from 'node:crypto';

const EPOCH = 1704067200000n; // 2024-01-01T00:00:00Z

export class SnowflakeGenerator {
  private lastTs = -1n;
  private seq = 0n;
  private readonly nodeId: bigint;

  constructor(nodeId: number) {
    if (nodeId < 0 || nodeId > 1023) throw new Error('nodeId must be 0..1023');
    this.nodeId = BigInt(nodeId);
  }

  nextId(nowMs = BigInt(Date.now())): string {
    let ts = nowMs - EPOCH;
    if (ts === this.lastTs) {
      this.seq = (this.seq + 1n) & 4095n;
      if (this.seq === 0n) {
        while (ts <= this.lastTs) ts = BigInt(Date.now()) - EPOCH;
      }
    } else {
      this.seq = 0n;
    }
    this.lastTs = ts;
    const id = (ts << 22n) | (this.nodeId << 12n) | this.seq;
    return id.toString();
  }
}

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export function ulid(nowMs = Date.now()): string {
  let t = nowMs;
  let timePart = '';
  for (let i = 0; i < 10; i += 1) {
    timePart = CROCKFORD[t % 32]! + timePart;
    t = Math.floor(t / 32);
  }
  const rnd = randomBytes(10);
  let randPart = '';
  for (let i = 0; i < 16; i += 1) {
    randPart += CROCKFORD[rnd[i % 10]! % 32]!;
  }
  return timePart + randPart;
}
