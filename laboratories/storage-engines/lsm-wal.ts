import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

function crc32Hex(text: string): string {
  return createHash('sha256').update(text).digest('hex').slice(0, 8);
}

export class BloomFilter {
  private bits: Uint8Array;

  constructor(private readonly sizeBits = 256, private readonly k = 3) {
    this.bits = new Uint8Array(sizeBits);
  }

  private positions(key: string): number[] {
    const res: number[] = [];
    for (let i = 0; i < this.k; i += 1) {
      const h = createHash('sha256').update(`${i}:${key}`).digest().readUInt32BE(0);
      res.push(h % this.sizeBits);
    }
    return res;
  }

  add(key: string): void {
    for (const pos of this.positions(key)) this.bits[pos] = 1;
  }

  mightContain(key: string): boolean {
    return this.positions(key).every((pos) => this.bits[pos] === 1);
  }
}

export class LsmStorageEngine {
  private memtable = new Map<string, string | null>();
  public sstables: Array<{ filter: BloomFilter; entries: Array<[string, string | null]> }> = [];
  private walPath: string;

  constructor(private readonly dir: string, private readonly memLimit = 4) {
    mkdirSync(dir, { recursive: true });
    this.walPath = join(dir, 'wal.log');
    this.recoverFromWal();
  }

  put(key: string, value: string): void {
    this.appendWal('PUT', key, value);
    this.memtable.set(key, value);
    if (this.memtable.size >= this.memLimit) this.flush();
  }

  del(key: string): void {
    this.appendWal('DEL', key, '');
    this.memtable.set(key, null);
  }

  get(key: string): string | null {
    if (this.memtable.has(key)) return this.memtable.get(key) ?? null;
    for (let i = this.sstables.length - 1; i >= 0; i -= 1) {
      const sst = this.sstables[i]!;
      if (!sst.filter.mightContain(key)) continue;
      const found = sst.entries.find(([k]) => k === key);
      if (found) return found[1];
    }
    return null;
  }

  flush(): void {
    if (this.memtable.size === 0) return;
    const sorted = [...this.memtable.entries()].sort(([a], [b]) => a.localeCompare(b));
    const filter = new BloomFilter();
    for (const [k] of sorted) filter.add(k);
    this.sstables.push({ filter, entries: sorted });
    this.memtable.clear();
    writeFileSync(this.walPath, '');
  }

  compact(): void {
    if (this.sstables.length <= 1) return;
    const merged = new Map<string, string | null>();
    for (const sst of this.sstables) {
      for (const [k, v] of sst.entries) merged.set(k, v);
    }
    const clean = [...merged.entries()].filter(([, v]) => v !== null).sort(([a], [b]) => a.localeCompare(b));
    const filter = new BloomFilter();
    for (const [k] of clean) filter.add(k);
    this.sstables = [{ filter, entries: clean }];
  }

  private appendWal(op: string, key: string, val: string): void {
    const payload = JSON.stringify({ op, key, val });
    appendFileSync(this.walPath, `${crc32Hex(payload)}|${payload}\n`);
  }

  private recoverFromWal(): void {
    if (!existsSync(this.walPath)) return;
    const lines = readFileSync(this.walPath, 'utf8').split('\n').filter(Boolean);
    for (const line of lines) {
      const sep = line.indexOf('|');
      if (sep <= 0) continue;
      const sig = line.slice(0, sep);
      const payload = line.slice(sep + 1);
      if (crc32Hex(payload) !== sig) throw new Error('WAL_CHECKSUM_CORRUPTION');
      const rec = JSON.parse(payload) as { op: string; key: string; val: string };
      this.memtable.set(rec.key, rec.op === 'DEL' ? null : rec.val);
    }
  }
}

export function merkleDiffKeys(a: Map<string, string>, b: Map<string, string>): string[] {
  const keys = new Set([...a.keys(), ...b.keys()]);
  const diffs: string[] = [];
  for (const k of [...keys].sort()) {
    if (crc32Hex(a.get(k) ?? '') !== crc32Hex(b.get(k) ?? '')) diffs.push(k);
  }
  return diffs;
}
