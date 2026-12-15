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

/**
 * Human-readable age for a stored message.
 * Returns null for anything fresh enough that an age label would only add noise.
 */
export function describeAge(ts: number, now: number, freshMs = 120_000): string | null {
  if (!Number.isFinite(ts) || !Number.isFinite(now)) return null;
  const delta = now - ts;
  if (delta < freshMs) return null;
  const minutes = Math.floor(delta / 60_000);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

/** Prefix stale history entries with their age so the model does not read a week as a minute. */
export function withAges(messages: StoredMessage[], now: number): StoredMessage[] {
  return messages.map((message) => {
    const age = describeAge(message.ts, now);
    return { ...message, content: age ? `(${age}) ${message.content}` : message.content };
  });
}

/**
 * Keep the bot's own turns plus the current speaker's turns.
 * Turns from other people are channel activity, not this conversation, and they are
 * the main reason the model drags unrelated topics into a reply.
 */
export function scopeToAuthor(messages: StoredMessage[], authorId: string | null): StoredMessage[] {
  if (!authorId) return messages.filter((message) => message.role === "assistant");
  return messages.filter(
    (message) => message.role === "assistant" || message.authorId === authorId,
  );
}

/** Pick the facts most likely to matter for this message instead of injecting all of them. */
export function rankFacts(facts: string[], query: string, limit: number): string[] {
  if (limit <= 0) return [];
  if (facts.length <= limit) return [...facts];

  const terms = searchTerms(query);
  const scored = facts.map((fact, index) => {
    const lower = fact.toLowerCase();
    const score = terms.reduce((total, term) => total + (lower.includes(term) ? 1 : 0), 0);
    return { fact, index, score };
  });

  return scored
    .sort((a, b) => b.score - a.score || b.index - a.index)
    .slice(0, limit)
    .map((entry) => entry.fact);
}

export interface SituationInput {
  now: number;
  isDM: boolean;
  channelName: string | null;
  guildName: string | null;
  participants: Array<{ name: string; id: string }>;
}

/** Describe where the bot is and when, so replies are anchored in the actual situation. */
export function describeSituation(input: SituationInput): string {
  const lines = [`current time: ${new Date(input.now).toISOString()}`];

  if (input.isDM) {
    lines.push("this is a direct message.");
  } else {
    const where = input.channelName ? `#${input.channelName}` : "a channel";
    const guild = input.guildName ? ` in the server ${input.guildName}` : "";
    lines.push(`this is ${where}${guild}.`);
  }

  if (input.participants.length > 0) {
    const people = input.participants
      .map((person) => `${person.name} (id ${person.id})`)
      .join(", ");
    lines.push(`people named in the current message: ${people}.`);
  }

  return lines.join("\n");
}

/**
 * Rank archived messages by keyword overlap with the current message.
 * When an author is given, other people's turns are excluded: an old message from a
 * different conversation is the classic source of unrelated context.
 */
export function retrieveArchived(
  archive: StoredMessage[],
  query: string,
  limit: number,
  authorId: string | null = null,
): StoredMessage[] {
  if (limit <= 0) return [];
  const terms = searchTerms(query);
  if (terms.length === 0) return [];

  const candidates = authorId
    ? archive.filter((message) => message.role === "assistant" || message.authorId === authorId)
    : archive;

  return candidates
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
