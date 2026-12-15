# OpenRouter API coverage

This is the working map between the OpenRouter documentation and vxAI. It
records what the client uses today, what is deliberately off, and why. Keep it
in sync when a request feature is added or removed.

Status key:

- **used** — implemented and covered by tests
- **partial** — some fields/behaviour are used; the rest is intentionally left out
- **automatic** — the behaviour is provided by OpenRouter without client code
- **skipped** — intentionally not used (scope, bot UX, or account-level feature)

## Request and response

| Area | Status | Notes |
| --- | --- | --- |
| [Chat Completions](https://openrouter.ai/docs/api/api-reference/chat/create-a-chat-completion) | used | `POST /api/v1/chat/completions` with system/user/assistant/tool messages, temperature, completion budget, session id, reasoning, tools and response format. |
| [Multimodal content](https://openrouter.ai/docs/guides/overview/multimodal/image-understanding) | used | Image attachments are sent as `image_url` content parts; the media proxy resizes Fluxer attachments before they reach the model. |
| [Streaming](https://openrouter.ai/docs/api_reference/streaming) | skipped | The bot sends complete chat messages and keeps a typing indicator alive. Streaming would need message edits and is a separate UX project. |
| [Responses API](https://openrouter.ai/docs/api_reference/responses/overview) | skipped | Chat Completions is sufficient for a single-turn companion and its tool loop. |
| [Embeddings](https://openrouter.ai/docs/api_reference/embeddings) | skipped | Memory retrieval is keyword-based; embeddings would add an index and a second model. |
| [Images, audio, video, batch](https://openrouter.ai/docs/api_reference/overview) | skipped | Image generation is explicitly out of scope, and the bot does not batch jobs or process audio/video. |

## Routing and reliability

| Area | Status | Notes |
| --- | --- | --- |
| [Model fallbacks](https://openrouter.ai/docs/guides/routing/model-fallbacks) | used | `OPENROUTER_MODEL_FALLBACKS` becomes a `models` array with the primary model first; duplicates are removed and the list is capped. |
| [Provider selection](https://openrouter.ai/docs/guides/routing/provider-selection) | used | `OPENROUTER_PROVIDER_JSON` maps to the request `provider` object: `order`, `only`, `ignore`, `allow_fallbacks`, `require_parameters`, `data_collection`, `zdr`, `sort`, `quantizations`, `max_price`, throughput/latency percentiles. |
| [Model variants](https://openrouter.ai/docs/guides/routing/model-variants/overview) | partial | Variants such as `:free`, `:nitro`, `:floor` and `:thinking` work through the model slug; vxAI does not append them automatically. |
| [Auto router](https://openrouter.ai/docs/guides/routing/routers/auto-router) | skipped | The companion uses a fixed persona model; routing to an arbitrary model changes voice and tool support. |
| [Service tiers](https://openrouter.ai/docs/guides/features/service-tiers) | used | `OPENROUTER_SERVICE_TIER` is sent as `service_tier`. |
| [Uptime optimization](https://openrouter.ai/docs/guides/best-practices/uptime-optimization) | used | OpenRouter's routing handles provider health; vxAI adds fallback models, optional provider sorting and bounded retries. |
| [Latency and performance](https://openrouter.ai/docs/guides/best-practices/latency-and-performance) | used | A stable `session_id` per channel keeps prompt caching and sticky routing warm; fallbacks and provider sort are configurable. |
| [Limits](https://openrouter.ai/docs/api_reference/limits) | used | 402 in-flight-budget responses retry when `Retry-After` is present; 429/503 retry through the normal backoff. 403 budget/guardrail blocks are not retried. |
| [Errors and debugging](https://openrouter.ai/docs/api_reference/errors-and-debugging) | used | Error bodies are parsed for `error.type`, `error.metadata.error_type`, `limit_source`, status and `Retry-After`; raw server text is not shown in chat. |
| [Zero Completion Insurance](https://openrouter.ai/docs/guides/features/zero-completion-insurance) | automatic | Empty/error responses are not billed for model tokens. |
| [Generations](https://openrouter.ai/docs/api/api-reference/generations/get-request-&-usage-metadata-for-a-generation) | partial | The client keeps `X-Generation-Id` in debug logs; it does not fetch generation details after the fact. |

## Reasoning, caching and transforms

| Area | Status | Notes |
| --- | --- | --- |
| [Reasoning tokens](https://openrouter.ai/docs/guides/best-practices/reasoning-tokens) | used | `reasoning.effort`, `reasoning.max_tokens`, `reasoning.enabled` and Chat Completions-only `exclude`. |
| [Prompt caching](https://openrouter.ai/docs/guides/best-practices/prompt-caching) | used | `OPENROUTER_PROMPT_CACHING=true` sends a top-level `cache_control: {type:"ephemeral"}`; `session_id` provides sticky routing. Usage parsing reports `cached_tokens` and `cache_write_tokens`. |
| [Message transforms](https://openrouter.ai/docs/guides/features/message-transforms) | used | `OPENROUTER_TRANSFORMS=middle-out` enables context compression as a last-resort safety net; vxAI still trims history itself first. |

## Tools

| Area | Status | Notes |
| --- | --- | --- |
| [Tool calling](https://openrouter.ai/docs/guides/features/tool-calling) | used | Local function tools are executed by `src/tools.ts`; tool results return as `role: "tool"` messages with capped steps. |
| [Parallel tool calls](https://openrouter.ai/docs/guides/features/tool-calling-best-practices#parallel-tool-calls) | used | `OPENROUTER_PARALLEL_TOOL_CALLS` controls `parallel_tool_calls`; the default is `false` so local tool order stays deterministic. |
| [Structured outputs](https://openrouter.ai/docs/guides/features/structured-outputs) | partial | The client supports `response_format` (including strict JSON schema), but chat replies and `[silence]` detection are free text. |
| [Response healing](https://openrouter.ai/docs/guides/features/plugins/response-healing) | partial | Supported by the `plugins` request field; only useful once a structured-output path is added. |
| [Web Search server tool](https://openrouter.ai/docs/guides/features/server-tools/web-search) | used | Engine, result/use caps, context size, character cap and domain filters are forwarded. |
| [Web Fetch server tool](https://openrouter.ai/docs/guides/features/server-tools/web-fetch) | used | Use cap and content-token truncation are forwarded. |
| [Datetime server tool](https://openrouter.ai/docs/guides/features/server-tools/datetime) | used | Optional timezone is forwarded. The prompt situation block also carries local time. |
| [Other server tools](https://openrouter.ai/docs/guides/features/server-tools) | skipped | Shell, bash, files, apply-patch, image generation, fusion, advisor, subagent, tool search and search-models are coding/agent features that a chat companion must not expose. |
| [Web search plugin](https://openrouter.ai/docs/guides/features/plugins/web-search) | skipped | Deprecated in favour of the `openrouter:web_search` server tool. |

## Usage, attribution and privacy

| Area | Status | Notes |
| --- | --- | --- |
| [Usage accounting](https://openrouter.ai/docs/cookbook/administration/usage-accounting) | used | Token counts, cached/write tokens, reasoning tokens, total cost, upstream input/output cost and generation id are parsed and logged at debug level. |
| [GET /key](https://openrouter.ai/docs/api/api-reference/api-keys/get-current-api-key) | used | Startup validation reads label, spend (total/daily/weekly/monthly), key limit/remaining, reset window, free-model requests and allowed data regions. |
| [Model catalog](https://openrouter.ai/docs/api/api-reference/models/get-a-model-by-its-slug) | used | `OPENROUTER_VALIDATE_MODEL=true` checks the primary slug, logs context/price/max output and warns when the configured history+completion budget exceeds the context window. A 404 fails startup; a network failure only warns. |
| [App attribution](https://openrouter.ai/docs/app-attribution) | used | `HTTP-Referer`/`X-OpenRouter-Title` are existing; `OPENROUTER_APP_CATEGORIES` sets categories and `OPENROUTER_APP_VISIBILITY=hidden` keeps a new app out of public rankings. |
| [ZDR](https://openrouter.ai/docs/guides/features/zdr) | used | `provider.zdr` via `OPENROUTER_PROVIDER_JSON`. |
| [Data collection](https://openrouter.ai/docs/guides/privacy/data-collection) | used | `provider.data_collection` via `OPENROUTER_PROVIDER_JSON`; OpenRouter itself does not store prompt content unless logging is enabled on the account. |
| [Presets](https://openrouter.ai/docs/guides/features/presets), [guardrails](https://openrouter.ai/docs/guides/features/guardrails), [BYOK](https://openrouter.ai/docs/guides/overview/auth/byok), [workspaces](https://openrouter.ai/docs/guides/features/workspaces) | skipped | Account/workspace-level features. vxAI is a single-key, single-process bot. |
| [Management API](https://openrouter.ai/docs/api/api-reference/api-keys/list-api-keys) | skipped | The bot never creates, lists or deletes keys. |

## Client-side reliability rules

1. Retry only 408/409/425/429/5xx and 402 responses that carry an in-flight
   budget `Retry-After`; never retry 400/401/403 or ordinary 402.
2. Honour `Retry-After`; otherwise back off 1s then 2s, capped at 8s and by
   `OPENROUTER_MAX_RETRIES`.
3. Abort retry waits immediately when the channel turn is cancelled.
4. Never include the API key, Authorization header or full prompt in logs.
5. Treat an empty response as an error, but explain when `finish_reason:
   "length"` and reasoning tokens consumed the whole budget.
6. Treat a `refusal` message as a normal reply instead of an empty response.
7. Keep fallback and plugin lists bounded; the client caps model fallbacks at 9.
