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
  effort?: ReasoningEffort;
  /** Direct reasoning-token budget for models that support it. */
  maxTokens?: number;
  /** Enable reasoning with the provider default (usually medium effort). */
  enabled?: boolean;
  /** Ask OpenRouter not to return the reasoning text (it is still used internally). */
  exclude?: boolean;
}

export const PROVIDER_SORTS = ["price", "throughput", "latency"] as const;
export type ProviderSort = (typeof PROVIDER_SORTS)[number];

export const DATA_COLLECTION_POLICIES = ["allow", "deny"] as const;
export type DataCollectionPolicy = (typeof DATA_COLLECTION_POLICIES)[number];

export const SERVICE_TIERS = ["auto", "default", "flex", "priority", "fast", "ultrafast", "scale"] as const;
export type ServiceTier = (typeof SERVICE_TIERS)[number];

export const TRANSFORMS = ["middle-out"] as const;
export type Transform = (typeof TRANSFORMS)[number];

export const APP_VISIBILITIES = ["public", "hidden"] as const;
export type AppVisibility = (typeof APP_VISIBILITIES)[number];

/** Subset of OpenRouter provider preferences that is useful for a chat bot. */
export interface ProviderPreferences {
  order?: string[];
  only?: string[];
  ignore?: string[];
  allowFallbacks?: boolean;
  requireParameters?: boolean;
  dataCollection?: DataCollectionPolicy;
  zdr?: boolean;
  sort?: ProviderSort | { by: ProviderSort; partition?: "model" | "none" };
  quantizations?: string[];
  maxPrice?: { prompt?: number; completion?: number; request?: number; image?: number };
  preferredMinThroughput?: number | { p50?: number; p75?: number; p90?: number; p99?: number };
  preferredMaxLatency?: number | { p50?: number; p75?: number; p90?: number; p99?: number };
}

export interface ResponseFormat {
  type: "json_object" | "json_schema";
  json_schema?: {
    name: string;
    strict?: boolean;
    schema: Record<string, unknown>;
  };
}

export interface OpenRouterPlugin {
  id: string;
  [key: string]: unknown;
}

export const SERVER_TOOL_NAMES = ["web_search", "datetime", "web_fetch"] as const;

export type ServerToolName = (typeof SERVER_TOOL_NAMES)[number];

export const WEB_SEARCH_ENGINES = ["auto", "native", "exa", "firecrawl", "parallel", "perplexity"] as const;
export type WebSearchEngine = (typeof WEB_SEARCH_ENGINES)[number];
export const WEB_SEARCH_CONTEXT_SIZES = ["low", "medium", "high"] as const;
export type WebSearchContextSize = (typeof WEB_SEARCH_CONTEXT_SIZES)[number];

export interface WebSearchToolOptions {
  maxResults?: number;
  maxUses?: number;
  maxTotalResults?: number;
  engine?: WebSearchEngine;
  searchContextSize?: WebSearchContextSize;
  maxCharacters?: number;
  allowedDomains?: string[];
  excludedDomains?: string[];
}

export interface WebFetchToolOptions {
  maxUses?: number;
  maxContentTokens?: number;
  allowedDomains?: string[];
  blockedDomains?: string[];
}

export interface DatetimeToolOptions {
  /** IANA timezone name, for example Europe/London. Defaults to UTC. */
  timezone?: string;
}

export interface ServerToolOptions {
  names: readonly ServerToolName[];
  webSearch?: WebSearchToolOptions;
  webFetch?: WebFetchToolOptions;
  datetime?: DatetimeToolOptions;
  maxToolCalls?: number;
}

export interface OpenRouterUsage {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
  /** Cost in credits (USD) reported by OpenRouter. */
  costUsd?: number;
  cachedTokens?: number;
  cacheWriteTokens?: number;
  reasoningTokens?: number;
  upstreamPromptCostUsd?: number;
  upstreamCompletionCostUsd?: number;
}

export interface ChatResult {
  content: string;
  model: string;
  usage?: OpenRouterUsage;
  toolCalls?: ChatToolCall[];
  finishReason?: string;
  nativeFinishReason?: string;
  /** OpenRouter generation id from X-Generation-Id, useful for support/logs. */
  generationId?: string;
}

export interface OpenRouterKeyInfo {
  label: string | null;
  limit: number | null;
  limitRemaining: number | null;
  usage: number | null;
  usageDaily: number | null;
  usageWeekly: number | null;
  usageMonthly: number | null;
  limitReset: string | null;
  isFreeTier: boolean | null;
  expiresAt: string | null;
  freeModelRequestsRemaining: number | null;
  allowedDataRegions: string[] | null;
}

export interface OpenRouterModelInfo {
  id: string;
  name: string | null;
  contextLength: number | null;
  maxCompletionTokens: number | null;
  promptPricePerToken: number | null;
  completionPricePerToken: number | null;
  inputModalities: string[];
  outputModalities: string[];
  supportedParameters: string[];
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
  /** Extra models tried in order if the primary model fails. */
  models?: string[];
  provider?: ProviderPreferences | null;
  transforms?: Transform[];
  plugins?: OpenRouterPlugin[];
  serviceTier?: ServiceTier | null;
  parallelToolCalls?: boolean;
  promptCaching?: boolean;
  categories?: string[];
  appVisibility?: AppVisibility | null;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

export interface ChatRequest {
  messages: ChatMessage[];
  model?: string;
  /** Overrides the client default fallback list. */
  models?: string[];
  temperature?: number;
  maxTokens?: number;
  sessionId?: string;
  /** Overrides the client default. Pass null to omit the reasoning field. */
  reasoning?: ReasoningConfig | null;
  provider?: ProviderPreferences | null;
  transforms?: Transform[];
  plugins?: OpenRouterPlugin[];
  serviceTier?: ServiceTier | null;
  parallelToolCalls?: boolean;
  promptCaching?: boolean;
  responseFormat?: ResponseFormat;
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
  /** OpenRouter error.type / error.metadata.error_type when present. */
  readonly type: string | null;
  /** Budget or credit source from error.metadata.limit_source. */
  readonly limitSource: string | null;

  constructor(
    message: string,
    options: {
      status?: number | null;
      retryable?: boolean;
      retryAfterMs?: number | null;
      type?: string | null;
      limitSource?: string | null;
      cause?: unknown;
    } = {},
  ) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = "OpenRouterError";
    this.status = options.status ?? null;
    this.retryable = options.retryable ?? false;
    this.retryAfterMs = options.retryAfterMs ?? null;
    this.type = options.type ?? null;
    this.limitSource = options.limitSource ?? null;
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

function compactObject(value: Record<string, unknown>): Record<string, unknown> | undefined {
  const result: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (entry !== undefined && entry !== null) result[key] = entry;
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

/** Deduplicate fallback models and keep the list bounded. */
function uniqueModels(models: string[], primary: string): string[] {
  const seen = new Set([primary]);
  const result: string[] = [];
  for (const raw of models) {
    const model = raw.trim();
    if (!model || seen.has(model)) continue;
    seen.add(model);
    result.push(model);
    if (result.length >= 9) break;
  }
  return result;
}

function buildServerTools(options: ServerToolOptions): Array<Record<string, unknown>> {
  const tools: Array<Record<string, unknown>> = [];

  if (options.names.includes("web_search")) {
    const parameters = compactObject({
      max_results: options.webSearch?.maxResults,
      max_uses: options.webSearch?.maxUses,
      max_total_results: options.webSearch?.maxTotalResults,
      engine: options.webSearch?.engine,
      search_context_size: options.webSearch?.searchContextSize,
      max_characters: options.webSearch?.maxCharacters,
      allowed_domains: options.webSearch?.allowedDomains,
      excluded_domains: options.webSearch?.excludedDomains,
    });
    tools.push({
      type: "openrouter:web_search",
      ...(parameters ? { parameters } : {}),
    });
  }
  if (options.names.includes("datetime")) {
    const parameters = compactObject({ timezone: options.datetime?.timezone });
    tools.push({
      type: "openrouter:datetime",
      ...(parameters ? { parameters } : {}),
    });
  }
  if (options.names.includes("web_fetch")) {
    const parameters = compactObject({
      max_uses: options.webFetch?.maxUses,
      max_content_tokens: options.webFetch?.maxContentTokens,
      allowed_domains: options.webFetch?.allowedDomains,
      blocked_domains: options.webFetch?.blockedDomains,
    });
    tools.push({
      type: "openrouter:web_fetch",
      ...(parameters ? { parameters } : {}),
    });
  }

  return tools;
}

function buildProviderPreferences(
  preferences: ProviderPreferences | null | undefined,
): Record<string, unknown> | undefined {
  if (!preferences) return undefined;
  const maxPrice = compactObject({
    prompt: preferences.maxPrice?.prompt,
    completion: preferences.maxPrice?.completion,
    request: preferences.maxPrice?.request,
    image: preferences.maxPrice?.image,
  });
  return compactObject({
    order: preferences.order,
    only: preferences.only,
    ignore: preferences.ignore,
    allow_fallbacks: preferences.allowFallbacks,
    require_parameters: preferences.requireParameters,
    data_collection: preferences.dataCollection,
    zdr: preferences.zdr,
    sort: preferences.sort,
    quantizations: preferences.quantizations,
    max_price: maxPrice,
    preferred_min_throughput: preferences.preferredMinThroughput,
    preferred_max_latency: preferences.preferredMaxLatency,
  });
}

function buildReasoning(config: ReasoningConfig): Record<string, unknown> | undefined {
  return compactObject({
    effort: config.effort,
    max_tokens: config.maxTokens,
    enabled: config.enabled,
    exclude: config.exclude,
  });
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

interface OpenRouterErrorBody {
  message: string;
  type: string | null;
  limitSource: string | null;
}

async function readErrorBody(response: Response): Promise<OpenRouterErrorBody> {
  const empty: OpenRouterErrorBody = { message: "", type: null, limitSource: null };
  try {
    const text = await response.text();
    if (!text) return empty;
    try {
      const parsed = JSON.parse(text) as {
        error?: unknown;
        message?: unknown;
      };
      const error = parsed.error;
      if (typeof error === "string") return { ...empty, message: error };
      if (error && typeof error === "object") {
        const record = error as {
          message?: unknown;
          type?: unknown;
          metadata?: { error_type?: unknown; limit_source?: unknown };
        };
        const message = typeof record.message === "string" ? record.message : "";
        const type =
          typeof record.type === "string"
            ? record.type
            : typeof record.metadata?.error_type === "string"
              ? record.metadata.error_type
              : null;
        const limitSource =
          typeof record.metadata?.limit_source === "string" ? record.metadata.limit_source : null;
        return { message, type, limitSource };
      }
      if (typeof parsed.message === "string") return { ...empty, message: parsed.message };
      return empty;
    } catch {
      return { ...empty, message: text.slice(0, 300) };
    }
  } catch {
    return empty;
  }
}

function numberField(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function parseUsage(value: unknown): OpenRouterUsage | undefined {
  if (!value || typeof value !== "object") return undefined;
  const usage = value as {
    prompt_tokens?: unknown;
    completion_tokens?: unknown;
    total_tokens?: unknown;
    cost?: unknown;
    prompt_tokens_details?: { cached_tokens?: unknown; cache_write_tokens?: unknown };
    completion_tokens_details?: { reasoning_tokens?: unknown };
    cost_details?: {
      upstream_inference_prompt_cost?: unknown;
      upstream_inference_completions_cost?: unknown;
    };
  };

  const parsed: OpenRouterUsage = {};
  const promptTokens = numberField(usage.prompt_tokens);
  const completionTokens = numberField(usage.completion_tokens);
  const totalTokens = numberField(usage.total_tokens);
  const costUsd = numberField(usage.cost);
  const cachedTokens = numberField(usage.prompt_tokens_details?.cached_tokens);
  const cacheWriteTokens = numberField(usage.prompt_tokens_details?.cache_write_tokens);
  const reasoningTokens = numberField(usage.completion_tokens_details?.reasoning_tokens);
  const upstreamPromptCostUsd = numberField(usage.cost_details?.upstream_inference_prompt_cost);
  const upstreamCompletionCostUsd = numberField(usage.cost_details?.upstream_inference_completions_cost);

  if (promptTokens !== undefined) parsed.promptTokens = promptTokens;
  if (completionTokens !== undefined) parsed.completionTokens = completionTokens;
  if (totalTokens !== undefined) parsed.totalTokens = totalTokens;
  if (costUsd !== undefined) parsed.costUsd = costUsd;
  if (cachedTokens !== undefined) parsed.cachedTokens = cachedTokens;
  if (cacheWriteTokens !== undefined) parsed.cacheWriteTokens = cacheWriteTokens;
  if (reasoningTokens !== undefined) parsed.reasoningTokens = reasoningTokens;
  if (upstreamPromptCostUsd !== undefined) parsed.upstreamPromptCostUsd = upstreamPromptCostUsd;
  if (upstreamCompletionCostUsd !== undefined) parsed.upstreamCompletionCostUsd = upstreamCompletionCostUsd;

  return Object.keys(parsed).length > 0 ? parsed : undefined;
}

function parseModelInfo(value: unknown, fallbackId: string): OpenRouterModelInfo {
  const data = value && typeof value === "object" && "data" in value ? (value as { data?: unknown }).data : value;
  const record = data && typeof data === "object" ? (data as Record<string, unknown>) : {};
  const architecture =
    record.architecture && typeof record.architecture === "object"
      ? (record.architecture as Record<string, unknown>)
      : {};
  const pricing =
    record.pricing && typeof record.pricing === "object"
      ? (record.pricing as Record<string, unknown>)
      : {};
  const topProvider =
    record.top_provider && typeof record.top_provider === "object"
      ? (record.top_provider as Record<string, unknown>)
      : {};

  const stringArray = (entry: unknown): string[] =>
    Array.isArray(entry) ? entry.filter((item): item is string => typeof item === "string") : [];
  const price = (entry: unknown): number | null => {
    const parsed = typeof entry === "string" ? Number.parseFloat(entry) : numberField(entry);
    return parsed !== undefined && Number.isFinite(parsed) ? parsed : null;
  };

  return {
    id: typeof record.id === "string" ? record.id : fallbackId,
    name: typeof record.name === "string" ? record.name : null,
    contextLength: numberField(record.context_length) ?? null,
    maxCompletionTokens: numberField(topProvider.max_completion_tokens) ?? null,
    promptPricePerToken: price(pricing.prompt),
    completionPricePerToken: price(pricing.completion),
    inputModalities: stringArray(architecture.input_modalities),
    outputModalities: stringArray(architecture.output_modalities),
    supportedParameters: stringArray(record.supported_parameters),
  };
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

    const primaryModel = request.model ?? this.options.defaultModel;
    const body: Record<string, unknown> = { messages: request.messages };

    const fallbacks = uniqueModels(request.models ?? this.options.models ?? [], primaryModel);
    if (fallbacks.length > 0) {
      // OpenRouter's fallback form uses the priority list as the model selector.
      body.models = [primaryModel, ...fallbacks];
    } else {
      body.model = primaryModel;
    }

    if (request.temperature !== undefined) body.temperature = request.temperature;
    if (request.maxTokens !== undefined) body.max_completion_tokens = request.maxTokens;
    if (request.sessionId) body.session_id = request.sessionId.slice(0, 256);

    const reasoning = request.reasoning !== undefined ? request.reasoning : this.defaultReasoning;
    if (reasoning) {
      const reasoningBody = buildReasoning(reasoning);
      if (reasoningBody) body.reasoning = reasoningBody;
    }

    const provider = buildProviderPreferences(
      request.provider !== undefined ? request.provider : this.options.provider,
    );
    if (provider) body.provider = provider;

    const transforms = request.transforms ?? this.options.transforms;
    if (transforms && transforms.length > 0) body.transforms = transforms;

    const plugins = request.plugins ?? this.options.plugins;
    if (plugins && plugins.length > 0) body.plugins = plugins;

    const serviceTier =
      request.serviceTier !== undefined ? request.serviceTier : this.options.serviceTier;
    if (serviceTier) body.service_tier = serviceTier;

    const parallelToolCalls =
      request.parallelToolCalls !== undefined
        ? request.parallelToolCalls
        : this.options.parallelToolCalls;
    if (parallelToolCalls !== undefined) body.parallel_tool_calls = parallelToolCalls;

    const promptCaching =
      request.promptCaching !== undefined ? request.promptCaching : this.options.promptCaching;
    if (promptCaching) body.cache_control = { type: "ephemeral" };

    if (request.responseFormat) body.response_format = request.responseFormat;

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
    if (this.options.categories && this.options.categories.length > 0) {
      headers["X-OpenRouter-Categories"] = this.options.categories.slice(0, 2).join(",");
    }
    if (this.options.appVisibility === "hidden") {
      headers["X-OpenRouter-App-Visibility"] = "hidden";
    }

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
        if (request.signal?.aborted) break;

        const delay = Math.min(1000 * 2 ** attempt, 8000);
        await this.wait(normalized.retryAfterMs ?? delay, request.signal);
        if (request.signal?.aborted) break;
      }
    }

    if (request.signal?.aborted) {
      throw new OpenRouterError("OpenRouter request aborted", { retryable: false });
    }
    throw lastError ?? new OpenRouterError("OpenRouter request failed");
  }

  /** Wait for a retry delay, resolving early when the caller aborts. */
  private async wait(ms: number, signal?: AbortSignal): Promise<void> {
    if (!signal) {
      await this.sleep(ms);
      return;
    }
    if (signal.aborted) return;

    let onAbort: (() => void) | null = null;
    const aborted = new Promise<void>((resolve) => {
      onAbort = () => resolve();
      signal.addEventListener("abort", onAbort, { once: true });
    });
    try {
      await Promise.race([this.sleep(ms), aborted]);
    } finally {
      if (onAbort) signal.removeEventListener("abort", onAbort);
    }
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
        const detail = await readErrorBody(response);
        const suffix = detail.message ? `: ${detail.message.slice(0, 300)}` : "";
        throw new OpenRouterError(`OpenRouter returned HTTP ${response.status}${suffix}`, {
          status: response.status,
          retryable: RETRYABLE_STATUS.has(response.status),
          type: detail.type,
          limitSource: detail.limitSource,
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
        usageDaily: typeof record.usage_daily === "number" ? record.usage_daily : null,
        usageWeekly: typeof record.usage_weekly === "number" ? record.usage_weekly : null,
        usageMonthly: typeof record.usage_monthly === "number" ? record.usage_monthly : null,
        limitReset: typeof record.limit_reset === "string" ? record.limit_reset : null,
        isFreeTier: typeof record.is_free_tier === "boolean" ? record.is_free_tier : null,
        expiresAt: typeof record.expires_at === "string" ? record.expires_at : null,
        freeModelRequestsRemaining:
          record.free_model_daily_requests && typeof record.free_model_daily_requests === "object"
            ? numberField((record.free_model_daily_requests as { remaining?: unknown }).remaining) ?? null
            : null,
        allowedDataRegions: Array.isArray(record.allowed_data_regions)
          ? record.allowed_data_regions.filter((region): region is string => typeof region === "string")
          : null,
      };
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    }
  }

  /** Look up one model slug and return its public catalog metadata. */
  async fetchModel(slug: string, signal?: AbortSignal): Promise<OpenRouterModelInfo> {
    const trimmed = slug.trim();
    const slash = trimmed.indexOf("/");
    if (slash <= 0 || slash >= trimmed.length - 1) {
      throw new OpenRouterError(`Invalid OpenRouter model slug: ${slug}`, { retryable: false });
    }
    const author = trimmed.slice(0, slash);
    const name = trimmed.slice(slash + 1);
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.options.apiKey}`,
    };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    const onAbort = () => controller.abort();
    signal?.addEventListener("abort", onAbort, { once: true });

    try {
      let response: Response;
      try {
        response = await this.fetchImpl(
          `${this.baseUrl}/model/${encodeURIComponent(author)}/${encodeURIComponent(name)}`,
          { method: "GET", headers, signal: controller.signal },
        );
      } catch (error) {
        const isAbort = controller.signal.aborted;
        throw new OpenRouterError(isAbort ? "OpenRouter model lookup timed out" : "Could not reach OpenRouter", {
          retryable: !signal?.aborted,
          cause: error,
        });
      }

      if (!response.ok) {
        const detail = await readErrorBody(response);
        const suffix = detail.message ? `: ${detail.message.slice(0, 300)}` : "";
        throw new OpenRouterError(`OpenRouter returned HTTP ${response.status}${suffix}`, {
          status: response.status,
          retryable: RETRYABLE_STATUS.has(response.status),
          type: detail.type,
          limitSource: detail.limitSource,
        });
      }

      let payload: unknown;
      try {
        payload = await response.json();
      } catch (error) {
        throw new OpenRouterError("OpenRouter returned invalid model JSON", {
          retryable: false,
          cause: error,
        });
      }
      return parseModelInfo(payload, trimmed);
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
        const externalAbort = externalSignal?.aborted === true;
        const isAbort = controller.signal.aborted;
        throw new OpenRouterError(
          externalAbort
            ? "OpenRouter request aborted"
            : isAbort
              ? "OpenRouter request timed out"
              : "Could not reach OpenRouter",
          { retryable: !externalAbort, cause: error },
        );
      }

      if (!response.ok) {
        const retryAfter = parseRetryAfter(response.headers.get("retry-after"));
        const detail = await readErrorBody(response);
        const suffix = detail.message ? `: ${detail.message.slice(0, 300)}` : "";
        const inFlightBudget =
          response.status === 402 && detail.limitSource === "openrouter_in_flight_budget";
        throw new OpenRouterError(`OpenRouter returned HTTP ${response.status}${suffix}`, {
          status: response.status,
          retryable: RETRYABLE_STATUS.has(response.status) || inFlightBudget || retryAfter !== null,
          retryAfterMs: retryAfter,
          type: detail.type,
          limitSource: detail.limitSource,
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
          native_finish_reason?: unknown;
          message?: { content?: unknown; tool_calls?: unknown; refusal?: unknown };
        }>;
        usage?: unknown;
      };

      const choice = data.choices?.[0];
      const finishReason = typeof choice?.finish_reason === "string" ? choice.finish_reason : undefined;
      const nativeFinishReason =
        typeof choice?.native_finish_reason === "string" ? choice.native_finish_reason : undefined;
      const refusal = typeof choice?.message?.refusal === "string" ? choice.message.refusal.trim() : "";
      const content = extractContent(choice?.message?.content).trim() || refusal;
      const toolCalls = parseToolCalls(choice?.message?.tool_calls);
      const usage = parseUsage(data.usage);

      if (!content && toolCalls.length === 0) {
        if (finishReason === "length" && (usage?.reasoningTokens ?? 0) > 0) {
          throw new OpenRouterError(
            "OpenRouter used the whole token budget on reasoning and returned no text",
            { retryable: false },
          );
        }
        if (finishReason === "content_filter") {
          throw new OpenRouterError("OpenRouter blocked the response with a content filter", {
            retryable: false,
          });
        }
        throw new OpenRouterError("OpenRouter returned an empty response", { retryable: false });
      }

      const generationId = response.headers.get("x-generation-id") ?? undefined;

      return {
        content,
        model:
          typeof data.model === "string"
            ? data.model
            : typeof body.model === "string"
              ? body.model
              : Array.isArray(body.models) && typeof body.models[0] === "string"
                ? body.models[0]
                : "unknown",
        ...(usage ? { usage } : {}),
        ...(toolCalls.length > 0 ? { toolCalls } : {}),
        ...(finishReason ? { finishReason } : {}),
        ...(nativeFinishReason ? { nativeFinishReason } : {}),
        ...(generationId ? { generationId } : {}),
      };
    } finally {
      clearTimeout(timer);
      externalSignal?.removeEventListener("abort", onAbort);
    }
  }
}
