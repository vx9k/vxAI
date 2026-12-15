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
          usage_daily: 1.5,
          usage_weekly: 7.5,
          usage_monthly: 20.5,
          limit_reset: "monthly",
          is_free_tier: false,
          expires_at: "2027-12-31T23:59:59Z",
          free_model_daily_requests: { remaining: 38 },
          allowed_data_regions: ["global", "europe"],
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
    usageDaily: 1.5,
    usageWeekly: 7.5,
    usageMonthly: 20.5,
    limitReset: "monthly",
    isFreeTier: false,
    expiresAt: "2027-12-31T23:59:59Z",
    freeModelRequestsRemaining: 38,
    allowedDataRegions: ["global", "europe"],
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

test("sends fallbacks, provider routing, transforms, service tier and prompt caching", async () => {
  let body: Record<string, unknown> = {};
  let headers: Record<string, string> = {};
  const client = new OpenRouterClient({
    apiKey: "k",
    defaultModel: "primary/model",
    models: ["fallback/a", "primary/model", "fallback/a"],
    provider: {
      order: ["anthropic", "openai"],
      allowFallbacks: false,
      dataCollection: "deny",
      zdr: true,
      sort: "latency",
      maxPrice: { prompt: 2 },
    },
    transforms: ["middle-out"],
    serviceTier: "priority",
    parallelToolCalls: false,
    promptCaching: true,
    categories: ["general-chat", "personal-agent"],
    appVisibility: "hidden",
    fetchImpl: async (_input, init) => {
      body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      headers = init?.headers as Record<string, string>;
      return jsonResponse(okBody);
    },
  });

  await client.chat({
    messages: [{ role: "user", content: "hi" }],
    responseFormat: {
      type: "json_schema",
      json_schema: { name: "reply", strict: true, schema: { type: "object" } },
    },
  });

  assert.deepEqual(body.models, ["primary/model", "fallback/a"]);
  assert.equal(body.model, undefined);
  assert.deepEqual(body.provider, {
    order: ["anthropic", "openai"],
    allow_fallbacks: false,
    data_collection: "deny",
    zdr: true,
    sort: "latency",
    max_price: { prompt: 2 },
  });
  assert.deepEqual(body.transforms, ["middle-out"]);
  assert.equal(body.service_tier, "priority");
  assert.equal(body.parallel_tool_calls, false);
  assert.deepEqual(body.cache_control, { type: "ephemeral" });
  assert.deepEqual(body.response_format, {
    type: "json_schema",
    json_schema: { name: "reply", strict: true, schema: { type: "object" } },
  });
  assert.equal(headers["X-OpenRouter-Categories"], "general-chat,personal-agent");
  assert.equal(headers["X-OpenRouter-App-Visibility"], "hidden");
});

test("lets a request override routing without mutating client defaults", async () => {
  const bodies: Array<Record<string, unknown>> = [];
  const client = new OpenRouterClient({
    apiKey: "k",
    defaultModel: "primary/model",
    models: ["default/fallback"],
    provider: { order: ["anthropic"] },
    serviceTier: "priority",
    fetchImpl: async (_input, init) => {
      bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return jsonResponse(okBody);
    },
  });

  await client.chat({
    messages: [{ role: "user", content: "hi" }],
    models: ["request/fallback"],
    provider: { only: ["openai"] },
    serviceTier: "flex",
    promptCaching: false,
  });
  await client.chat({ messages: [{ role: "user", content: "again" }] });

  assert.deepEqual(bodies[0]?.models, ["primary/model", "request/fallback"]);
  assert.deepEqual(bodies[0]?.provider, { only: ["openai"] });
  assert.equal(bodies[0]?.service_tier, "flex");
  assert.equal(bodies[0]?.cache_control, undefined);
  assert.deepEqual(bodies[1]?.models, ["primary/model", "default/fallback"]);
  assert.deepEqual(bodies[1]?.provider, { order: ["anthropic"] });
  assert.equal(bodies[1]?.service_tier, "priority");
});

test("forwards extended server-tool parameters", async () => {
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
    messages: [{ role: "user", content: "search" }],
    serverTools: {
      names: ["web_search", "datetime", "web_fetch"],
      webSearch: {
        engine: "exa",
        searchContextSize: "high",
        maxCharacters: 5000,
        maxTotalResults: 12,
        allowedDomains: ["example.com"],
        excludedDomains: ["spam.test"],
      },
      webFetch: { maxContentTokens: 1000, blockedDomains: ["private.test"] },
      datetime: { timezone: "Europe/London" },
      maxToolCalls: 4,
    },
  });

  assert.deepEqual(body.tools, [
    {
      type: "openrouter:web_search",
      parameters: {
        engine: "exa",
        search_context_size: "high",
        max_characters: 5000,
        max_total_results: 12,
        allowed_domains: ["example.com"],
        excluded_domains: ["spam.test"],
      },
    },
    { type: "openrouter:datetime", parameters: { timezone: "Europe/London" } },
    {
      type: "openrouter:web_fetch",
      parameters: { max_content_tokens: 1000, blocked_domains: ["private.test"] },
    },
  ]);
  assert.equal(body.max_tool_calls, 4);
});

test("parses cost, cache and reasoning usage details", async () => {
  const client = new OpenRouterClient({
    apiKey: "k",
    defaultModel: "m",
    fetchImpl: async () =>
      jsonResponse({
        model: "m",
        choices: [{ message: { content: "hi" }, finish_reason: "stop" }],
        usage: {
          prompt_tokens: 100,
          completion_tokens: 50,
          total_tokens: 150,
          cost: 0.0012,
          prompt_tokens_details: { cached_tokens: 40, cache_write_tokens: 10 },
          completion_tokens_details: { reasoning_tokens: 20 },
          cost_details: {
            upstream_inference_prompt_cost: 0.0008,
            upstream_inference_completions_cost: 0.0002,
          },
        },
      }),
  });

  const result = await client.chat({ messages: [{ role: "user", content: "hi" }] });
  assert.deepEqual(result.usage, {
    promptTokens: 100,
    completionTokens: 50,
    totalTokens: 150,
    costUsd: 0.0012,
    cachedTokens: 40,
    cacheWriteTokens: 10,
    reasoningTokens: 20,
    upstreamPromptCostUsd: 0.0008,
    upstreamCompletionCostUsd: 0.0002,
  });
});

test("retries a 402 in-flight budget response when Retry-After is present", async () => {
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
        return jsonResponse(
          { error: { message: "in flight budget", metadata: { limit_source: "openrouter_in_flight_budget" } } },
          { status: 402, headers: { "Retry-After": "1" } },
        );
      }
      return jsonResponse(okBody);
    },
  });

  const result = await client.chat({ messages: [{ role: "user", content: "hi" }] });
  assert.equal(result.content, "Hello from the AI!");
  assert.equal(calls, 2);
  assert.deepEqual(sleeps, [1000]);
});

test("exposes typed error metadata and does not retry a budget block", async () => {
  let calls = 0;
  const client = new OpenRouterClient({
    apiKey: "k",
    defaultModel: "m",
    maxRetries: 2,
    fetchImpl: async () => {
      calls += 1;
      return jsonResponse(
        {
          error: {
            message: "budget spent",
            metadata: { error_type: "guardrail", limit_source: "openrouter_key_limit" },
          },
        },
        { status: 403 },
      );
    },
  });

  await assert.rejects(
    () => client.chat({ messages: [{ role: "user", content: "hi" }] }),
    (error: unknown) => {
      assert.ok(error instanceof OpenRouterError);
      assert.equal(error.status, 403);
      assert.equal(error.type, "guardrail");
      assert.equal(error.limitSource, "openrouter_key_limit");
      assert.equal(error.retryable, false);
      return true;
    },
  );
  assert.equal(calls, 1);
});

test("explains a response that spent the whole budget on reasoning", async () => {
  const client = new OpenRouterClient({
    apiKey: "k",
    defaultModel: "m",
    fetchImpl: async () =>
      jsonResponse({
        model: "m",
        choices: [{ message: { content: null }, finish_reason: "length" }],
        usage: { completion_tokens: 300, completion_tokens_details: { reasoning_tokens: 299 } },
      }),
  });

  await assert.rejects(
    () => client.chat({ messages: [{ role: "user", content: "hi" }] }),
    /reasoning/i,
  );
});

test("returns a refusal instead of treating it as an empty response", async () => {
  const client = new OpenRouterClient({
    apiKey: "k",
    defaultModel: "m",
    fetchImpl: async () =>
      jsonResponse({
        model: "m",
        choices: [{ message: { content: null, refusal: "i can't help with that" }, finish_reason: "stop" }],
      }),
  });

  const result = await client.chat({ messages: [{ role: "user", content: "hi" }] });
  assert.equal(result.content, "i can't help with that");
});

test("fetches one model and parses catalog metadata", async () => {
  let captured: { url: string; init: RequestInit } | null = null;
  const client = new OpenRouterClient({
    apiKey: "k",
    defaultModel: "m",
    fetchImpl: async (input, init) => {
      captured = { url: String(input), init: init ?? {} };
      return jsonResponse({
        data: {
          id: "openai/gpt-4",
          name: "GPT-4",
          context_length: 8192,
          architecture: { input_modalities: ["text", "image"], output_modalities: ["text"] },
          pricing: { prompt: "0.00003", completion: "0.00006" },
          supported_parameters: ["temperature", "tools"],
          top_provider: { max_completion_tokens: 4096 },
        },
      });
    },
  });

  const info = await client.fetchModel("openai/gpt-4");
  assert.ok(captured);
  const { url, init } = captured as { url: string; init: RequestInit };
  assert.equal(url, "https://openrouter.ai/api/v1/model/openai/gpt-4");
  assert.equal((init.headers as Record<string, string>).Authorization, "Bearer k");
  assert.deepEqual(info, {
    id: "openai/gpt-4",
    name: "GPT-4",
    contextLength: 8192,
    maxCompletionTokens: 4096,
    promptPricePerToken: 0.00003,
    completionPricePerToken: 0.00006,
    inputModalities: ["text", "image"],
    outputModalities: ["text"],
    supportedParameters: ["temperature", "tools"],
  });
});

test("fetchModel keeps a 404 actionable and rejects malformed slugs", async () => {
  const client = new OpenRouterClient({
    apiKey: "k",
    defaultModel: "m",
    fetchImpl: async () => jsonResponse({ error: { message: "not found" } }, { status: 404 }),
  });

  await assert.rejects(
    () => client.fetchModel("missing/model"),
    (error: unknown) => {
      assert.ok(error instanceof OpenRouterError);
      assert.equal(error.status, 404);
      assert.equal(error.retryable, false);
      return true;
    },
  );
  await assert.rejects(() => client.fetchModel("no-slash"), /Invalid OpenRouter model slug/);
});

test("aborts a retry wait when the caller cancels", async () => {
  const controller = new AbortController();
  let calls = 0;
  const client = new OpenRouterClient({
    apiKey: "k",
    defaultModel: "m",
    maxRetries: 2,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, Math.min(ms, 50))),
    fetchImpl: async () => {
      calls += 1;
      return jsonResponse({ error: { message: "rate limited" } }, { status: 429, headers: { "Retry-After": "5" } });
    },
  });

  setTimeout(() => controller.abort(), 10);
  await assert.rejects(
    () => client.chat({ messages: [{ role: "user", content: "hi" }], signal: controller.signal }),
    /aborted/i,
  );
  assert.equal(calls, 1);
});
