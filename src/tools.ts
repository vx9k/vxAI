import type { Client, Message } from "@fluxerjs/core";
import type { ChatToolCall, FunctionToolDefinition } from "./openrouter.js";

export interface ToolContext {
  message: Message;
  client: Client;
  activeThreads: Set<string>;
}

function snippet(content: string, limit = 140): string {
  const clean = content.replace(/\s+/g, " ").trim();
  return clean.length > limit ? `${clean.slice(0, limit - 1)}…` : clean;
}

export const TOOL_DEFINITIONS: FunctionToolDefinition[] = [
  {
    type: "function",
    function: {
      name: "react",
      description:
        "React to the message the user replied to, or to their message when there is no reply, with one emoji.",
      parameters: {
        type: "object",
        properties: {
          emoji: { type: "string", description: "A unicode emoji or custom emoji reference." },
        },
        required: ["emoji"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "pin_message",
      description: "Pin the message the user replied to. Requires a replied-to message.",
      parameters: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "unpin_message",
      description: "Unpin the message the user replied to. Requires a replied-to message.",
      parameters: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_messages",
      description: "Search recent messages in the current context and return short snippets.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Text to search for." },
        },
        required: ["query"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "start_thread",
      description: "Start a Fluxer thread from the user's message. The thread becomes a dedicated conversation.",
      parameters: {
        type: "object",
        properties: {
          name: { type: "string", description: "Thread name, 1-100 characters." },
        },
        required: ["name"],
        additionalProperties: false,
      },
    },
  },
];

function parseArguments(raw: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export async function executeToolCall(call: ChatToolCall, context: ToolContext): Promise<string> {
  const args = parseArguments(call.function.arguments);
  if (!args) return "failed: malformed tool arguments.";

  try {
    switch (call.function.name) {
      case "react": {
        const emoji = typeof args.emoji === "string" ? args.emoji.trim() : "";
        if (!emoji) return "failed: no emoji provided.";
        const target = context.message.referencedMessage ?? context.message;
        await target.react(emoji);
        return `reacted with ${emoji}.`;
      }
      case "pin_message":
      case "unpin_message": {
        const action = call.function.name === "pin_message" ? "pin" : "unpin";
        const target = context.message.referencedMessage;
        if (!target) return `failed: there is no replied-to message to ${action}.`;
        if (action === "pin") await target.pin();
        else await target.unpin();
        return `${action === "pin" ? "pinned" : "unpinned"} the message.`;
      }
      case "search_messages": {
        const query = typeof args.query === "string" ? args.query.trim() : "";
        if (!query) return "failed: no search query provided.";
        const response = await context.client.searchMessages({
          content: query,
          hitsPerPage: 3,
          sortBy: "timestamp",
          sortOrder: "desc",
        });
        if ("indexing" in response) return "search is still indexing; try again in a bit.";
        const matches = response.messages
          .slice(0, 3)
          .map((entry) => snippet(String(entry.content ?? "")))
          .filter(Boolean);
        return matches.length > 0
          ? `found ${response.total} matches:\n${matches.map((line) => `- ${line}`).join("\n")}`
          : "no matches for that.";
      }
      case "start_thread": {
        const name = (typeof args.name === "string" && args.name.trim() ? args.name : "vxai chat")
          .toLowerCase()
          .slice(0, 100);
        const thread = await context.message.startThread({ name });
        context.activeThreads.add(thread.id);
        try {
          await thread.send({ content: "talk to me here." });
        } catch {
          // the link is still useful if the welcome message fails
        }
        return `created thread ${thread.toString()}.`;
      }
      default:
        return `failed: unknown tool ${call.function.name}.`;
    }
  } catch (error) {
    return `failed: ${error instanceof Error ? error.message : String(error)}`;
  }
}
