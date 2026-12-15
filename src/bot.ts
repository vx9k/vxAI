import { Client, EmbedBuilder, Events, type Message } from "@fluxerjs/core";
import type { AppConfig } from "./config.js";
import {
  buildMemoryContext,
  describeSituation,
  estimateTokens,
  rankFacts,
  retrieveArchived,
  scopeToAuthor,
  trimHistory,
  withAges,
} from "./context.js";
import { formatUptime } from "./format.js";
import { filterStaleCapabilityClaims } from "./history.js";
import { resolveMentions } from "./mentions.js";
import { splitForChat } from "./messages.js";
import { AMBIENT_INSTRUCTION, composeSystemPrompt } from "./prompt.js";
import { executeToolCall, TOOL_DEFINITIONS, type ToolContext } from "./tools.js";
import {
  extractImageCandidates,
  type ImageAttachment,
  type ImageCandidate,
} from "./images.js";
import type { KeyedQueue } from "./keyed-queue.js";
import type { Logger } from "./logger.js";
import type { ConversationMemory } from "./memory.js";
import type { ChatContent, ChatMessage, ChatRequest, ChatResult } from "./openrouter.js";
import type { RateLimiter } from "./rate-limit.js";
import { collectImageAttachments, type AttachmentLike } from "./vision.js";
import {
  clipInput,
  escapeRegExp,
  formatUserContent,
  isAllowedScope,
  isNameAddress,
  isStopPhrase,
  parseCommand,
  shouldRespond,
  speakerName,
  splitMessage,
  stripBotMention,
  type TriggerInput,
} from "./triggers.js";

export interface AIClient {
  chat(request: ChatRequest): Promise<ChatResult>;
}

export interface ConversationWindow {
  until: number;
  followUps: number;
}

export interface BotDeps {
  config: AppConfig;
  client: Client;
  memory: ConversationMemory;
  ai: AIClient;
  logger: Logger;
  rateLimiter: RateLimiter;
  queue: KeyedQueue;
  activeThreads: Set<string>;
  conversationWindows: Map<string, ConversationWindow>;
  mutedChannels: Set<string>;
  proactiveCooldowns: Map<string, number>;
  now: () => number;
  random: () => number;
  resolveImages: (candidates: ImageCandidate[], maxImages: number) => Promise<ImageAttachment[]>;
}

interface CommandHelp {
  names: readonly string[];
  usage?: string;
  description: string;
}

const COMMAND_HELP: readonly CommandHelp[] = [
  { names: ["help", "start"], description: "show this help" },
  { names: ["reset", "forget", "clear"], description: "clear this channel's conversation memory" },
  { names: ["ping"], description: "check that i'm alive" },
  { names: ["model"], description: "show the current openrouter model" },
  { names: ["info"], description: "show model, memory and uptime info" },
  { names: ["thread"], usage: " [name]", description: "start a thread from this message" },
  { names: ["pin"], description: "pin the message you replied to" },
  { names: ["unpin"], description: "unpin the message you replied to" },
  { names: ["react"], usage: " <emoji>", description: "react to the message you replied to" },
  { names: ["search", "recall"], usage: " <query>", description: "search recent messages" },
  { names: ["remember"], usage: " <fact>", description: "remember a durable fact; prefix with 'me' for a user fact" },
  { names: ["memory"], description: "show memory, summary and context stats" },
  { names: ["stop", "bye", "enough"], description: "stop replying in this channel until you ping me again" },
];

const HUMAN_COMMANDS = new Set(COMMAND_HELP.flatMap((entry) => entry.names));
const MAX_LOCAL_TOOL_STEPS = 4;
/** How many channel facts to consider relevant enough to inject on a turn. */
const CHANNEL_FACT_LIMIT = 5;
/** How much of the replied-to message to show the model. */
const REPLY_CONTEXT_CHARS = 400;

function channelNameOf(message: Message): string | null {
  const name = (message.channel as { name?: string | null } | null | undefined)?.name;
  return typeof name === "string" && name.trim() ? name.trim() : null;
}

function guildNameOf(message: Message): string | null {
  const name = (message.guild as { name?: string | null } | null | undefined)?.name;
  return typeof name === "string" && name.trim() ? name.trim() : null;
}

/** People the current message explicitly names, so the model can map a ping to a person. */
function mentionParticipants(message: Message, botId: string | undefined): Array<{ name: string; id: string }> {
  const seen = new Set<string>();
  const people: Array<{ name: string; id: string }> = [];
  for (const user of message.mentions ?? []) {
    if (user.id === botId || seen.has(user.id)) continue;
    seen.add(user.id);
    people.push({ name: speakerName(user), id: user.id });
  }
  return people;
}

/** The message being replied to never reached the model before, which broke every "that one" reference. */
function describeRepliedMessage(message: Message): string | null {
  const referenced = message.referencedMessage;
  if (!referenced) return null;
  const raw = typeof referenced.content === "string" ? referenced.content : "";
  const resolved = resolveMentions(raw, referenced.mentions ?? []).trim();
  if (!resolved) return null;
  const clipped =
    resolved.length > REPLY_CONTEXT_CHARS
      ? `${resolved.slice(0, REPLY_CONTEXT_CHARS).trimEnd()}…`
      : resolved;
  return `[${speakerName(referenced.author)} said, in the message being replied to]: ${clipped}`;
}

function conversationKey(message: Message): string {
  return message.webhookId
    ? `${message.channelId}:webhook:${message.webhookId}:${message.author.username.toLowerCase()}`
    : `${message.channelId}:${message.author.id}`;
}

/** Create the Fluxer client, using instance discovery for self-hosted instances. */
export async function createFluxerClient(config: AppConfig): Promise<Client> {
  const options = {
    defaultReplyPing: false,
    defaultAllowedMentions: { parse: [] as Array<"users" | "roles" | "everyone">, repliedUser: false },
    gatewayDebug: config.logLevel === "debug",
    presence: {
      status: config.botStatus,
      ...(config.botActivity ? { activities: [{ name: config.botActivity, type: 0 }] } : {}),
    },
  };

  if (config.fluxerInstanceOrigin) {
    return Client.fromDiscovery(config.fluxerInstanceOrigin, options);
  }
  return new Client(options);
}

export function helpText(config: AppConfig): string {
  const p = config.prefix;
  const commandLines = COMMAND_HELP.map((entry) => {
    const aliases = entry.names.slice(1);
    const label = `\`${p}${entry.names[0]}${entry.usage ?? ""}\``;
    const also = aliases.length > 0 ? ` (also ${aliases.map((name) => `\`${p}${name}\``).join(", ")})` : "";
    return `${label}${also} — ${entry.description}`;
  });

  return [
    "**vxai** — your reliable ai companion on fluxer",
    "",
    "talk to me in dms, mention me, reply to one of my messages, or just say my name.",
    "after you get my attention, keep talking for a few seconds without pinging me again.",
    `say stop or use \`${p}stop\` to end the conversation.`,
    "",
    "**commands**",
    ...commandLines,
    "",
    "or just ask me to pin, react, search, or start a thread.",
    "ask me for a picture and i'll send one if i can find a good link with an image.",
    `powered by openrouter with deepseek (thinking: \`${config.reasoningEffort ?? "off"}\`, model: \`${config.openrouterModel}\`).`,
  ].join("\n");
}

async function replyChunks(
  message: Message,
  chunks: string[],
  files: ImageAttachment[] = [],
  delayMs = 0,
): Promise<void> {
  const outgoing = chunks.length > 0 ? chunks : [""];
  let first = true;
  for (const content of outgoing) {
    const attachments = first && files.length > 0 ? { files } : {};
    if (!first && delayMs > 0) {
      try {
        await message.channel?.sendTyping();
      } catch {
        // typing is best-effort
      }
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
    if (first) {
      await message.reply({
        content,
        allowedMentions: { parse: [], repliedUser: false },
        ...attachments,
      });
      first = false;
      continue;
    }
    const channel = message.channel;
    if (channel) {
      await channel.send({ content, allowedMentions: { parse: [], repliedUser: false } });
    } else {
      await message.send({ content, allowedMentions: { parse: [], repliedUser: false } });
    }
  }
}

async function safeReply(message: Message, content: string, logger: Logger): Promise<void> {
  try {
    await replyChunks(message, splitMessage(content));
  } catch (error) {
    logger.warn("Could not send reply", {
      channelId: message.channelId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

async function safeReplyEmbed(message: Message, embed: EmbedBuilder, logger: Logger): Promise<void> {
  try {
    await message.reply({
      embeds: [embed],
      allowedMentions: { parse: [], repliedUser: false },
    });
  } catch (error) {
    logger.warn("Could not send embed", {
      channelId: message.channelId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

function searchSnippet(content: string, limit = 140): string {
  const clean = content.replace(/\s+/g, " ").trim();
  return clean.length > limit ? `${clean.slice(0, limit - 1)}…` : clean;
}

async function maybeUpdateSummary(message: Message, deps: BotDeps): Promise<void> {
  const { config, memory, ai, logger } = deps;
  if (!config.memorySummary) return;

  const pending = filterStaleCapabilityClaims(memory.pendingSummary(message.channelId)).slice(
    0,
    60,
  );
  if (pending.length < config.memorySummaryBatch) return;

  const existing = memory.summary(message.channelId) ?? "(none)";
  const transcript = pending.map((entry) => `${entry.role}: ${entry.content}`).join("\n");

  try {
    const result = await ai.chat({
      messages: [
        {
          role: "system",
          content:
            "you maintain a compact memory summary for a chat companion. keep durable facts, preferences, unresolved questions and useful context. be concise, do not invent details, and do not include filler.",
        },
        {
          role: "user",
          content: `existing summary:\n${existing}\n\nnew messages:\n${transcript}`,
        },
      ],
      model: config.openrouterModel,
      temperature: 0.2,
      maxTokens: config.memorySummaryMaxTokens,
      reasoning: config.reasoningEffort ? { effort: "low", exclude: true } : null,
    });
    const summary = result.content.trim();
    if (summary) {
      const through = pending[pending.length - 1]?.ts ?? Date.now();
      memory.setSummary(message.channelId, summary, through);
      logger.debug("Updated conversation summary", { channelId: message.channelId });
    }
  } catch (error) {
    logger.warn("Could not update conversation summary", {
      channelId: message.channelId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

async function handleCommand(message: Message, command: { name: string; args: string }, deps: BotDeps): Promise<boolean> {
  const { config, memory, logger, client, conversationWindows, activeThreads } = deps;
  if (!HUMAN_COMMANDS.has(command.name)) return false;

  switch (command.name) {
    case "help":
    case "start":
      await safeReply(message, helpText(config), logger);
      return true;
    case "reset":
    case "forget":
    case "clear": {
      memory.reset(message.channelId);
      const text =
        config.maxHistoryMessages > 0
          ? "memory cleared for this channel. fresh start!"
          : "memory is disabled, so there's nothing to clear.";
      await safeReply(message, text, logger);
      return true;
    }
    case "ping":
      await safeReply(message, "pong!", logger);
      return true;
    case "model":
      await safeReply(message, `i'm currently using \`${config.openrouterModel}\` via openrouter.`, logger);
      return true;
    case "info": {
      const embed = new EmbedBuilder()
        .setTitle("vxai")
        .setDescription("a reliable ai companion on fluxer.")
        .setColor(0x5865f2)
        .addFields(
          { name: "model", value: config.openrouterModel, inline: true },
          { name: "thinking", value: config.reasoningEffort ?? "off", inline: true },
          {
            name: "memory",
            value: config.maxHistoryMessages > 0 ? `${config.maxHistoryMessages} messages` : "off",
            inline: true,
          },
          { name: "servers", value: String(client.guilds?.size ?? 0), inline: true },
          { name: "uptime", value: formatUptime(client.uptime ?? null), inline: true },
          {
            name: "tools",
            value: [...config.openrouterServerTools].join(", ") || "none",
            inline: false,
          },
        )
        .setFooter({ text: "powered by openrouter" })
        .setTimestamp();
      await safeReplyEmbed(message, embed, logger);
      return true;
    }
    case "thread": {
      const name = (command.args || "vxai chat").toLowerCase().slice(0, 100);
      try {
        const thread = await message.startThread({ name });
        deps.activeThreads.add(thread.id);
        try {
          await thread.send({ content: "talk to me here." });
        } catch {
          // the thread link below is still useful if the welcome message fails
        }
        await safeReply(message, `started a thread: ${thread.toString()}`, logger);
      } catch (error) {
        logger.warn("Could not start thread", {
          channelId: message.channelId,
          error: error instanceof Error ? error.message : String(error),
        });
        await safeReply(message, "couldn't start a thread here.", logger);
      }
      return true;
    }
    case "pin":
    case "unpin": {
      const action = command.name === "pin" ? "pin" : "unpin";
      const target = message.referencedMessage;
      if (!target) {
        await safeReply(message, `reply to a message and i'll ${action} it.`, logger);
        return true;
      }
      try {
        if (action === "pin") await target.pin();
        else await target.unpin();
        await safeReply(message, action === "pin" ? "pinned." : "unpinned.", logger);
      } catch (error) {
        logger.warn(`Could not ${action} message`, {
          channelId: message.channelId,
          error: error instanceof Error ? error.message : String(error),
        });
        await safeReply(message, `couldn't ${action} that message.`, logger);
      }
      return true;
    }
    case "react": {
      const emoji = command.args.trim().split(/\s+/)[0] ?? "";
      if (!emoji) {
        await safeReply(message, "tell me which emoji to use.", logger);
        return true;
      }
      const target = message.referencedMessage ?? message;
      try {
        await target.react(emoji);
        await safeReply(message, "reacted.", logger);
      } catch (error) {
        logger.warn("Could not react", {
          channelId: message.channelId,
          error: error instanceof Error ? error.message : String(error),
        });
        await safeReply(message, "couldn't react with that.", logger);
      }
      return true;
    }
    case "stop":
    case "bye":
    case "enough": {
      conversationWindows.delete(conversationKey(message));
      activeThreads.delete(message.channelId);
      deps.mutedChannels.add(message.channelId);
      await safeReply(message, "okay, stopping.", logger);
      return true;
    }
    case "search":
    case "recall": {
      const query = command.args.trim() || message.referencedMessage?.content?.trim() || "";
      if (!query) {
        await safeReply(message, "give me something to search for.", logger);
        return true;
      }
      try {
        const response = await client.searchMessages({
          content: query,
          channelIds: [message.channelId],
          hitsPerPage: 3,
          sortBy: "timestamp",
          sortOrder: "desc",
        });
        if ("indexing" in response) {
          await safeReply(message, "search is still indexing; try again in a bit.", logger);
          return true;
        }
        const matches = response.messages
          .slice(0, 3)
          .map((entry) => searchSnippet(String(entry.content ?? "")))
          .filter(Boolean);
        if (matches.length === 0) {
          await safeReply(message, "no matches for that.", logger);
          return true;
        }
        await safeReply(message, `found ${response.total} matches:\n${matches.map((line) => `- ${line}`).join("\n")}`, logger);
      } catch (error) {
        logger.warn("Search failed", {
          channelId: message.channelId,
          error: error instanceof Error ? error.message : String(error),
        });
        await safeReply(message, "search is unavailable right now.", logger);
      }
      return true;
    }
    case "remember": {
      const raw = command.args.trim();
      if (!raw) {
        await safeReply(message, "give me something to remember.", logger);
        return true;
      }
      const [first = "", ...rest] = raw.split(/\s+/);
      let scope: "channel" | "user" = "channel";
      let fact = raw;
      if (first === "me" || first === "user") {
        scope = "user";
        fact = rest.join(" ");
      } else if (first === "channel" || first === "server") {
        fact = rest.join(" ");
      }
      if (!fact) {
        await safeReply(message, "give me something to remember.", logger);
        return true;
      }
      const saved =
        scope === "user"
          ? memory.addUserFact(message.author.id, fact)
          : memory.addChannelFact(message.channelId, fact);
      await safeReply(message, saved ? `remembered for this ${scope}.` : "i already knew that.", logger);
      return true;
    }
    case "memory": {
      const stats = memory.stats(message.channelId);
      const userFacts = memory.userFacts(message.author.id);
      const tokens = memory
        .history(message.channelId)
        .reduce((total, entry) => total + estimateTokens(entry.content), 0);
      await safeReply(
        message,
        [
          "memory for this channel:",
          `- active messages: ${stats.activeMessages}`,
          `- archived messages: ${stats.archivedMessages}`,
          `- summary: ${stats.summary ? "yes" : "no"}`,
          `- channel facts: ${stats.channelFacts}`,
          `- your facts: ${userFacts.length}`,
          `- active context: ~${tokens} tokens`,
          `- store: ${config.storePath ?? "in-memory"}`,
        ].join("\n"),
        logger,
      );
      return true;
    }
    default:
      return false;
  }
}

/**
 * Handle one incoming message: commands, trigger filtering, rate limits,
 * conversation memory and the OpenRouter call.
 */
export async function handleMessage(message: Message, deps: BotDeps): Promise<void> {
  const {
    config,
    client,
    memory,
    ai,
    logger,
    rateLimiter,
    queue,
    activeThreads,
    conversationWindows,
    mutedChannels,
    proactiveCooldowns,
    now,
    random,
    resolveImages,
  } = deps;
  const botUser = client.user;
  if (!botUser) return;

  if (message.author.id === botUser.id) return;

  const isBridged = message.webhookId !== null;
  if (isBridged) {
    if (!config.respondToBridgedMessages) return;
    if (config.bridgeWebhookIds.size > 0 && !config.bridgeWebhookIds.has(message.webhookId ?? "")) return;
  } else if (message.author.bot) {
    return;
  }

  const isDM = message.guildId === null;

  const mentionPattern = new RegExp(`<@!?${escapeRegExp(botUser.id)}>`);
  const mentioned =
    message.mentions.some((user) => user.id === botUser.id) || mentionPattern.test(message.content);
  const named = config.respondToName && isNameAddress(message.content, config.botName);
  const repliedToBot = message.referencedMessage?.author.id === botUser.id;
  const directTrigger = mentioned || named || repliedToBot;
  if (directTrigger) mutedChannels.delete(message.channelId);
  const nowMs = now();
  for (const [key, window] of conversationWindows) {
    if (window.until <= nowMs) conversationWindows.delete(key);
  }
  const key = conversationKey(message);
  const activeWindow = conversationWindows.get(key);
  const inConversationWindow =
    config.conversationWindowMs > 0 &&
    !!activeWindow &&
    activeWindow.until > nowMs &&
    (config.conversationMaxFollowUps <= 0 || activeWindow.followUps < config.conversationMaxFollowUps);

  const trigger: TriggerInput = {
    isDM,
    guildId: message.guildId,
    channelId: message.channelId,
    mentioned,
    named,
    inConversationWindow,
    repliedToBot,
    respondToAll:
      config.respondToAll ||
      (isBridged && config.bridgeRespondToAll) ||
      activeThreads.has(message.channelId),
    allowedGuildIds: config.allowedGuildIds,
    allowedChannelIds: config.allowedChannelIds,
  };

  if (!isAllowedScope(trigger)) return;

  const trimmedContent = message.content.trim();
  const command = parseCommand(trimmedContent, config.prefix);
  if (command && (await handleCommand(message, command, deps))) return;

  let text = stripBotMention(message.content, botUser.id);
  if (
    isStopPhrase(text, config.botName) &&
    (directTrigger || inConversationWindow || activeThreads.has(message.channelId))
  ) {
    conversationWindows.delete(key);
    activeThreads.delete(message.channelId);
    mutedChannels.add(message.channelId);
    return;
  }

  if (mutedChannels.has(message.channelId) && !directTrigger) return;

  const directResponse = shouldRespond(trigger);
  const ambient =
    !directResponse &&
    config.proactiveReplies &&
    !isDM &&
    !isBridged &&
    !mutedChannels.has(message.channelId) &&
    !config.respondToAll &&
    !activeThreads.has(message.channelId) &&
    text.trim().length >= 12 &&
    (proactiveCooldowns.get(message.channelId) === undefined ||
      nowMs - (proactiveCooldowns.get(message.channelId) ?? 0) >= config.proactiveCooldownMs) &&
    random() < config.proactiveChance;

  if (!directResponse && !ambient) return;
  if (ambient) proactiveCooldowns.set(message.channelId, nowMs);

  if (!isDM && !ambient && config.conversationWindowMs > 0) {
    if (directTrigger) {
      conversationWindows.set(key, { until: nowMs + config.conversationWindowMs, followUps: 0 });
    } else if (inConversationWindow) {
      conversationWindows.set(key, {
        until: nowMs + config.conversationWindowMs,
        followUps: (activeWindow?.followUps ?? 0) + 1,
      });
    }
  }

  const attachmentCandidates: AttachmentLike[] = [
    ...[...message.attachments.values()],
    ...(message.referencedMessage?.attachments ? [...message.referencedMessage.attachments.values()] : []),
  ];
  const inputImages = collectImageAttachments(
    attachmentCandidates,
    config.maxInputImages,
    config.maxInputImageBytes,
  );

  if (!text) {
    if (inputImages.length > 0) {
      text = "(sent an image)";
    } else {
      if (message.attachments.size > 0 || (message.referencedMessage?.attachments?.size ?? 0) > 0) {
        await safeReply(
          message,
          config.maxInputImages > 0
            ? "i can only view image attachments right now. png, jpeg, webp, gif and avif work."
            : "image input is disabled right now.",
          logger,
        );
      } else if (isDM || mentioned || repliedToBot) {
        await safeReply(message, "i'm here! what's on your mind?", logger);
      }
      return;
    }
  }

  const rate = rateLimiter.check(message.author.id);
  if (!rate.allowed) {
    const seconds = Math.max(1, Math.ceil(rate.retryAfterMs / 1000));
    logger.debug("Rate limited user", { userId: message.author.id, channelId: message.channelId });
    await safeReply(message, `whoa, slow down a little — try again in about ${seconds}s.`, logger);
    return;
  }

  const authorName = speakerName(message.author, message.member?.nick ?? null);
  const readableText = resolveMentions(text, message.mentions ?? []);
  const replyContext = describeRepliedMessage(message);
  const clippedText = clipInput(readableText, config.maxInputChars);
  const userContent = replyContext
    ? `${replyContext}\n${formatUserContent(authorName, clippedText)}`
    : formatUserContent(authorName, clippedText);
  const channel = message.channel;

  await queue.run(message.channelId, async () => {
    if (channel) {
      try {
        await channel.sendTyping();
      } catch {
        // typing indicator is best-effort
      }
    }

    await maybeUpdateSummary(message, deps);

    // In a group conversation the bot is meant to follow everyone; in a one-to-one
    // conversation other people's turns are noise and cause unrelated-context drift.
    const channelWide =
      config.respondToAll ||
      (isBridged && config.bridgeRespondToAll) ||
      activeThreads.has(message.channelId);
    const recent = filterStaleCapabilityClaims(memory.history(message.channelId));
    const transcript = trimHistory(
      withAges(channelWide ? recent : scopeToAuthor(recent, message.author.id), nowMs),
      config.historyMaxTokens,
    );
    const includeUserFacts =
      config.userMemoryInGuilds || isDM || activeThreads.has(message.channelId);
    const memoryContext = buildMemoryContext({
      // A channel-wide summary at the start of a fresh conversation is pure noise.
      summary: transcript.length > 0 ? memory.summary(message.channelId) : null,
      channelFacts: rankFacts(memory.channelFacts(message.channelId), text, CHANNEL_FACT_LIMIT),
      userFacts: includeUserFacts ? memory.userFacts(message.author.id) : [],
      retrieved: retrieveArchived(
        memory.archived(message.channelId),
        text,
        config.memoryRetrievalLimit,
        channelWide ? null : message.author.id,
      ),
    });
    const situation = describeSituation({
      now: nowMs,
      isDM,
      channelName: channelNameOf(message),
      guildName: guildNameOf(message),
      participants: mentionParticipants(message, botUser.id),
    });
    const systemContent = [
      `${composeSystemPrompt(config.systemPrompt, config.insultResponse)}${
        ambient ? ` ${AMBIENT_INSTRUCTION}` : ""
      }`,
      `situation:\n${situation}`,
      memoryContext,
    ]
      .filter(Boolean)
      .join("\n\n");
    const userMessageContent: ChatContent =
      inputImages.length > 0
        ? [
            { type: "text", text: userContent },
            ...inputImages.map((image) => ({ type: "image_url" as const, image_url: { url: image.url } })),
          ]
        : userContent;
    const messages: ChatMessage[] = [
      { role: "system", content: systemContent },
      ...transcript.map((entry) => ({ role: entry.role, content: entry.content }) as ChatMessage),
      { role: "user", content: userMessageContent },
    ];

    const model = inputImages.length > 0 ? (config.visionModel ?? config.openrouterModel) : config.openrouterModel;
    const toolContext: ToolContext = { message, client, activeThreads, memory };
    let result: ChatResult = { content: "", model };

    try {
      for (let step = 0; step <= MAX_LOCAL_TOOL_STEPS; step += 1) {
        result = await ai.chat({
          messages,
          model,
          temperature: config.temperature,
          maxTokens: config.maxTokens,
          sessionId: message.channelId,
          reasoning: config.reasoningEffort ? { effort: config.reasoningEffort, exclude: true } : null,
          ...(ambient
            ? {}
            : {
                serverTools: {
                  names: [...config.openrouterServerTools],
                  webSearch: {
                    maxResults: config.openrouterWebSearchMaxResults,
                    maxUses: config.openrouterWebSearchMaxUses,
                  },
                  maxToolCalls: config.openrouterMaxToolCalls,
                },
                tools: TOOL_DEFINITIONS,
              }),
        });

        if (!result.toolCalls?.length) break;
        if (step === MAX_LOCAL_TOOL_STEPS) break;

        messages.push({
          role: "assistant",
          content: result.content || null,
          tool_calls: result.toolCalls,
        });
        for (const call of result.toolCalls) {
          const output = await executeToolCall(call, toolContext);
          logger.debug("Executed model tool", { name: call.function.name, output });
          messages.push({ role: "tool", tool_call_id: call.id, content: output });
        }
      }

      if (result.toolCalls?.length) {
        result = await ai.chat({
          messages,
          model,
          temperature: config.temperature,
          maxTokens: config.maxTokens,
          sessionId: message.channelId,
          reasoning: config.reasoningEffort ? { effort: config.reasoningEffort, exclude: true } : null,
          ...(ambient ? {} : { tools: TOOL_DEFINITIONS }),
          toolChoice: "none",
        });
      }
    } catch (error) {
      logger.error("OpenRouter chat failed", {
        channelId: message.channelId,
        inputImages: inputImages.length,
        error: error instanceof Error ? error.message : String(error),
      });
      await safeReply(
        message,
        inputImages.length > 0
          ? "i couldn't read that image right now. try a png, jpeg, webp, gif or avif."
          : "i'm having trouble thinking right now. please try again in a moment.",
        logger,
      );
      return;
    }

    if (ambient && /^\[?\s*silence\s*\]?\.?$/i.test(result.content.trim())) {
      logger.debug("Stayed silent on an ambient message", { channelId: message.channelId });
      return;
    }

    const finalContent = result.content.trim() || "i couldn't finish that one.";
    const extracted = extractImageCandidates(finalContent);
    let images: ImageAttachment[] = [];
    if (extracted.candidates.length > 0) {
      try {
        images = await resolveImages(extracted.candidates, 1);
      } catch (error) {
        logger.warn("Could not resolve image attachment", {
          channelId: message.channelId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    const links = extracted.candidates.map((candidate) => candidate.url);
    const replyText =
      extracted.text || (images.length > 0 ? "here you go" : links.join("\n") || finalContent);

    memory.appendTurn(
      message.channelId,
      userContent,
      extracted.text || (images.length > 0 ? "[sent an image]" : links.join("\n") || finalContent),
      message.author.id,
    );
    logger.debug("Replied", {
      channelId: message.channelId,
      model: result.model,
      inputImages: inputImages.length,
      images: images.length,
      promptTokens: result.usage?.promptTokens,
      completionTokens: result.usage?.completionTokens,
    });

    try {
      const replyParts =
        config.multiMessageReplies && !ambient
          ? splitForChat(replyText, config.maxReplyMessages, config.multiMessageMinChars)
          : [replyText];
      const chunks = replyParts.flatMap((part) => splitMessage(part));
      await replyChunks(message, chunks, images, config.replyDelayMs);
    } catch (error) {
      logger.warn("Could not send reply", {
        channelId: message.channelId,
        error: error instanceof Error ? error.message : String(error),
      });
      if (images.length > 0) {
        const fallback = [extracted.text, ...links].filter(Boolean).join("\n");
        try {
          await replyChunks(message, splitMessage(fallback || "couldn't send that image, sorry."), [], config.replyDelayMs);
        } catch {
          // best effort; the original error is already logged
        }
      }
    }
  });
}

/** Wire the Fluxer client events to the message handler. */
export function attachHandlers(deps: BotDeps): void {
  const { client, logger } = deps;

  client.on(Events.Ready, () => {
    logger.info("vxAI is ready", {
      user: client.user?.username ?? "unknown",
      model: deps.config.openrouterModel,
    });
  });

  client.on(Events.Error, (error) => {
    logger.error("Fluxer client error", { error: error.message });
  });

  client.on(Events.MessageCreate, (message) => {
    handleMessage(message, deps).catch((error: unknown) => {
      logger.error("Unhandled error while processing message", {
        channelId: message.channelId,
        error: error instanceof Error ? error.message : String(error),
      });
    });
  });
}
