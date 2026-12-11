export function ipToUint32(ip: string): number {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    throw new Error(`Invalid IPv4: ${ip}`);
  }
  return (((parts[0]! << 24) | (parts[1]! << 16) | (parts[2]! << 8) | parts[3]!) >>> 0);
}

export function cidrContains(cidr: string, ip: string): boolean {
  const [netStr, prefixStr] = cidr.split('/');
  const prefix = Number(prefixStr);
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  return (ipToUint32(netStr!) & mask) === (ipToUint32(ip) & mask);
}

export class LocalDnsResolver {
  private records = new Map<string, { ip: string; ttlMs: number }>();
  private cache = new Map<string, { ip: string; expiresAt: number }>();
  public originLookups = 0;

  register(hostname: string, ip: string, ttlMs = 30_000): void {
    this.records.set(hostname, { ip, ttlMs });
  }

  resolve(hostname: string, now = Date.now()): string | null {
    const cached = this.cache.get(hostname);
    if (cached && cached.expiresAt > now) return cached.ip;
    const rec = this.records.get(hostname);
    if (!rec) return null;
    this.originLookups += 1;
    this.cache.set(hostname, { ip: rec.ip, expiresAt: now + rec.ttlMs });
    return rec.ip;
  }
}

export interface FirewallRule {
  action: 'ALLOW' | 'DENY';
  srcCidr: string;
  dstPort: number;
  protocol: 'TCP' | 'UDP';
}

export function evaluateFirewall(
  rules: FirewallRule[],
  pkt: { srcIp: string; dstPort: number; protocol: 'TCP' | 'UDP' }
): 'ALLOW' | 'DENY' {
  for (const r of rules) {
    if (r.protocol === pkt.protocol && r.dstPort === pkt.dstPort && cidrContains(r.srcCidr, pkt.srcIp)) {
      return r.action;
    }
  }
  return 'DENY';
}

export function estimateMonthlyCloudEquivalentUsd(opts: {
  rps: number;
  storageGb: number;
  egressGb: number;
}) {
  const compute = Math.max(1, Math.ceil(opts.rps / 150)) * 35;
  const db = 45 + opts.storageGb * 0.12;
  const bandwidth = Math.max(0, opts.egressGb - 100) * 0.09;
  return {
    computeUsd: compute,
    dbUsd: Number(db.toFixed(2)),
    bandwidthUsd: Number(bandwidth.toFixed(2)),
    totalMonthlyUsd: Number((compute + db + bandwidth).toFixed(2)),
    localActualUsd: 0,
  };
}
