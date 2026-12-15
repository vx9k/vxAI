import assert from "node:assert/strict";
import { test } from "node:test";
import { OpenRouterClient, OpenRouterError } from "../src/openrouter.js";

function jsonResponse(body: unknown, init: { status?: number; headers?: Record<string, string> } = {}) {
  return new Response(JSON.stringify(body), {
    status: init.status ?? 200,
    headers: { "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
}

const okBody = {
  model: "openrouter/free",
  choices: [{ message: { content: "Hello from the AI!" } }],
  usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
};

test("sends a correct chat completion request and parses the response", async () => {
  let captured: { url: string; init: RequestInit } | null = null;
  const client = new OpenRouterClient({
    apiKey: "test-key",
    defaultModel: "openrouter/free",
    siteUrl: "https://example.com",
    siteName: "vxAI Test",
    fetchImpl: async (input, init) => {
      captured = { url: String(input), init: init ?? {} };
      return jsonResponse(okBody);
    },
  });

  const result = await client.chat({
    messages: [{ role: "user", content: "hi" }],
    temperature: 0.7,
    maxTokens: 200,
    sessionId: "channel-1",
  });

  assert.equal(result.content, "Hello from the AI!");
  assert.equal(result.model, "openrouter/free");
  assert.equal(result.usage?.totalTokens, 15);

  assert.ok(captured);
  const { url, init } = captured as { url: string; init: RequestInit };
  assert.equal(url, "https://openrouter.ai/api/v1/chat/completions");
  assert.equal(init.method, "POST");
  const headers = init.headers as Record<string, string>;
  assert.equal(headers.Authorization, "Bearer test-key");
  assert.equal(headers["HTTP-Referer"], "https://example.com");
  assert.equal(headers["X-OpenRouter-Title"], "vxAI Test");

  const body = JSON.parse(String(init.body)) as Record<string, unknown>;
  assert.equal(body.model, "openrouter/free");
  assert.equal(body.temperature, 0.7);
  assert.equal(body.max_completion_tokens, 200);
  assert.equal(body.session_id, "channel-1");
  assert.equal(body.reasoning, undefined);
});

test("sends low reasoning with exclude and allows request overrides", async () => {
  const bodies: Array<Record<string, unknown>> = [];
  const client = new OpenRouterClient({
    apiKey: "k",
    defaultModel: "deepseek/deepseek-v4.1-flash",
    reasoning: { effort: "low", exclude: true },
    fetchImpl: async (_input, init) => {
      bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return jsonResponse(okBody);
    },
  });

  await client.chat({ messages: [{ role: "user", content: "hi" }] });
  assert.deepEqual(bodies[0]?.reasoning, { effort: "low", exclude: true });

  await client.chat({ messages: [{ role: "user", content: "hi" }], reasoning: { effort: "high" } });
  assert.deepEqual(bodies[1]?.reasoning, { effort: "high" });

  await client.chat({ messages: [{ role: "user", content: "hi" }], reasoning: null });
  assert.equal(bodies[2]?.reasoning, undefined);
});

test("passes image content parts through to OpenRouter", async () => {
  let body: Record<string, unknown> = {};
  const client = new OpenRouterClient({
    apiKey: "k",
    defaultModel: "vision/model",
    fetchImpl: async (_input, init) => {
      body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return jsonResponse(okBody);
    },
  });

  await client.chat({
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: "what is this?" },
          { type: "image_url", image_url: { url: "https://cdn.example.com/cat.png" } },
        ],
      },
    ],
  });

  assert.deepEqual((body.messages as Array<{ content: unknown }>)[0]?.content, [
    { type: "text", text: "what is this?" },
    { type: "image_url", image_url: { url: "https://cdn.example.com/cat.png" } },
  ]);
});

test("supports array content parts", async () => {
  const client = new OpenRouterClient({
    apiKey: "k",
    defaultModel: "m",
    fetchImpl: async () =>
      jsonResponse({ name: "m", choices: [{ message: { content: [{ type: "text", text: "part " }, { type: "text", text: "two" }] } }], model: "m" }),
  });
  const result = await client.chat({ messages: [{ role: "user", content: "hi" }] });
  assert.equal(result.content, "part two");
});

test("retries on 429 using Retry-After", async () => {
  const sleeps: number[] = [];
  let calls = 0;
  const client = new OpenRouterClient({
    apiKey: "k",
    defaultModel: "m",
    maxRetries: 1,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    fetchImpl: async () => {
      calls += 1;
      if (calls === 1) {
        return jsonResponse({ error: { message: "rate limited" } }, { status: 429, headers: { "Retry-After": "2" } });
      }
      return jsonResponse(okBody);
    },
  });

  const result = await client.chat({ messages: [{ role: "user", content: "hi" }] });
  assert.equal(result.content, "Hello from the AI!");
  assert.equal(calls, 2);
  assert.deepEqual(sleeps, [2000]);
});

test("does not retry on 401 and does not leak the API key", async () => {
  let calls = 0;
  const client = new OpenRouterClient({
    apiKey: "super-secret-key",
    defaultModel: "m",
    maxRetries: 2,
    fetchImpl: async () => {
      calls += 1;
      return jsonResponse({ error: { message: "invalid api key" } }, { status: 401 });
    },
  });

  await assert.rejects(
    () => client.chat({ messages: [{ role: "user", content: "hi" }] }),
    (error: unknown) => {
      assert.ok(error instanceof OpenRouterError);
      assert.equal(error.status, 401);
      assert.equal(error.retryable, false);
      assert.ok(!error.message.includes("super-secret-key"));
      return true;
    },
  );
  assert.equal(calls, 1);
});

test("rejects empty model responses", async () => {
  const client = new OpenRouterClient({
    apiKey: "k",
    defaultModel: "m",
    fetchImpl: async () => jsonResponse({ model: "m", choices: [{ message: { content: "   " } }] }),
  });

  await assert.rejects(
    () => client.chat({ messages: [{ role: "user", content: "hi" }] }),
    /empty response/,
  );
});

test("times out slow requests", async () => {
  const client = new OpenRouterClient({
    apiKey: "k",
    defaultModel: "m",
    timeoutMs: 15,
    maxRetries: 0,
    fetchImpl: (_input, init) =>
      new Promise<Response>((_resolve, reject) => {
        const signal = init?.signal;
        signal?.addEventListener("abort", () => reject(new Error("aborted")));
      }),
  });

  await assert.rejects(
    () => client.chat({ messages: [{ role: "user", content: "hi" }] }),
    /timed out/,
  );
});

test("requires at least one message", async () => {
  const client = new OpenRouterClient({ apiKey: "k", defaultModel: "m", fetchImpl: async () => jsonResponse(okBody) });
  await assert.rejects(() => client.chat({ messages: [] }), /At least one message/);
});

test("parses local tool calls and accepts empty text when tools are called", async () => {
  const client = new OpenRouterClient({
    apiKey: "k",
    defaultModel: "m",
    fetchImpl: async () =>
      jsonResponse({
        model: "m",
        choices: [
          {
            finish_reason: "tool_calls",
            message: {
              content: null,
              tool_calls: [
                {
                  id: "call_1",
                  type: "function",
                  function: { name: "react", arguments: '{"emoji":"🐱"}' },
                },
              ],
            },
          },
        ],
      }),
  });

  const result = await client.chat({ messages: [{ role: "user", content: "react" }] });
  assert.equal(result.content, "");
  assert.equal(result.finishReason, "tool_calls");
  assert.deepEqual(result.toolCalls, [
    {
      id: "call_1",
      type: "function",
      function: { name: "react", arguments: '{"emoji":"🐱"}' },
    },
  ]);
});

test("sends local function tools and combines them with server tools", async () => {
  let body: Record<string, unknown> = {};
  const client = new OpenRouterClient({
    apiKey: "k",
    defaultModel: "m",
    fetchImpl: async (_input, init) => {
      body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return jsonResponse(okBody);
    },
  });

  await client.chat({
    messages: [{ role: "user", content: "pin this" }],
    serverTools: { names: ["web_search"], webSearch: { maxResults: 2 }, maxToolCalls: 3 },
    tools: [
      {
        type: "function",
        function: {
          name: "pin_message",
          description: "pin the replied message",
          parameters: { type: "object", properties: {}, additionalProperties: false },
        },
      },
    ],
  });

  const tools = body.tools as Array<{ type: string; function?: { name?: string } }>;
  assert.equal(tools.length, 2);
  assert.equal(tools[0]?.type, "openrouter:web_search");
  assert.equal(tools[1]?.type, "function");
  assert.equal(tools[1]?.function?.name, "pin_message");
  assert.equal(body.max_tool_calls, 3);
});

test("adds OpenRouter server tools and tool limits to the request", async () => {
  let body: Record<string, unknown> = {};
  const client = new OpenRouterClient({
    apiKey: "k",
    defaultModel: "deepseek/deepseek-v4.1-flash",
    fetchImpl: async (_input, init) => {
      body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return jsonResponse(okBody);
    },
  });

  await client.chat({
    messages: [{ role: "user", content: "what happened in the news today?" }],
    serverTools: {
      names: ["web_search", "datetime", "web_fetch"],
      webSearch: { maxResults: 3, maxUses: 1 },
      maxToolCalls: 2,
    },
  });

  assert.deepEqual(body.tools, [
    { type: "openrouter:web_search", parameters: { max_results: 3, max_uses: 1 } },
    { type: "openrouter:datetime" },
    { type: "openrouter:web_fetch" },
  ]);
  assert.equal(body.max_tool_calls, 2);
});

test("omits server tools and their limits when none are configured", async () => {
  let body: Record<string, unknown> = {};
  const client = new OpenRouterClient({
    apiKey: "k",
    defaultModel: "m",
    fetchImpl: async (_input, init) => {
      body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return jsonResponse(okBody);
    },
  });

  await client.chat({ messages: [{ role: "user", content: "hi" }], serverTools: { names: [], maxToolCalls: 5 } });
  assert.equal(body.tools, undefined);
  assert.equal(body.max_tool_calls, undefined);
});

test("validates the API key through /key and parses key info", async () => {
  let captured: { url: string; init: RequestInit } | null = null;
  const client = new OpenRouterClient({
    apiKey: "valid-key",
    defaultModel: "m",
    fetchImpl: async (input, init) => {
      captured = { url: String(input), init: init ?? {} };
      return jsonResponse({
        data: {
          label: "my key",
          limit: 100,
          limit_remaining: 42.5,
          usage: 57.5,
          is_free_tier: false,
          expires_at: "2027-12-31T23:59:59Z",
        },
      });
    },
  });

  const info = await client.validateKey();
  assert.ok(captured);
  const { url, init } = captured as { url: string; init: RequestInit };
  assert.equal(url, "https://openrouter.ai/api/v1/key");
  assert.equal(init.method, "GET");
  assert.equal((init.headers as Record<string, string>).Authorization, "Bearer valid-key");
  assert.deepEqual(info, {
    label: "my key",
    limit: 100,
    limitRemaining: 42.5,
    usage: 57.5,
    isFreeTier: false,
    expiresAt: "2027-12-31T23:59:59Z",
  });
});

test("validateKey reports a revoked or typo'd key as a 401", async () => {
  const client = new OpenRouterClient({
    apiKey: "typo-key",
    defaultModel: "m",
    fetchImpl: async () => jsonResponse({ error: { message: "User not found." } }, { status: 401 }),
  });

  await assert.rejects(
    () => client.validateKey(),
    (error: unknown) => {
      assert.ok(error instanceof OpenRouterError);
      assert.equal(error.status, 401);
      assert.match(error.message, /401/);
      assert.match(error.message, /User not found/);
      assert.ok(!error.message.includes("typo-key"));
      return true;
    },
  );
});

test("validateKey rejects malformed /key responses", async () => {
  const client = new OpenRouterClient({
    apiKey: "k",
    defaultModel: "m",
    fetchImpl: async () => jsonResponse({ nope: true }),
  });
  await assert.rejects(() => client.validateKey(), /invalid key information/);
});
