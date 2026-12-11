import { charNgramVector, cosineSimilarity, editDistance } from './fuzzy.js';
import { tokenize } from './tokenizer.js';
import { PrefixTrie } from './trie.js';

export interface SearchDocument {
  id: string;
  tenantId: string;
  title: string;
  description: string;
  category: string;
  priceCents: number;
}

interface IndexedEntry {
  doc: SearchDocument;
  tf: Map<string, number>;
  length: number;
  vec: number[];
}

export class SearchEngine {
  private docs = new Map<string, IndexedEntry>();
  private postings = new Map<string, Set<string>>();
  private trie = new PrefixTrie();
  private totalLength = 0;

  index(doc: SearchDocument): void {
    const existing = this.docs.get(doc.id);
    if (existing) this.remove(doc.id);

    const tokens = tokenize(`${doc.title} ${doc.title} ${doc.category} ${doc.description}`);
    const tf = new Map<string, number>();
    for (const tok of tokens) {
      tf.set(tok, (tf.get(tok) ?? 0) + 1);
      let set = this.postings.get(tok);
      if (!set) {
        set = new Set();
        this.postings.set(tok, set);
      }
      set.add(doc.id);
    }
    this.trie.insert(doc.title);
    this.docs.set(doc.id, {
      doc,
      tf,
      length: tokens.length,
      vec: charNgramVector(`${doc.title} ${doc.category} ${doc.description}`),
    });
    this.totalLength += tokens.length;
  }

  remove(id: string): void {
    const old = this.docs.get(id);
    if (!old) return;
    this.totalLength -= old.length;
    for (const term of old.tf.keys()) this.postings.get(term)?.delete(id);
    this.docs.delete(id);
  }

  autocomplete(prefix: string, limit = 8): string[] {
    return this.trie.suggest(prefix, limit);
  }

  search(input: {
    tenantId: string;
    query: string;
    category?: string;
    maxPriceCents?: number;
    limit?: number;
  }): Array<SearchDocument & { score: number }> {
    const queryTokens = tokenize(input.query);
    const qVec = charNgramVector(input.query);
    const N = this.docs.size || 1;
    const avgDl = this.totalLength / N || 1;
    const k1 = 1.5;
    const b = 0.75;

    const results: Array<SearchDocument & { score: number }> = [];
    for (const entry of this.docs.values()) {
      if (entry.doc.tenantId !== input.tenantId) continue;
      if (input.category && entry.doc.category !== input.category) continue;
      if (input.maxPriceCents !== undefined && entry.doc.priceCents > input.maxPriceCents) continue;

      let bm25 = 0;
      for (const qt of queryTokens) {
        let tf = entry.tf.get(qt) ?? 0;
        let df = this.postings.get(qt)?.size ?? 0;
        if (tf === 0) {
          for (const [docTerm, termFreq] of entry.tf) {
            if (editDistance(qt, docTerm) <= 1) {
              tf = termFreq * 0.6;
              df = this.postings.get(docTerm)?.size ?? 1;
              break;
            }
          }
        }
        if (tf === 0) continue;
        const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
        const norm = tf * (k1 + 1) / (tf + k1 * (1 - b + (b * entry.length) / avgDl));
        bm25 += idf * norm;
      }

      const vecScore = cosineSimilarity(qVec, entry.vec) * 0.5;
      const score = Number((bm25 + vecScore).toFixed(4));
      if (score > 0.05 || queryTokens.length === 0) {
        results.push({ ...entry.doc, score });
      }
    }

    return results.sort((a, b) => b.score - a.score).slice(0, input.limit ?? 20);
  }
}
