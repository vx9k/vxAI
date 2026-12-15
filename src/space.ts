import type { Channel, Guild, Message } from "@fluxerjs/core";
import { formatDate } from "./format.js";

const MAX_FEATURES = 8;
const MAX_SNIPPET_CHARS = 140;
const MAX_PINNED = 5;

function snippet(value: string, limit = MAX_SNIPPET_CHARS): string {
  const clean = value.replace(/\s+/g, " ").trim();
  if (!clean) return "(no text)";
  return clean.length > limit ? `${clean.slice(0, limit - 1)}…` : clean;
}

/** Public guild metadata, without owner IDs or permission details. */
export function formatGuildInfo(guild: Guild): string {
  const lines = [
    `**${guild.name}**`,
    `- id: \`${guild.id}\``,
    `- created: ${formatDate(guild.createdAt)}`,
  ];

  if (guild.memberCount !== null) {
    const online = guild.onlineCount !== null ? ` (${guild.onlineCount} online)` : "";
    lines.push(`- members: ${guild.memberCount}${online}`);
  }
  if (guild.features.length > 0) {
    lines.push(`- features: ${guild.features.slice(0, MAX_FEATURES).join(", ")}`);
  }
  if (guild.vanityURLCode) {
    lines.push(`- vanity: ${guild.vanityURLCode}`);
  }

  return lines.join("\n");
}

/** Channel metadata that is useful in chat and public to its members. */
export function formatChannelInfo(channel: Channel): string {
  const name = channel.name ?? "unnamed";
  const kind = channel.isThread() ? "thread" : channel.isDM() ? "dm" : "channel";
  const lines = [
    `**#${name}**`,
    `- id: \`${channel.id}\``,
    `- type: ${kind}`,
    `- created: ${formatDate(channel.createdAt)}`,
  ];

  if (channel.isText()) {
    if (channel.topic) lines.push(`- topic: ${snippet(channel.topic, 240)}`);
    if (typeof channel.rateLimitPerUser === "number" && channel.rateLimitPerUser > 0) {
      lines.push(`- slowmode: ${channel.rateLimitPerUser}s`);
    }
    if (channel.nsfw === true) lines.push("- nsfw: yes");
    if (channel.parentId) lines.push(`- category: \`${channel.parentId}\``);
  }

  if (channel.isThread()) {
    if (channel.parentId) lines.push(`- parent: \`${channel.parentId}\``);
    lines.push(`- archived: ${channel.archived ? "yes" : "no"}`);
    lines.push(`- messages: ${channel.messageCount}`);
  }

  return lines.join("\n");
}

/** Compact list of pinned messages, newest first as Fluxer returns them. */
export function formatPinnedMessages(messages: Message[], limit = MAX_PINNED): string {
  const selected = messages.slice(0, Math.max(1, Math.floor(limit)));
  if (selected.length === 0) return "no pinned messages here.";

  const lines = [`pinned messages (${selected.length}):`];
  for (const message of selected) {
    const author = message.author.globalName ?? message.author.username;
    const body = message.content.trim() || (message.attachments.size > 0 ? "(attachment)" : "(no text)");
    lines.push(`- **${author}** (${formatDate(message.createdAt)}): ${snippet(body)}`);
  }
  return lines.join("\n");
}
