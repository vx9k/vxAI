/** Number of threads the bot will keep answering in a channel-wide mode. */
export const MAX_TRACKED_THREADS = 500;

/**
 * Track a thread the bot started or was asked to follow.
 *
 * The set is insertion-ordered and capped, so a long-running bot cannot grow it
 * without bound. Re-tracking moves the thread to the newest position.
 */
export function trackThread(
  activeThreads: Set<string>,
  threadId: string,
  limit = MAX_TRACKED_THREADS,
): void {
  if (!threadId) return;
  activeThreads.delete(threadId);
  activeThreads.add(threadId);

  const max = Math.max(1, Math.floor(limit));
  while (activeThreads.size > max) {
    const oldest = activeThreads.values().next().value as string | undefined;
    if (oldest === undefined) break;
    activeThreads.delete(oldest);
  }
}

/** Stop answering a thread after it is archived, deleted or closed. */
export function untrackThread(activeThreads: Set<string>, threadId: string): void {
  if (threadId) activeThreads.delete(threadId);
}

/** The subset of a thread channel used by commands and tools. */
export interface ThreadLike {
  id: string;
  isThread?: () => boolean;
  setArchived?: (archived: boolean, reason?: string) => Promise<unknown>;
  edit?: (options: { name?: string }) => Promise<unknown>;
}

/** Return the channel as a thread only when it really is one. */
export function currentThread(channel: unknown): ThreadLike | null {
  if (!channel || typeof channel !== "object") return null;
  const record = channel as ThreadLike;
  if (typeof record.id !== "string" || typeof record.isThread !== "function") return null;
  try {
    return record.isThread() ? record : null;
  } catch {
    return null;
  }
}
