class TrieNode {
  children = new Map<string, TrieNode>();
  words = new Set<string>();
}

export class PrefixTrie {
  private root = new TrieNode();

  insert(term: string): void {
    const clean = term.toLowerCase().trim();
    if (!clean) return;
    let node = this.root;
    for (const ch of clean) {
      let next = node.children.get(ch);
      if (!next) {
        next = new TrieNode();
        node.children.set(ch, next);
      }
      node = next;
      if (node.words.size < 25) node.words.add(clean);
    }
  }

  suggest(prefix: string, limit = 8): string[] {
    let node = this.root;
    for (const ch of prefix.toLowerCase().trim()) {
      const next = node.children.get(ch);
      if (!next) return [];
      node = next;
    }
    return [...node.words].slice(0, limit);
  }
}
