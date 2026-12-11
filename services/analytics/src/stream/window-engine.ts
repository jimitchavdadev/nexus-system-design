export interface StreamEvent {
  eventTimeMs: number;
  tenantId: string;
  amountCents: number;
}

export class TumblingWindowProcessor {
  private windows = new Map<string, { windowStart: number; count: number; totalCents: number }>();
  public lateEvents: StreamEvent[] = [];
  public watermarkMs = 0;

  constructor(
    private readonly windowSizeMs: number,
    private readonly allowedLatenessMs = 1000
  ) {}

  advanceWatermark(maxObservedEventTimeMs: number): void {
    this.watermarkMs = Math.max(this.watermarkMs, maxObservedEventTimeMs - this.allowedLatenessMs);
  }

  ingest(evt: StreamEvent): 'ACCEPTED' | 'LATE_DROPPED' {
    if (evt.eventTimeMs < this.watermarkMs) {
      this.lateEvents.push(evt);
      return 'LATE_DROPPED';
    }
    const winStart = Math.floor(evt.eventTimeMs / this.windowSizeMs) * this.windowSizeMs;
    const key = `${evt.tenantId}:${winStart}`;
    const cur = this.windows.get(key) ?? { windowStart: winStart, count: 0, totalCents: 0 };
    cur.count += 1;
    cur.totalCents += evt.amountCents;
    this.windows.set(key, cur);
    this.advanceWatermark(evt.eventTimeMs);
    return 'ACCEPTED';
  }

  getWindows(tenantId: string) {
    return [...this.windows.entries()]
      .filter(([k]) => k.startsWith(`${tenantId}:`))
      .map(([, v]) => v)
      .sort((a, b) => a.windowStart - b.windowStart);
  }
}
