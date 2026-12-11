import { randomBytes } from 'node:crypto';

export interface TraceSpan {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  operation: string;
  startMs: number;
  durationMs?: number;
  tags: Record<string, string | number>;
}

export function parseOrCreateTraceparent(header?: string): { traceId: string; parentSpanId?: string } {
  if (header) {
    const parts = header.split('-');
    if (parts.length === 4 && parts[1]?.length === 32 && parts[2]?.length === 16) {
      return { traceId: parts[1], parentSpanId: parts[2] };
    }
  }
  return { traceId: randomBytes(16).toString('hex') };
}

export function newSpanId(): string {
  return randomBytes(8).toString('hex');
}

export function formatTraceparent(traceId: string, spanId: string): string {
  return `00-${traceId}-${spanId}-01`;
}

export class InMemoryTracer {
  private spans: TraceSpan[] = [];

  record(span: TraceSpan): void {
    this.spans.push(span);
    if (this.spans.length > 300) this.spans.shift();
  }

  recent(limit = 50): TraceSpan[] {
    return this.spans.slice(-limit).reverse();
  }
}
