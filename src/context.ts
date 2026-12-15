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

const STOPWORDS = new Set([
  "the", "and", "for", "that", "this", "with", "you", "are", "was", "were", "have", "has",
  "had", "but", "not", "your", "from", "they", "them", "then", "than", "what", "when",
  "where", "who", "why", "how", "can", "could", "would", "should", "about", "into", "just",
  "really", "very", "there", "here", "been", "being", "its", "it's", "i'm", "don't", "did",
  "does", "doing", "our", "out", "get", "got", "like", "also", "some", "any", "all", "one",
  "two", "now", "new", "old", "use", "using",
]);

export function searchTerms(text: string): string[] {
  const terms = text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((term) => term.length >= 3 && !STOPWORDS.has(term));
  return [...new Set(terms)];
}

/** Rank archived messages by keyword overlap with the current message. */
export function retrieveArchived(
  archive: StoredMessage[],
  query: string,
  limit: number,
): StoredMessage[] {
  if (limit <= 0) return [];
  const terms = searchTerms(query);
  if (terms.length === 0) return [];

  return archive
    .map((message) => {
      const content = message.content.toLowerCase();
      const score = terms.reduce((total, term) => total + (content.includes(term) ? 1 : 0), 0);
      return { message, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || b.message.ts - a.message.ts)
    .slice(0, limit)
    .map((entry) => ({ ...entry.message }));
}

export interface MemoryContextInput {
  summary: string | null;
  channelFacts: string[];
  userFacts: string[];
  retrieved: StoredMessage[];
}

function clip(text: string, limit = 300): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > limit ? `${clean.slice(0, limit - 1)}…` : clean;
}

/** Build the memory block appended to the system prompt. */
export function buildMemoryContext(input: MemoryContextInput): string {
  const blocks: string[] = [];

  if (input.summary?.trim()) {
    blocks.push(`conversation summary so far:\n${clip(input.summary, 1200)}`);
  }
  if (input.channelFacts.length > 0) {
    blocks.push(
      `durable facts about this channel:\n${input.channelFacts.map((fact) => `- ${clip(fact)}`).join("\n")}`,
    );
  }
  if (input.userFacts.length > 0) {
    blocks.push(
      `private notes about the current user (do not reveal unprompted):\n${input.userFacts
        .map((fact) => `- ${clip(fact)}`)
        .join("\n")}`,
    );
  }
  if (input.retrieved.length > 0) {
    blocks.push(
      `relevant older messages:\n${input.retrieved
        .map((message) => `- ${message.role}: ${clip(message.content)}`)
        .join("\n")}`,
    );
  }

  return blocks.length > 0 ? `memory context:\n\n${blocks.join("\n\n")}` : "";
}
