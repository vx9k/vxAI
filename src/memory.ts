import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { existsSync, readFileSync, renameSync } from "node:fs";
import { dirname } from "node:path";
import type { Logger } from "./logger.js";

export type ChatRole = "user" | "assistant";

export interface StoredMessage {
  role: ChatRole;
  content: string;
  ts: number;
}

interface ChannelRecord {
  updatedAt: number;
  messages: StoredMessage[];
}

export const MEMORY_VERSION = 2 as const;

interface PersistedFile {
  version: typeof MEMORY_VERSION;
  channels: Record<string, ChannelRecord>;
}

export interface MemoryOptions {
  path: string | null;
  maxMessages: number;
  ttlMs: number;
  maxChannels: number;
  now?: () => number;
  logger?: Logger;
}

/**
 * Per-channel conversation memory with optional JSON persistence.
 * Messages are stored in a single file with atomic writes.
 */
export class ConversationMemory {
  private readonly channels = new Map<string, ChannelRecord>();
  private saveChain: Promise<void> = Promise.resolve();
  private readonly now: () => number;

  constructor(private readonly options: MemoryOptions) {
    this.now = options.now ?? (() => Date.now());
  }

  /** Load persisted history from disk (synchronously, at startup). */
  load(): void {
    const path = this.options.path;
    if (!path || !existsSync(path)) return;

    try {
      const parsed = JSON.parse(readFileSync(path, "utf8")) as Partial<PersistedFile> & { version?: number };
      if (!parsed || typeof parsed !== "object" || !parsed.channels || typeof parsed.channels !== "object") {
        throw new Error("invalid memory file shape");
      }

      if (parsed.version !== MEMORY_VERSION) {
        this.options.logger?.warn("Conversation memory version changed; starting fresh", {
          path,
          found: parsed.version ?? "unknown",
          expected: MEMORY_VERSION,
        });
        try {
          renameSync(path, `${path}.v${parsed.version ?? "unknown"}-${Date.now()}`);
        } catch {
          // ignore
        }
        return;
      }

      for (const [channelId, record] of Object.entries(parsed.channels)) {
        if (!record || !Array.isArray(record.messages)) continue;
        const messages = record.messages
          .filter(
            (message): message is StoredMessage =>
              !!message &&
              (message.role === "user" || message.role === "assistant") &&
              typeof message.content === "string" &&
              typeof message.ts === "number",
          )
          .map((message) => ({ role: message.role, content: message.content, ts: message.ts }));

        if (messages.length === 0) continue;
        this.channels.set(channelId, {
          updatedAt: typeof record.updatedAt === "number" ? record.updatedAt : this.now(),
          messages,
        });
      }

      this.pruneExpired();
      this.enforceChannelLimit();
    } catch (error) {
      this.options.logger?.warn("Could not load conversation memory; starting fresh", {
        path,
        error: error instanceof Error ? error.message : String(error),
      });
      // Preserve the unreadable file instead of overwriting it on the next save.
      try {
        renameSync(path, `${path}.corrupt-${Date.now()}`);
      } catch {
        // ignore
      }
    }
  }

  /** Return a copy of the recent history for a channel, oldest first. */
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

  add(channelId: string, message: StoredMessage): void {
    if (this.options.maxMessages <= 0) return;

    const cutoff = this.cutoff();
    const existing = this.channels.get(channelId);
    const messages = existing
      ? existing.messages.filter((entry) => cutoff === null || entry.ts >= cutoff)
      : [];

    messages.push({ ...message });
    if (messages.length > this.options.maxMessages) {
      messages.splice(0, messages.length - this.options.maxMessages);
    }

    this.channels.delete(channelId);
    this.channels.set(channelId, { updatedAt: this.now(), messages });
    this.enforceChannelLimit();
    this.queueSave();
  }

  appendTurn(channelId: string, userContent: string, assistantContent: string): void {
    const ts = this.now();
    this.add(channelId, { role: "user", content: userContent, ts });
    this.add(channelId, { role: "assistant", content: assistantContent, ts });
  }

  /** Forget a channel's history. Returns true when something was removed. */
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

  private cutoff(): number | null {
    if (this.options.ttlMs <= 0) return null;
    return this.now() - this.options.ttlMs;
  }

  private pruneExpired(): void {
    const cutoff = this.cutoff();
    if (cutoff === null) return;
    for (const [channelId, record] of this.channels) {
      const messages = record.messages.filter((message) => message.ts >= cutoff);
      if (messages.length === 0) this.channels.delete(channelId);
      else record.messages = messages;
    }
  }

  private enforceChannelLimit(): void {
    while (this.channels.size > this.options.maxChannels) {
      // Map preserves insertion order, so the first key is the least recently updated.
      const oldest = this.channels.keys().next().value as string | undefined;
      if (oldest === undefined) break;
      this.channels.delete(oldest);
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
    const payload: PersistedFile = { version: MEMORY_VERSION, channels: {} };
    for (const [channelId, record] of this.channels) {
      payload.channels[channelId] = record;
    }

    await mkdir(dirname(path), { recursive: true });
    const tmpPath = `${path}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
    await writeFile(tmpPath, `${JSON.stringify(payload)}\n`, "utf8");
    await rename(tmpPath, path);
  }
}
