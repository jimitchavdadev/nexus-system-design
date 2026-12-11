export function mapReduce<T, K extends string, V, R>(
  items: T[],
  mapper: (item: T) => Array<[K, V]>,
  reducer: (key: K, values: V[]) => R
): Record<K, R> {
  const grouped = new Map<K, V[]>();
  for (const item of items) {
    for (const [k, v] of mapper(item)) {
      if (!grouped.has(k)) grouped.set(k, []);
      grouped.get(k)!.push(v);
    }
  }
  const out = {} as Record<K, R>;
  for (const [k, vals] of grouped) out[k] = reducer(k, vals);
  return out;
}

export function validateQuality<T extends Record<string, unknown>>(
  rows: T[],
  requiredFields: Array<keyof T>
): { valid: number; invalid: number } {
  let valid = 0;
  let invalid = 0;
  for (const r of rows) {
    const ok = requiredFields.every((f) => r[f] !== undefined && r[f] !== null && r[f] !== '');
    if (ok) valid += 1;
    else invalid += 1;
  }
  return { valid, invalid };
}

export class SchemaRegistry {
  private schemas = new Map<string, Map<number, string[]>>();

  register(topic: string, version: number, requiredFields: string[]): { compatible: boolean } {
    if (!this.schemas.has(topic)) this.schemas.set(topic, new Map());
    const versions = this.schemas.get(topic)!;
    const prev = versions.get(version - 1);
    const compatible = !prev || prev.every((f) => requiredFields.includes(f));
    versions.set(version, requiredFields);
    return { compatible };
  }

  getLineage() {
    return [
      { source: 'postgres.orders', transform: 'outbox_cdc -> redpanda', sink: 'analytics.tumbling_windows' },
      { source: 'postgres.inventory_items', transform: 'stock_velocity_batch', sink: 'intelligence.stockout_risk' },
    ];
  }
}
