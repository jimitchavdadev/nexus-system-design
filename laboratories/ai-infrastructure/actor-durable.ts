export class ActorSystem {
  private mailboxes = new Map<string, Array<{ type: string; payload: unknown }>>();
  private handlers = new Map<string, (msg: { type: string; payload: unknown }) => Promise<void> | void>();

  spawn(actorId: string, handler: (msg: { type: string; payload: unknown }) => Promise<void> | void): void {
    this.mailboxes.set(actorId, []);
    this.handlers.set(actorId, handler);
  }

  send(actorId: string, msg: { type: string; payload: unknown }): void {
    const box = this.mailboxes.get(actorId);
    if (!box) throw new Error(`ACTOR_NOT_FOUND:${actorId}`);
    box.push(msg);
  }

  async drainAll(): Promise<number> {
    let processed = 0;
    let progress = true;
    while (progress) {
      progress = false;
      for (const [id, box] of this.mailboxes) {
        if (box.length > 0) {
          progress = true;
          const msg = box.shift()!;
          await this.handlers.get(id)!(msg);
          processed += 1;
        }
      }
    }
    return processed;
  }
}

export class DurableWorkflowEngine {
  private journal = new Map<string, Map<string, unknown>>();

  async step<T>(workflowId: string, stepKey: string, fn: () => Promise<T> | T): Promise<{ value: T; replayed: boolean }> {
    if (!this.journal.has(workflowId)) this.journal.set(workflowId, new Map());
    const wf = this.journal.get(workflowId)!;
    if (wf.has(stepKey)) {
      return { value: wf.get(stepKey) as T, replayed: true };
    }
    const value = await fn();
    wf.set(stepKey, value);
    return { value, replayed: false };
  }
}
