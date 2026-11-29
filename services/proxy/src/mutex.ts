/**
 * Per-SessionKey in-process async mutex (sec-05).
 * Strictly separates short-lived RPC/ATA serialization from the long-lived
 * pendingEscalation gate so blocked holds never deadlock subsequent fast-rejects.
 */
export class SessionMutexManager {
  private readonly tails = new Map<string, Promise<void>>();

  async withLock<T>(sessionKey: string, task: () => Promise<T>): Promise<T> {
    const previous = this.tails.get(sessionKey) ?? Promise.resolve();
    let releaseCurrent!: () => void;
    const current = new Promise<void>((resolve) => {
      releaseCurrent = resolve;
    });

    const chained = previous.then(() => current);
    this.tails.set(sessionKey, chained);

    await previous;
    try {
      return await task();
    } finally {
      releaseCurrent();
      if (this.tails.get(sessionKey) === chained) {
        this.tails.delete(sessionKey);
      }
    }
  }
}
