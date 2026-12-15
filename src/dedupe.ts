/**
 * Bounded set of recently handled ids.
 *
 * The gateway can replay dispatches after a Resume, and a client can reconnect
 * while a message is still queued. Treating a repeated id as new would answer
 * the same message twice, so every incoming message id goes through here.
 */
export class RecentIdSet {
  private readonly ids = new Set<string>();
  private readonly order: string[] = [];
  private readonly limit: number;

  constructor(limit = 5000) {
    this.limit = Math.max(1, Math.floor(limit));
  }

  get size(): number {
    return this.ids.size;
  }

  has(id: string): boolean {
    return this.ids.has(id);
  }

  /** Returns true when the id is new; false for duplicates and empty ids. */
  add(id: string): boolean {
    if (!id) return false;
    if (this.ids.has(id)) return false;

    this.ids.add(id);
    this.order.push(id);
    while (this.order.length > this.limit) {
      const oldest = this.order.shift();
      if (oldest !== undefined) this.ids.delete(oldest);
    }
    return true;
  }

  clear(): void {
    this.ids.clear();
    this.order.length = 0;
  }
}
