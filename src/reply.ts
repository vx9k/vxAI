import type { EmbedBuilder, Message } from "@fluxerjs/core";
import type { Logger } from "./logger.js";
import { splitMessage } from "./triggers.js";

export interface OutgoingFile {
  name: string;
  filename: string;
  data: Uint8Array;
}

const ALLOWED_MENTIONS = { parse: [] as [], repliedUser: false as const };

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Send reply chunks without ever enabling mention parsing.
 *
 * The first chunk replies to the triggering message and carries attachments.
 * If that send fails (for example the file is rejected), the same text is sent
 * again without files so the answer is not lost. Later chunks go to the channel
 * with a short typing pause between them.
 */
export async function replyChunks(
  message: Message,
  chunks: string[],
  files: OutgoingFile[] = [],
  delayMs = 0,
  logger?: Logger,
): Promise<void> {
  const outgoing = chunks.length > 0 ? chunks : [""];
  let first = true;

  for (const content of outgoing) {
    if (!first && delayMs > 0) {
      try {
        await message.channel?.sendTyping();
      } catch {
        // typing is best-effort
      }
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }

    if (first) {
      const hasFiles = files.length > 0;
      try {
        await message.reply({
          content,
          allowedMentions: ALLOWED_MENTIONS,
          ...(hasFiles ? { files } : {}),
        });
      } catch (error) {
        if (!hasFiles) throw error;
        logger?.warn("Could not send reply with attachments; retrying without files", {
          channelId: message.channelId,
          files: files.length,
          error: errorMessage(error),
        });
        await message.reply({ content, allowedMentions: ALLOWED_MENTIONS });
      }
      first = false;
      continue;
    }

    const channel = message.channel;
    if (channel) {
      await channel.send({ content, allowedMentions: ALLOWED_MENTIONS });
    } else {
      await message.send({ content, allowedMentions: ALLOWED_MENTIONS });
    }
  }
}

/** Best-effort text reply used by commands and error paths. */
export async function safeReply(message: Message, content: string, logger: Logger): Promise<void> {
  try {
    await replyChunks(message, splitMessage(content), [], 0, logger);
  } catch (error) {
    logger.warn("Could not send reply", {
      channelId: message.channelId,
      error: errorMessage(error),
    });
  }
}

/** Best-effort single embed reply used by commands. */
export async function safeReplyEmbed(
  message: Message,
  embed: EmbedBuilder,
  logger: Logger,
): Promise<void> {
  try {
    await message.reply({
      embeds: [embed],
      allowedMentions: ALLOWED_MENTIONS,
    });
  } catch (error) {
    logger.warn("Could not send embed", {
      channelId: message.channelId,
      error: errorMessage(error),
    });
  }
}
