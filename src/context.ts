import type { StoredMessage } from "./memory.js";

/** Cheap approximate token estimate for budgeting history. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

/**
 * Keep the most recent history that fits within a token budget.
 * History is optional; the current user message is added separately.
 */
export function trimHistory(messages: StoredMessage[], maxTokens: number): StoredMessage[] {
  if (maxTokens <= 0) return messages;

  const kept: StoredMessage[] = [];
  let total = 0;

  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (!message) continue;
    const cost = estimateTokens(message.content) + 6;

    if (total + cost > maxTokens) break;
    kept.unshift(message);
    total += cost;
    if (total >= maxTokens) break;
  }

  return kept;
}
