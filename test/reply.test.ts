import assert from "node:assert/strict";
import { test } from "node:test";
import type { EmbedBuilder, Message } from "@fluxerjs/core";
import { createLogger } from "../src/logger.js";
import { replyChunks, safeReply, safeReplyEmbed } from "../src/reply.js";
import type { OutgoingFile } from "../src/reply.js";

interface SentPayload {
  kind: "reply" | "send";
  content: string;
  files?: OutgoingFile[];
  allowedMentions?: unknown;
  embeds?: unknown;
}

function fakeMessage(
  options: { failFirstReply?: boolean; failAll?: boolean } = {},
): { message: Message; sent: SentPayload[] } {
  const sent: SentPayload[] = [];
  let attempts = 0;
  const maybeFail = () => {
    if (options.failAll) throw new Error("send failed");
    attempts += 1;
    if (options.failFirstReply && attempts === 1) throw new Error("upload failed");
  };

  const fake = {
    id: "m1",
    channelId: "c1",
    async reply(payload: { content: string; files?: OutgoingFile[]; allowedMentions?: unknown; embeds?: unknown }) {
      maybeFail();
      sent.push({
        kind: "reply",
        content: payload.content,
        files: payload.files,
        allowedMentions: payload.allowedMentions,
        embeds: payload.embeds,
      });
      return {};
    },
    async send(payload: { content: string; files?: OutgoingFile[]; allowedMentions?: unknown }) {
      if (options.failAll) throw new Error("send failed");
      sent.push({
        kind: "send",
        content: payload.content,
        files: payload.files,
        allowedMentions: payload.allowedMentions,
      });
      return {};
    },
    channel: {
      async send(payload: { content: string; files?: OutgoingFile[]; allowedMentions?: unknown }) {
        if (options.failAll) throw new Error("send failed");
        sent.push({
          kind: "send",
          content: payload.content,
          files: payload.files,
          allowedMentions: payload.allowedMentions,
        });
        return {};
      },
      async sendTyping() {
        return undefined;
      },
    },
  };

  return { message: fake as unknown as Message, sent };
}

const image: OutgoingFile = {
  name: "image-1.png",
  filename: "image-1.png",
  data: new Uint8Array([1, 2, 3]),
};

test("sends the first chunk as a reply with files and the rest as plain messages", async () => {
  const { message, sent } = fakeMessage();

  await replyChunks(message, ["first", "second"], [image]);

  assert.deepEqual(
    sent.map((entry) => [entry.kind, entry.content]),
    [
      ["reply", "first"],
      ["send", "second"],
    ],
  );
  assert.deepEqual(sent[0]?.files, [image]);
  assert.equal(sent[1]?.files, undefined);
  assert.deepEqual(sent[0]?.allowedMentions, { parse: [], repliedUser: false });
});

test("falls back to a text-only reply when the attachment upload fails", async () => {
  const { message, sent } = fakeMessage({ failFirstReply: true });

  await replyChunks(message, ["here you go"], [image]);

  assert.deepEqual(
    sent.map((entry) => [entry.kind, entry.content, entry.files]),
    [["reply", "here you go", undefined]],
  );
});

test("safeReply splits long text and swallows send failures", async () => {
  const { message, sent } = fakeMessage();
  await safeReply(message, "a".repeat(2500), createLogger("silent"));

  assert.equal(sent.length, 2);
  assert.equal(sent[0]?.kind, "reply");
  assert.equal(sent[1]?.kind, "send");

  const failing = fakeMessage({ failAll: true });
  await safeReply(failing.message, "hello", createLogger("silent"));
  assert.equal(failing.sent.length, 0);
});

test("safeReplyEmbed sends the embed with mention parsing disabled", async () => {
  const { message, sent } = fakeMessage();

  await safeReplyEmbed(message, { title: "vxai" } as unknown as EmbedBuilder, createLogger("silent"));

  assert.equal(sent.length, 1);
  assert.equal(sent[0]?.kind, "reply");
  assert.deepEqual(sent[0]?.allowedMentions, { parse: [], repliedUser: false });
  assert.ok(Array.isArray(sent[0]?.embeds));
});
