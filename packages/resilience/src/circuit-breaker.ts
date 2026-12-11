export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export class CircuitBreaker {
  private state: CircuitState = 'CLOSED';
  private failures = 0;
  private openedAt = 0;

  constructor(
    private readonly failureThreshold = 5,
    private readonly resetTimeoutMs = 5000
  ) {}

  currentState(now = Date.now()): CircuitState {
    if (this.state === 'OPEN' && now - this.openedAt >= this.resetTimeoutMs) {
      this.state = 'HALF_OPEN';
    }
    return this.state;
  }

  async execute<T>(fn: () => Promise<T>, now = Date.now()): Promise<T> {
    const s = this.currentState(now);
    if (s === 'OPEN') throw new Error('CIRCUIT_OPEN');
    try {
      const res = await fn();
      this.failures = 0;
      this.state = 'CLOSED';
      return res;
    } catch (err) {
      this.failures += 1;
      if (this.failures >= this.failureThreshold || s === 'HALF_OPEN') {
        this.state = 'OPEN';
        this.openedAt = Date.now();
      }
      throw err;
    }
  }
}

export async function retryWithJitter<T>(
  fn: () => Promise<T>,
  retries = 3,
  baseDelayMs = 25
): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err) {
      if (attempt >= retries) throw err;
      attempt += 1;
      const delay = baseDelayMs * Math.pow(2, attempt - 1) + Math.random() * baseDelayMs;
      await new Promise((r) => setTimeout(r, delay));
    }
  }
}
