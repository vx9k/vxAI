export interface TextContentPart {
  type: "text";
  text: string;
}

export interface ImageContentPart {
  type: "image_url";
  image_url: { url: string };
}

export type ChatContent = string | Array<TextContentPart | ImageContentPart>;

export interface ChatToolCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
}

export interface FunctionToolDefinition {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export interface ChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content?: ChatContent | null;
  tool_calls?: ChatToolCall[];
  tool_call_id?: string;
}

export const REASONING_EFFORTS = ["max", "xhigh", "high", "medium", "low", "minimal", "none"] as const;

export type ReasoningEffort = (typeof REASONING_EFFORTS)[number];

export interface ReasoningConfig {
  effort: ReasoningEffort;
  /** Ask OpenRouter not to return the reasoning text (it is still used internally). */
  exclude?: boolean;
}

export const SERVER_TOOL_NAMES = ["web_search", "datetime", "web_fetch"] as const;

export type ServerToolName = (typeof SERVER_TOOL_NAMES)[number];

export interface WebSearchToolOptions {
  maxResults?: number;
  maxUses?: number;
}

export interface ServerToolOptions {
  names: readonly ServerToolName[];
  webSearch?: WebSearchToolOptions;
  maxToolCalls?: number;
}

export interface OpenRouterUsage {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
}

export interface ChatResult {
  content: string;
  model: string;
  usage?: OpenRouterUsage;
  toolCalls?: ChatToolCall[];
  finishReason?: string;
}

export interface OpenRouterKeyInfo {
  label: string | null;
  limit: number | null;
  limitRemaining: number | null;
  usage: number | null;
  isFreeTier: boolean | null;
  expiresAt: string | null;
}

export interface OpenRouterOptions {
  apiKey: string;
  baseUrl?: string;
  defaultModel: string;
  timeoutMs?: number;
  maxRetries?: number;
  siteUrl?: string | null;
  siteName?: string | null;
  reasoning?: ReasoningConfig | null;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

export interface ChatRequest {
  messages: ChatMessage[];
  model?: string;
  temperature?: number;
  maxTokens?: number;
  sessionId?: string;
  /** Overrides the client default. Pass null to omit the reasoning field. */
  reasoning?: ReasoningConfig | null;
  /** OpenRouter server tools (web search, datetime, web fetch). */
  serverTools?: ServerToolOptions;
  /** Client-executed function tools. */
  tools?: FunctionToolDefinition[];
  toolChoice?: "auto" | "none" | "required";
  signal?: AbortSignal;
}

export class OpenRouterError extends Error {
  readonly status: number | null;
  readonly retryable: boolean;
  readonly retryAfterMs: number | null;

  constructor(
    message: string,
    options: { status?: number | null; retryable?: boolean; retryAfterMs?: number | null; cause?: unknown } = {},
  ) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = "OpenRouterError";
    this.status = options.status ?? null;
    this.retryable = options.retryable ?? false;
    this.retryAfterMs = options.retryAfterMs ?? null;
  }
}

const RETRYABLE_STATUS = new Set([408, 409, 425, 429, 500, 502, 503, 504]);

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseToolCalls(value: unknown): ChatToolCall[] {
  if (!Array.isArray(value)) return [];
  const calls: ChatToolCall[] = [];

  for (const raw of value) {
    if (!raw || typeof raw !== "object") continue;
    const record = raw as Record<string, unknown>;
    const fn = record.function;
    if (!fn || typeof fn !== "object") continue;
    const name = (fn as Record<string, unknown>).name;
    if (typeof name !== "string") continue;
    const args = (fn as Record<string, unknown>).arguments;
    calls.push({
      id: typeof record.id === "string" ? record.id : name,
      type: "function",
      function: {
        name,
        arguments: typeof args === "string" ? args : "{}",
      },
    });
  }

  return calls;
}

function buildServerTools(options: ServerToolOptions): Array<Record<string, unknown>> {
  const tools: Array<Record<string, unknown>> = [];

  if (options.names.includes("web_search")) {
    const parameters: Record<string, unknown> = {};
    if (options.webSearch?.maxResults !== undefined) parameters.max_results = options.webSearch.maxResults;
    if (options.webSearch?.maxUses !== undefined) parameters.max_uses = options.webSearch.maxUses;
    tools.push({
      type: "openrouter:web_search",
      ...(Object.keys(parameters).length > 0 ? { parameters } : {}),
    });
  }
  if (options.names.includes("datetime")) {
    tools.push({ type: "openrouter:datetime" });
  }
  if (options.names.includes("web_fetch")) {
    tools.push({ type: "openrouter:web_fetch" });
  }

  return tools;
}

function extractContent(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) {
    return value
      .map((part) => {
        if (typeof part === "string") return part;
        if (part && typeof part === "object" && "text" in part && typeof part.text === "string") {
          return part.text;
        }
        return "";
      })
      .join("");
  }
  return "";
}

function parseRetryAfter(headerValue: string | null): number | null {
  if (!headerValue) return null;
  const seconds = Number.parseFloat(headerValue);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.min(seconds * 1000, 30_000);
  const date = Date.parse(headerValue);
  if (Number.isFinite(date)) return Math.min(Math.max(0, date - Date.now()), 30_000);
  return null;
}

async function readErrorDetail(response: Response): Promise<string> {
  try {
    const text = await response.text();
    if (!text) return "";
    try {
      const parsed = JSON.parse(text) as { error?: { message?: string } | string; message?: string };
      if (typeof parsed.error === "string") return parsed.error;
      if (parsed.error && typeof parsed.error.message === "string") return parsed.error.message;
      if (typeof parsed.message === "string") return parsed.message;
      return "";
    } catch {
      return text.slice(0, 300);
    }
  } catch {
    return "";
  }
}

/** Minimal OpenRouter Chat Completions client built on fetch. */
export class OpenRouterClient {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly fetchImpl: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly defaultReasoning: ReasoningConfig | null;

  constructor(private readonly options: OpenRouterOptions) {
    if (!options.apiKey) throw new Error("OpenRouter API key is required");
    this.baseUrl = (options.baseUrl ?? "https://openrouter.ai/api/v1").replace(/\/+$/, "");
    this.timeoutMs = options.timeoutMs ?? 60_000;
    this.maxRetries = options.maxRetries ?? 1;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.sleep = options.sleep ?? defaultSleep;
    this.defaultReasoning = options.reasoning ?? null;
  }

  async chat(request: ChatRequest): Promise<ChatResult> {
    if (request.messages.length === 0) {
      throw new OpenRouterError("At least one message is required", { retryable: false });
    }

    const body: Record<string, unknown> = {
      model: request.model ?? this.options.defaultModel,
      messages: request.messages,
    };
    if (request.temperature !== undefined) body.temperature = request.temperature;
    if (request.maxTokens !== undefined) body.max_completion_tokens = request.maxTokens;
    if (request.sessionId) body.session_id = request.sessionId.slice(0, 256);

    const reasoning = request.reasoning !== undefined ? request.reasoning : this.defaultReasoning;
    if (reasoning) {
      body.reasoning = {
        effort: reasoning.effort,
        ...(reasoning.exclude ? { exclude: true } : {}),
      };
    }

    const tools: unknown[] = [];
    let hasServerTools = false;
    if (request.serverTools) {
      const serverTools = buildServerTools(request.serverTools);
      if (serverTools.length > 0) {
        tools.push(...serverTools);
        hasServerTools = true;
      }
    }
    if (request.tools?.length) tools.push(...request.tools);
    if (tools.length > 0) {
      body.tools = tools;
      if (hasServerTools && request.serverTools?.maxToolCalls !== undefined) {
        body.max_tool_calls = request.serverTools.maxToolCalls;
      }
    }
    if (request.toolChoice) body.tool_choice = request.toolChoice;

    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.options.apiKey}`,
      "Content-Type": "application/json",
    };
    if (this.options.siteUrl) headers["HTTP-Referer"] = this.options.siteUrl;
    if (this.options.siteName) headers["X-OpenRouter-Title"] = this.options.siteName;

    let lastError: OpenRouterError | null = null;

    for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
      try {
        const result = await this.attempt(body, headers, request.signal);
        return result;
      } catch (error) {
        const normalized =
          error instanceof OpenRouterError
            ? error
            : new OpenRouterError("OpenRouter request failed", { retryable: true, cause: error });
        lastError = normalized;

        if (!normalized.retryable || attempt >= this.maxRetries) break;

        const delay = Math.min(1000 * 2 ** attempt, 8000);
        await this.sleep(normalized.retryAfterMs ?? delay);
      }
    }

    throw lastError ?? new OpenRouterError("OpenRouter request failed");
  }

  /** Check the configured API key with GET /key and return safe key metadata. */
  async validateKey(signal?: AbortSignal): Promise<OpenRouterKeyInfo> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.options.apiKey}`,
    };
    if (this.options.siteUrl) headers["HTTP-Referer"] = this.options.siteUrl;
    if (this.options.siteName) headers["X-OpenRouter-Title"] = this.options.siteName;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    const onAbort = () => controller.abort();
    signal?.addEventListener("abort", onAbort, { once: true });

    try {
      let response: Response;
      try {
        response = await this.fetchImpl(`${this.baseUrl}/key`, {
          method: "GET",
          headers,
          signal: controller.signal,
        });
      } catch (error) {
        const isAbort = controller.signal.aborted;
        throw new OpenRouterError(isAbort ? "OpenRouter key check timed out" : "Could not reach OpenRouter", {
          retryable: !signal?.aborted,
          cause: error,
        });
      }

      if (!response.ok) {
        const detail = await readErrorDetail(response);
        const suffix = detail ? `: ${detail.slice(0, 300)}` : "";
        throw new OpenRouterError(`OpenRouter returned HTTP ${response.status}${suffix}`, {
          status: response.status,
          retryable: RETRYABLE_STATUS.has(response.status),
        });
      }

      let payload: unknown;
      try {
        payload = await response.json();
      } catch (error) {
        throw new OpenRouterError("OpenRouter returned invalid JSON", { retryable: false, cause: error });
      }

      const data = (payload as { data?: unknown }).data;
      if (!data || typeof data !== "object") {
        throw new OpenRouterError("OpenRouter returned invalid key information", { retryable: false });
      }
      const record = data as Record<string, unknown>;

      return {
        label: typeof record.label === "string" ? record.label : null,
        limit: typeof record.limit === "number" ? record.limit : null,
        limitRemaining: typeof record.limit_remaining === "number" ? record.limit_remaining : null,
        usage: typeof record.usage === "number" ? record.usage : null,
        isFreeTier: typeof record.is_free_tier === "boolean" ? record.is_free_tier : null,
        expiresAt: typeof record.expires_at === "string" ? record.expires_at : null,
      };
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    }
  }

  private async attempt(
    body: Record<string, unknown>,
    headers: Record<string, string>,
    externalSignal?: AbortSignal,
  ): Promise<ChatResult> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    const onAbort = () => controller.abort();
    externalSignal?.addEventListener("abort", onAbort, { once: true });

    try {
      let response: Response;
      try {
        response = await this.fetchImpl(`${this.baseUrl}/chat/completions`, {
          method: "POST",
          headers,
          body: JSON.stringify(body),
          signal: controller.signal,
        });
      } catch (error) {
        const isAbort = controller.signal.aborted;
        throw new OpenRouterError(isAbort ? "OpenRouter request timed out" : "Could not reach OpenRouter", {
          retryable: !externalSignal?.aborted,
          cause: error,
        });
      }

      if (!response.ok) {
        const retryAfter = parseRetryAfter(response.headers.get("retry-after"));
        const detail = await readErrorDetail(response);
        const suffix = detail ? `: ${detail.slice(0, 300)}` : "";
        throw new OpenRouterError(`OpenRouter returned HTTP ${response.status}${suffix}`, {
          status: response.status,
          retryable: RETRYABLE_STATUS.has(response.status) || retryAfter !== null,
          retryAfterMs: retryAfter,
        });
      }

      let payload: unknown;
      try {
        payload = await response.json();
      } catch (error) {
        throw new OpenRouterError("OpenRouter returned invalid JSON", { retryable: false, cause: error });
      }

      const data = payload as {
        model?: unknown;
        choices?: Array<{
          finish_reason?: unknown;
          message?: { content?: unknown; tool_calls?: unknown };
        }>;
        usage?: { prompt_tokens?: unknown; completion_tokens?: unknown; total_tokens?: unknown };
      };

      const choice = data.choices?.[0];
      const content = extractContent(choice?.message?.content).trim();
      const toolCalls = parseToolCalls(choice?.message?.tool_calls);
      if (!content && toolCalls.length === 0) {
        throw new OpenRouterError("OpenRouter returned an empty response", { retryable: false });
      }

      const usage: OpenRouterUsage = {};
      if (typeof data.usage?.prompt_tokens === "number") usage.promptTokens = data.usage.prompt_tokens;
      if (typeof data.usage?.completion_tokens === "number") usage.completionTokens = data.usage.completion_tokens;
      if (typeof data.usage?.total_tokens === "number") usage.totalTokens = data.usage.total_tokens;

      return {
        content,
        model: typeof data.model === "string" ? data.model : String(body.model),
        ...(Object.keys(usage).length > 0 ? { usage } : {}),
        ...(toolCalls.length > 0 ? { toolCalls } : {}),
        ...(typeof choice?.finish_reason === "string" ? { finishReason: choice.finish_reason } : {}),
      };
    } finally {
      clearTimeout(timer);
      externalSignal?.removeEventListener("abort", onAbort);
    }
  }
}
