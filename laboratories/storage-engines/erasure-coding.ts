export function encodeXorParity(shards: Buffer[]): Buffer {
  const len = Math.max(...shards.map((s) => s.length));
  const parity = Buffer.alloc(len);
  for (const shard of shards) {
    for (let i = 0; i < shard.length; i += 1) {
      parity[i] = parity[i]! ^ shard[i]!;
    }
  }
  return parity;
}

export function reconstructMissingShard(
  availableShards: Array<Buffer | null>,
  parity: Buffer
): Buffer {
  const missingIdx = availableShards.findIndex((s) => s === null);
  if (missingIdx === -1) throw new Error('NO_MISSING_SHARD');
  const recovered = Buffer.from(parity);
  for (let i = 0; i < availableShards.length; i += 1) {
    if (i === missingIdx) continue;
    const s = availableShards[i];
    if (!s) throw new Error('MORE_THAN_ONE_SHARD_MISSING');
    for (let j = 0; j < s.length; j += 1) {
      recovered[j] = recovered[j]! ^ s[j]!;
    }
  }
  return recovered;
}
