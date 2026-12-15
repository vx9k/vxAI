export interface TypingTarget {
  sendTyping(): Promise<unknown>;
}

export interface TypingOptions {
  intervalMs?: number;
  onError?: (error: unknown) => void;
}

/**
 * Keep the typing indicator alive for a long AI turn.
 *
 * Fluxer expires the indicator after a few seconds, and a single `sendTyping`
 * call before a 30s model request leaves the channel looking dead. The timer is
 * unref'd so it can never keep the process alive, and calls never overlap.
 */
export function startTyping(
  target: TypingTarget | null | undefined,
  options: TypingOptions = {},
): () => void {
  if (!target) return () => undefined;

  const intervalMs = Math.max(1, options.intervalMs ?? 8000);
  let stopped = false;
  let inFlight = false;

  const send = (): void => {
    if (stopped || inFlight) return;
    inFlight = true;
    void Promise.resolve()
      .then(() => target.sendTyping())
      .catch((error: unknown) => {
        try {
          options.onError?.(error);
        } catch {
          // an error reporter must never break the indicator loop
        }
      })
      .finally(() => {
        inFlight = false;
      });
  };

  send();
  const timer = setInterval(send, intervalMs);
  (timer as { unref?: () => void }).unref?.();

  return () => {
    stopped = true;
    clearInterval(timer);
  };
}
