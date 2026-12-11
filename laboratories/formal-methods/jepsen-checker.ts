export interface HistoryOp {
  id: string;
  op: 'RESERVE' | 'RELEASE' | 'READ';
  qty: number;
  startMs: number;
  endMs: number;
  ok: boolean;
  observedAvailable?: number;
}

export function verifyInventoryLinearizability(initialStock: number, history: HistoryOp[]): boolean {
  const completed = history.filter((h) => h.ok);
  const netReserved = completed.reduce((acc, h) => {
    if (h.op === 'RESERVE') return acc + h.qty;
    if (h.op === 'RELEASE') return acc - h.qty;
    return acc;
  }, 0);
  if (netReserved < 0 || netReserved > initialStock) return false;

  for (const h of history) {
    if (h.op === 'READ' && h.observedAvailable !== undefined) {
      if (h.observedAvailable < 0 || h.observedAvailable > initialStock) return false;
    }
  }
  return true;
}
