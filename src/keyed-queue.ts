export class QueueTimeoutError extends Error {
  readonly key: string;
  readonly timeoutMs: number;

  constructor(key: string, timeoutMs: number) {
    super(`task ${key} timed out after ${timeoutMs}ms`);
    this.name = "QueueTimeoutError";
    this.key = key;
    this.timeoutMs = timeoutMs;
  }
}

/** Runs async tasks with the same key strictly one after another. */
export class KeyedQueue {
  private readonly tails = new Map<string, Promise<unknown>>();

  /**
   * Run a task with a timeout. The task receives an AbortSignal so a slow
   * model request can be cancelled; when the timeout fires the queue stops
   * waiting for that key, so one stuck turn cannot freeze a channel forever.
   */
  async runWithTimeout<T>(
    key: string,
    timeoutMs: number,
    task: (signal: AbortSignal) => Promise<T>,
  ): Promise<T> {
    if (timeoutMs <= 0) {
      const controller = new AbortController();
      return this.run(key, () => task(controller.signal));
    }

    return this.run(key, () => {
      const controller = new AbortController();
      let settled = false;

      return new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          controller.abort();
          reject(new QueueTimeoutError(key, timeoutMs));
        }, timeoutMs);

        Promise.resolve()
          .then(() => task(controller.signal))
          .then(
            (value) => {
              if (settled) return;
              settled = true;
              clearTimeout(timer);
              resolve(value);
            },
            (error: unknown) => {
              if (settled) return;
              settled = true;
              clearTimeout(timer);
              reject(error);
            },
          );
      });
    });
  }

  async run<T>(key: string, task: () => Promise<T>): Promise<T> {
    const previous = this.tails.get(key) ?? Promise.resolve();
    // Wait for the previous task to settle, regardless of success or failure.
    const run = previous.catch(() => undefined).then(task);
    const tail = run.catch(() => undefined);
    this.tails.set(key, tail);

    try {
      return await run;
    } finally {
      if (this.tails.get(key) === tail) {
        this.tails.delete(key);
      }
    }
  }
}
