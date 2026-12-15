const STOP_PHRASES = new Set([
  "stop",
  "stop it",
  "stop replying",
  "stop talking",
  "stop responding",
  "that's all",
  "thats all",
  "that is all",
  "enough",
  "no more",
  "bye",
  "goodbye",
  "shut up",
  "please stop",
  "leave me alone",
  "go away",
  "we're done",
  "were done",
  "im done",
  "i'm done",
  "cancel",
]);

export interface ParsedCommand {
  name: string;
  args: string;
}

export interface TriggerInput {
  isDM: boolean;
  guildId: string | null;
  channelId: string;
  mentioned: boolean;
  named: boolean;
  inConversationWindow: boolean;
  repliedToBot: boolean;
  respondToAll: boolean;
  allowedGuildIds: ReadonlySet<string>;
  allowedChannelIds: ReadonlySet<string>;
}

/** Escape a user-supplied string for use inside a regular expression. */
export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Whether the channel/guild is permitted by the configured allowlists. */
export function isAllowedScope(input: TriggerInput): boolean {
  if (input.allowedChannelIds.size > 0 && !input.allowedChannelIds.has(input.channelId)) {
    return false;
  }
  if (!input.isDM && input.allowedGuildIds.size > 0) {
    if (!input.guildId || !input.allowedGuildIds.has(input.guildId)) return false;
  }
  return true;
}

/** Whether a non-command message should get an AI reply. */
export function shouldRespond(input: TriggerInput): boolean {
  if (!isAllowedScope(input)) return false;
  if (input.isDM) return true;
  return (
    input.respondToAll ||
    input.mentioned ||
    input.named ||
    input.repliedToBot ||
    input.inConversationWindow
  );
}

/**
 * Detect a message that addresses the bot by name in normal text.
 * Only clear vocatives trigger: greetings, a name at the start with punctuation,
 * or a name followed by a second-person/question word.
 */
function normalizePhrase(content: string): string {
  return content
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s']/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Detect an explicit request to stop the current conversation. */
export function isStopPhrase(content: string, botName = ""): boolean {
  const phrase = normalizePhrase(content);
  if (STOP_PHRASES.has(phrase)) return true;

  for (const stop of STOP_PHRASES) {
    if (stop.includes(" ") && phrase.includes(stop)) return true;
  }

  const name = normalizePhrase(botName);
  if (!name) return false;
  return phrase === `stop ${name}` || phrase === `${name} stop`;
}

export function isNameAddress(content: string, name: string): boolean {
  const normalizedName = name.trim().toLowerCase();
  if (!normalizedName) return false;

  const cleaned = content
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`[^`]*`/g, " ")
    .replace(/https?:\/\/\S+/g, " ")
    .toLowerCase();

  if (cleaned.trim() === normalizedName) return true;

  const n = escapeRegExp(normalizedName);
  const left = "(?:^|[^a-z0-9_])";
  const right = "(?=$|[^a-z0-9_])";
  const nameWord = new RegExp(`${left}${n}${right}`);
  if (!nameWord.test(cleaned)) return false;

  const greeting = new RegExp(`${left}(?:hey|hi|hello|yo|sup|oi|ok|okay)[\\s,]+${n}${right}`);
  const startVocative = new RegExp(`^\\s*${n}\\s*[,:?!]`);
  const followedByQuestion = new RegExp(
    `${left}${n}[\\s,]+(?:you|are|can|could|do|did|will|would|what|how|why|where|who|there|up)${right}`,
  );

  return greeting.test(cleaned) || startVocative.test(cleaned) || followedByQuestion.test(cleaned);
}

/** Parse a prefix command like `!reset` into name and arguments. */
export function parseCommand(content: string, prefix: string): ParsedCommand | null {
  if (!prefix || !content.startsWith(prefix)) return null;
  const remainder = content.slice(prefix.length).trim();
  const match = /^([a-zA-Z][\w-]*)(?:\s+([\s\S]*))?$/.exec(remainder);
  if (!match?.[1]) return null;
  return { name: match[1].toLowerCase(), args: (match[2] ?? "").trim() };
}

/** Remove `<@botId>` / `<@!botId>` mentions from message content. */
export function stripBotMention(content: string, botId: string): string {
  if (!botId) return content.trim();
  const pattern = new RegExp(`<@!?${escapeRegExp(botId)}>`, "g");
  return content.replace(pattern, " ").replace(/[ \t]{2,}/g, " ").trim();
}

export interface SpeakerLike {
  username?: string | null;
  globalName?: string | null;
}

/**
 * Stable speaker label: server nickname, then global name, then username.
 * Picking one consistently stops the same person looking like two people.
 */
export function speakerName(author: SpeakerLike, nick?: string | null): string {
  const raw =
    `${nick ?? ""}`.trim() || `${author.globalName ?? ""}`.trim() || `${author.username ?? ""}`.trim();
  const clean = raw.replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim();
  return clean || "user";
}

/** Format a user's message for the model, labelling who is speaking. */
export function formatUserContent(authorName: string, content: string): string {
  const safeName = authorName.replace(/[\r\n]+/g, " ").trim() || "user";
  return `[${safeName}]: ${content.trim()}`;
}

/** Clip overly long input so one message cannot blow up token usage. */
export function clipInput(content: string, maxChars: number): string {
  if (content.length <= maxChars) return content;
  return `${content.slice(0, maxChars).trimEnd()}… [message truncated]`;
}

/** Split a long reply into chunks that fit Fluxer's message length limit. */
export function splitMessage(content: string, limit = 1900, maxChunks = 8): string[] {
  const trimmed = content.trim();
  if (!trimmed) return [];
  if (trimmed.length <= limit) return [trimmed];

  const chunks: string[] = [];
  let remaining = trimmed;

  while (remaining.length > 0 && chunks.length < maxChunks) {
    if (remaining.length <= limit) {
      chunks.push(remaining);
      remaining = "";
      break;
    }

    const window = remaining.slice(0, limit);
    let cut = window.lastIndexOf("\n\n");
    if (cut < Math.floor(limit * 0.4)) cut = window.lastIndexOf("\n");
    if (cut < Math.floor(limit * 0.4)) cut = window.lastIndexOf(" ");
    if (cut <= 0) cut = limit;

    chunks.push(remaining.slice(0, cut).trimEnd());
    remaining = remaining.slice(cut).trimStart();
  }

  if (remaining.length > 0 && chunks.length > 0) {
    const lastIndex = chunks.length - 1;
    const last = chunks[lastIndex] ?? "";
    const suffix = "…";
    chunks[lastIndex] = last.length + suffix.length > limit ? `${last.slice(0, limit - suffix.length)}${suffix}` : `${last}${suffix}`;
  }

  return chunks.filter((chunk) => chunk.length > 0);
}
