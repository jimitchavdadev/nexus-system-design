export interface RagChunk {
  id: string;
  tenantId: string;
  allowedRoles: string[];
  title: string;
  text: string;
  vec: number[];
}

function embedText(text: string, dims = 64): number[] {
  const vec = new Array<number>(dims).fill(0);
  const words = text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
  for (const w of words) {
    let h = 2166136261;
    for (let i = 0; i < w.length; i += 1) {
      h ^= w.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    const idx = Math.abs(h) % dims;
    vec[idx] = (vec[idx] ?? 0) + 1;
  }
  return vec;
}

function cosine(a: number[], b: number[]): number {
  let dot = 0;
  let ma = 0;
  let mb = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i]! * b[i]!;
    ma += a[i]! * a[i]!;
    mb += b[i]! * b[i]!;
  }
  return ma === 0 || mb === 0 ? 0 : dot / (Math.sqrt(ma) * Math.sqrt(mb));
}

export class LocalVectorRag {
  private chunks: RagChunk[] = [];

  upsert(chunk: Omit<RagChunk, 'vec'>): void {
    this.chunks = this.chunks.filter((c) => c.id !== chunk.id);
    this.chunks.push({ ...chunk, vec: embedText(`${chunk.title} ${chunk.text}`) });
  }

  retrieve(tenantId: string, role: string, query: string, topK = 3) {
    const qVec = embedText(query);
    return this.chunks
      .filter((c) => c.tenantId === tenantId && c.allowedRoles.includes(role))
      .map((c) => ({ chunk: c, score: Number(cosine(qVec, c.vec).toFixed(4)) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, topK);
  }
}
