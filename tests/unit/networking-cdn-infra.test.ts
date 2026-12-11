import { describe, expect, it } from 'vitest';
import { LocalCdnSimulator } from '../../laboratories/cdn-edge/cdn-simulator.js';
import {
  LocalDnsResolver,
  cidrContains,
  estimateMonthlyCloudEquivalentUsd,
  evaluateFirewall,
} from '../../laboratories/networking/cidr-dns-firewall.js';
import { runTcpEchoRoundtrip, runUdpEchoRoundtrip } from '../../laboratories/networking/tcp-udp-lab.js';

describe('Phase 5 Networking, Firewall, DNS, TCP/UDP & CDN Edge Simulator', () => {
  it('evaluates CIDR subnets, TTL-cached local DNS, stateful firewall rules & FinOps estimates', () => {
    expect(cidrContains('10.42.10.0/24', '10.42.10.55')).toBe(true);
    expect(cidrContains('10.42.10.0/24', '10.42.20.5')).toBe(false);

    const dns = new LocalDnsResolver();
    dns.register('inventory.nexus.local', '10.42.10.12', 5000);
    expect(dns.resolve('inventory.nexus.local', 1000)).toBe('10.42.10.12');
    expect(dns.resolve('inventory.nexus.local', 2000)).toBe('10.42.10.12');
    expect(dns.originLookups).toBe(1);

    const rules = [
      { action: 'ALLOW' as const, srcCidr: '10.42.10.0/24', dstPort: 5432, protocol: 'TCP' as const },
      { action: 'DENY' as const, srcCidr: '0.0.0.0/0', dstPort: 5432, protocol: 'TCP' as const },
    ];
    expect(evaluateFirewall(rules, { srcIp: '10.42.10.8', dstPort: 5432, protocol: 'TCP' })).toBe('ALLOW');
    expect(evaluateFirewall(rules, { srcIp: '192.168.1.9', dstPort: 5432, protocol: 'TCP' })).toBe('DENY');

    const finops = estimateMonthlyCloudEquivalentUsd({ rps: 300, storageGb: 50, egressGb: 200 });
    expect(finops.localActualUsd).toBe(0);
    expect(finops.totalMonthlyUsd).toBeGreaterThan(100);
  });

  it('executes real localhost TCP and UDP roundtrips', async () => {
    const tcp = await runTcpEchoRoundtrip('nexus-tcp-ping');
    const udp = await runUdpEchoRoundtrip('nexus-udp-ping');
    expect(tcp.echoed).toBe('nexus-tcp-ping');
    expect(udp.echoed).toBe('nexus-udp-ping');
  });

  it('simulates multi-PoP CDN caching, purge invalidation & PoP failover', () => {
    const cdn = new LocalCdnSimulator(['us-east', 'eu-west', 'ap-south']);
    cdn.putOrigin('/sku/1.json', '{"price":14900}', 10_000);

    const r1 = cdn.fetch('ap-south', '/sku/1.json', 100);
    const r2 = cdn.fetch('ap-south', '/sku/1.json', 200);
    expect(r1.cacheStatus).toBe('MISS');
    expect(r2.cacheStatus).toBe('HIT');
    expect(r2.servedBy).toBe('pop-ap-south');

    cdn.purge('/sku/1.json');
    cdn.setPopHealth('ap-south', false);
    const failover = cdn.fetch('ap-south', '/sku/1.json', 300);
    expect(failover.servedBy).not.toBe('pop-ap-south');
    expect(failover.cacheStatus).toBe('MISS');
  });
});
