import { mkdir, rename, unlink, writeFile } from "node:fs/promises";
import { existsSync, readFileSync, renameSync } from "node:fs";
import { dirname } from "node:path";
import type { Logger } from "./logger.js";

export type ChatRole = "user" | "assistant";

export interface StoredMessage {
  role: ChatRole;
  content: string;
  ts: number;
  /** Author of a user turn. `null` for assistant turns and for entries written before schema 4. */
  authorId?: string | null;
}

interface ChannelRecord {
  updatedAt: number;
  messages: StoredMessage[];
  archive: StoredMessage[];
  summary: string | null;
  summaryThrough: number;
  facts: string[];
}

interface UserRecord {
  updatedAt: number;
  facts: string[];
}

interface PersistedFile {
  version: typeof MEMORY_VERSION;
  channels: Record<string, ChannelRecord>;
  users: Record<string, UserRecord>;
}

export const MEMORY_VERSION = 4 as const;

/** Older schemas that still load forward without losing data. */
const COMPATIBLE_VERSIONS = new Set([2, 3, MEMORY_VERSION]);

export interface MemoryOptions {
  path: string | null;
  maxMessages: number;
  maxArchiveMessages?: number;
  ttlMs: number;
  maxChannels: number;
  maxFacts?: number;
  maxUsers?: number;
  now?: () => number;
  logger?: Logger;
}

export interface MemoryStats {
  activeMessages: number;
  archivedMessages: number;
  summary: string | null;
  channelFacts: number;
  updatedAt: number;
}

const MAX_FACT_LENGTH = 280;

function normalizeMessages(value: unknown): StoredMessage[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (message): message is StoredMessage =>
        !!message &&
        typeof message === "object" &&
        ((message as StoredMessage).role === "user" || (message as StoredMessage).role === "assistant") &&
        typeof (message as StoredMessage).content === "string" &&
        typeof (message as StoredMessage).ts === "number",
    )
    .map((message) => ({
      role: message.role,
      content: message.content,
      ts: message.ts,
      authorId: typeof message.authorId === "string" ? message.authorId : null,
    }));
}

function normalizeFacts(value: unknown, maxFacts: number): string[] {
  if (!Array.isArray(value)) return [];
  const facts: string[] = [];
  const seen = new Set<string>();
  for (const raw of value) {
    if (typeof raw !== "string") continue;
    const text = raw.trim().replace(/\s+/g, " ").slice(0, MAX_FACT_LENGTH);
    if (!text) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    facts.push(text);
    if (facts.length >= maxFacts) break;
  }
  return facts;
}

/**
 * Per-channel conversation memory, rolling summaries, archived history,
 * durable channel/user facts, and optional JSON persistence.
 */
export class ConversationMemory {
  private readonly channels = new Map<string, ChannelRecord>();
  private readonly users = new Map<string, UserRecord>();
  private saveChain: Promise<void> = Promise.resolve();
  private readonly now: () => number;
  private readonly maxArchiveMessages: number;
  private readonly maxFacts: number;
  private readonly maxUsers: number;

  constructor(private readonly options: MemoryOptions) {
    this.now = options.now ?? (() => Date.now());
    this.maxArchiveMessages = Math.max(0, options.maxArchiveMessages ?? 500);
    this.maxFacts = Math.max(1, options.maxFacts ?? 20);
    this.maxUsers = Math.max(1, options.maxUsers ?? 1000);
  }

  /** Load persisted history from disk (synchronously, at startup). */
  load(): void {
    const path = this.options.path;
    if (!path || !existsSync(path)) return;

    try {
      const parsed = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
      if (!parsed || typeof parsed !== "object" || !parsed.channels || typeof parsed.channels !== "object") {
        throw new Error("invalid memory file shape");
      }

      const version = typeof parsed.version === "number" ? parsed.version : null;
      if (version === null || !COMPATIBLE_VERSIONS.has(version)) {
        this.archiveFile(path, version);
        return;
      }

      for (const [channelId, rawRecord] of Object.entries(parsed.channels as Record<string, unknown>)) {
        const record = rawRecord as Record<string, unknown> | null;
        if (!record || !Array.isArray(record.messages)) continue;
        const messages = normalizeMessages(record.messages);
        const archive = normalizeMessages(record.archive);
        const summary = typeof record.summary === "string" ? record.summary : null;
        const summaryThrough = typeof record.summaryThrough === "number" ? record.summaryThrough : 0;
        const facts = normalizeFacts(record.facts, this.maxFacts);
        if (messages.length === 0 && archive.length === 0 && !summary && facts.length === 0) continue;
        this.channels.set(channelId, {
          updatedAt: typeof record.updatedAt === "number" ? record.updatedAt : this.now(),
          messages,
          archive,
          summary,
          summaryThrough,
          facts,
        });
      }

      if (version >= 3 && parsed.users && typeof parsed.users === "object") {
        for (const [userId, rawRecord] of Object.entries(parsed.users as Record<string, unknown>)) {
          const record = rawRecord as Record<string, unknown> | null;
          if (!record) continue;
          const facts = normalizeFacts(record.facts, this.maxFacts);
          if (facts.length === 0) continue;
          this.users.set(userId, {
            updatedAt: typeof record.updatedAt === "number" ? record.updatedAt : this.now(),
            facts,
          });
        }
      }

      this.pruneExpired();
      this.enforceChannelLimit();
      this.enforceUserLimit();

      if (version !== MEMORY_VERSION) {
        this.options.logger?.info("Migrated conversation memory", {
          path,
          from: version,
          to: MEMORY_VERSION,
        });
        this.queueSave();
      }
    } catch (error) {
      this.options.logger?.warn("Could not load conversation memory; starting fresh", {
        path,
        error: error instanceof Error ? error.message : String(error),
      });
      try {
        renameSync(path, `${path}.corrupt-${Date.now()}`);
      } catch {
        // ignore
      }
    }
  }

  /** Return a copy of the recent active history for a channel, oldest first. */
  history(channelId: string): StoredMessage[] {
    if (this.options.maxMessages <= 0) return [];
    const record = this.channels.get(channelId);
    if (!record) return [];
    const cutoff = this.cutoff();
    return record.messages
      .filter((message) => cutoff === null || message.ts >= cutoff)
      .slice(-this.options.maxMessages)
      .map((message) => ({ ...message }));
  }

  /** Archived messages that are no longer in the active window. */
  archived(channelId: string): StoredMessage[] {
    const record = this.channels.get(channelId);
    if (!record) return [];
    const cutoff = this.cutoff();
    return record.archive
      .filter((message) => cutoff === null || message.ts >= cutoff)
      .map((message) => ({ ...message }));
  }

  /** Archived messages that have not been folded into the summary yet. */
  pendingSummary(channelId: string): StoredMessage[] {
    const record = this.channels.get(channelId);
    if (!record) return [];
    return record.archive
      .filter((message) => message.ts > record.summaryThrough)
      .map((message) => ({ ...message }));
  }

  summary(channelId: string): string | null {
    return this.channels.get(channelId)?.summary ?? null;
  }

  setSummary(channelId: string, summary: string, throughTs: number): void {
    const record = this.channels.get(channelId);
    if (!record) return;
    const text = summary.trim();
    if (!text) return;
    record.summary = text;
    record.summaryThrough = Math.max(record.summaryThrough, throughTs);
    record.updatedAt = this.now();
    this.queueSave();
  }

  channelFacts(channelId: string): string[] {
    return [...(this.channels.get(channelId)?.facts ?? [])];
  }

  userFacts(userId: string): string[] {
    return [...(this.users.get(userId)?.facts ?? [])];
  }

  addChannelFact(channelId: string, fact: string): boolean {
    const text = this.normalizeFact(fact);
    if (!text) return false;
    const record = this.ensureChannel(channelId);
    if (record.facts.some((entry) => entry.toLowerCase() === text.toLowerCase())) return false;
    record.facts.push(text);
    if (record.facts.length > this.maxFacts) record.facts.splice(0, record.facts.length - this.maxFacts);
    record.updatedAt = this.now();
    this.touchChannel(channelId, record);
    this.queueSave();
    return true;
  }

  addUserFact(userId: string, fact: string): boolean {
    const text = this.normalizeFact(fact);
    if (!text) return false;
    let record = this.users.get(userId);
    if (!record) {
      record = { updatedAt: this.now(), facts: [] };
    }
    if (record.facts.some((entry) => entry.toLowerCase() === text.toLowerCase())) return false;
    record.facts.push(text);
    if (record.facts.length > this.maxFacts) record.facts.splice(0, record.facts.length - this.maxFacts);
    record.updatedAt = this.now();
    this.users.delete(userId);
    this.users.set(userId, record);
    this.enforceUserLimit();
    this.queueSave();
    return true;
  }

  stats(channelId: string): MemoryStats {
    const record = this.channels.get(channelId);
    return {
      activeMessages: record?.messages.length ?? 0,
      archivedMessages: record?.archive.length ?? 0,
      summary: record?.summary ?? null,
      channelFacts: record?.facts.length ?? 0,
      updatedAt: record?.updatedAt ?? 0,
    };
  }

  add(channelId: string, message: StoredMessage): void {
    if (this.options.maxMessages <= 0) return;

    const cutoff = this.cutoff();
    const record = this.ensureChannel(channelId);
    record.messages = record.messages.filter((entry) => cutoff === null || entry.ts >= cutoff);
    record.archive = record.archive.filter((entry) => cutoff === null || entry.ts >= cutoff);
    record.messages.push({ ...message });

    while (record.messages.length > this.options.maxMessages) {
      const moved = record.messages.shift();
      if (moved) record.archive.push(moved);
    }
    if (record.archive.length > this.maxArchiveMessages) {
      record.archive.splice(0, record.archive.length - this.maxArchiveMessages);
    }

    record.updatedAt = this.now();
    this.touchChannel(channelId, record);
    this.enforceChannelLimit();
    this.queueSave();
  }

  appendTurn(
    channelId: string,
    userContent: string,
    assistantContent: string,
    authorId: string | null = null,
  ): void {
    const ts = this.now();
    this.add(channelId, { role: "user", content: userContent, ts, authorId });
    this.add(channelId, { role: "assistant", content: assistantContent, ts, authorId: null });
  }

  /** Forget a channel's messages, archive, summary and channel facts. */
  reset(channelId: string): boolean {
    const removed = this.channels.delete(channelId);
    if (removed) this.queueSave();
    return removed;
  }

  /** Wait for pending persistence writes. */
  async flush(): Promise<void> {
    await this.saveChain;
  }

  /** Wait for writes and persist the current state, if persistence is enabled. */
  async close(): Promise<void> {
    await this.flush();
  }

  private normalizeFact(fact: string): string {
    return fact.trim().replace(/\s+/g, " ").slice(0, MAX_FACT_LENGTH);
  }

  private ensureChannel(channelId: string): ChannelRecord {
    const existing = this.channels.get(channelId);
    if (existing) return existing;
    const record: ChannelRecord = {
      updatedAt: this.now(),
      messages: [],
      archive: [],
      summary: null,
      summaryThrough: 0,
      facts: [],
    };
    this.channels.set(channelId, record);
    return record;
  }

  private touchChannel(channelId: string, record: ChannelRecord): void {
    this.channels.delete(channelId);
    this.channels.set(channelId, record);
  }

  private cutoff(): number | null {
    if (this.options.ttlMs <= 0) return null;
    return this.now() - this.options.ttlMs;
  }

  private pruneExpired(): void {
    const cutoff = this.cutoff();
    if (cutoff === null) return;
    for (const [channelId, record] of this.channels) {
      record.messages = record.messages.filter((message) => message.ts >= cutoff);
      record.archive = record.archive.filter((message) => message.ts >= cutoff);
      if (record.messages.length === 0 && record.archive.length === 0 && !record.summary && record.facts.length === 0) {
        this.channels.delete(channelId);
      }
    }
  }

  private enforceChannelLimit(): void {
    while (this.channels.size > this.options.maxChannels) {
      const oldest = this.channels.keys().next().value as string | undefined;
      if (oldest === undefined) break;
      this.channels.delete(oldest);
    }
  }

  private enforceUserLimit(): void {
    while (this.users.size > this.maxUsers) {
      const oldest = this.users.keys().next().value as string | undefined;
      if (oldest === undefined) break;
      this.users.delete(oldest);
    }
  }

  private archiveFile(path: string, version: number | null): void {
    this.options.logger?.warn("Conversation memory version changed; starting fresh", {
      path,
      found: version ?? "unknown",
      expected: MEMORY_VERSION,
    });
    try {
      renameSync(path, `${path}.v${version ?? "unknown"}-${Date.now()}`);
    } catch {
      // ignore
    }
  }

  private queueSave(): void {
    const path = this.options.path;
    if (!path) return;

    this.saveChain = this.saveChain
      .then(() => this.writeToDisk(path))
      .catch((error: unknown) => {
        this.options.logger?.warn("Could not save conversation memory", {
          path,
          error: error instanceof Error ? error.message : String(error),
        });
      });
  }

  private async writeToDisk(path: string): Promise<void> {
    const payload: PersistedFile = { version: MEMORY_VERSION, channels: {}, users: {} };
    for (const [channelId, record] of this.channels) payload.channels[channelId] = record;
    for (const [userId, record] of this.users) payload.users[userId] = record;

    await mkdir(dirname(path), { recursive: true });
    const tmpPath = `${path}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
    try {
      await writeFile(tmpPath, `${JSON.stringify(payload)}\n`, "utf8");
      await rename(tmpPath, path);
    } catch (error) {
      // Never leave partial temp files behind when a write fails.
      try {
        await unlink(tmpPath);
      } catch {
        // the temp file may not exist or may already be renamed
      }
      throw error;
    }
  }
}
