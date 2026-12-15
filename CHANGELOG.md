# Changelog

All notable changes to vxAI are documented here. This project follows [Semantic Versioning](https://semver.org/).

## [0.18.0] — 2026-12-15

### Added

- Model fallbacks (`OPENROUTER_MODEL_FALLBACKS`), provider routing JSON (`OPENROUTER_PROVIDER_JSON`), service tiers and `middle-out` context compression.
- Prompt caching option (`OPENROUTER_PROMPT_CACHING`) with channel `session_id` sticky routing.
- Usage and cost accounting: cached/write tokens, reasoning tokens, total cost, upstream costs and generation id.
- Extended server-tool options: search engine, context size, character and domain filters, web-fetch content cap and datetime timezone.
- Startup model validation (`OPENROUTER_VALIDATE_MODEL`) with context-budget warnings and a fast failure for unknown slugs.
- App attribution categories and hidden visibility headers.
- `OPENROUTER_REASONING_MAX_TOKENS` and deterministic `OPENROUTER_PARALLEL_TOOL_CALLS` (default `false`).
- `docs/OPENROUTER-COVERAGE.md` documents adopted and skipped OpenRouter features.

### Changed

- OpenRouter error bodies now carry `error.type`, `limit_source` and `Retry-After`; 402 in-flight-budget responses retry when told to.
- Retry waits resolve immediately when a channel turn is aborted.
- Empty responses now distinguish reasoning-budget exhaustion and content-filter blocks; `refusal` text is returned as a normal reply.
- Key validation logs monthly spend and remaining free-model requests.

## [0.17.0] — 2026-12-15

### Added

- `!server` / `!serverinfo` and `!channel` / `!channelinfo` for public guild and channel metadata.
- `!pins` lists recently pinned messages.
- `!thread rename <name>`, `!thread close` and `!thread open` manage the current thread.
- Model tools: `server_info`, `channel_info`, `list_pins` and `manage_thread`.
- `formatDate` shared by profiles, servers, channels and pinned messages.

### Changed

- `!thread` now accepts management subcommands while keeping `!thread [name]` for creation.
- Thread archive/open actions keep the bounded active-thread set in sync.
- The current-capabilities prompt mentions the expanded action tools.

### Notes

- Fluxer's unfurl route is user-only (bot tokens get 403), so link previews remain model-side via `web_fetch`.
- Guild member search requires moderation permissions and is intentionally not used.

## [0.16.0] — 2026-12-15

### Added

- `!whois` / `!profile` and a `user_info` model tool for public Fluxer profiles (join date, roles, bio, pronouns).
- `BOT_LOCALE` for REST `Accept-Language` negotiation.
- Vision input now asks the Fluxer Media Proxy to resize `/attachments/` and `/external/` images to 1024px, reducing tokens and upload size.
- Gateway shard disconnect/reconnect/error and required-sharding events are logged.
- Relay-safe error classification (`src/fluxer-errors.ts`) for permission, not-found, rate-limit, auth, server and network failures.

### Changed

- Message ids are deduplicated with a bounded set, so replayed dispatches after a resume cannot be answered twice.
- AI turns are serialized per channel with `TURN_TIMEOUT_MS` (default 180s) and an AbortSignal into OpenRouter.
- Typing indicators refresh every 8 seconds during long turns instead of expiring silently.
- Reply sends fall back to text-only when an attachment upload is rejected.
- Thread tracking is capped, archived/deleted threads stop being answered, and `!stop` archives the current thread.
- SDK message caching is disabled because conversation history lives in `ConversationMemory`.
- Memory persistence cleans up temp files when a write fails.

### Fixed

- Command failures now report permission/rate-limit/not-found problems without echoing raw Fluxer errors.

## [0.15.0] — 2026-12-15

### Added

- `!stop` / `!bye` / `!enough` and natural stop phrases end a conversation and mute the channel until the next direct ping.
- `CONVERSATION_MAX_FOLLOWUPS` caps follow-ups per conversation window.
- Contextual proactive replies (`PROACTIVE_REPLIES`, `PROACTIVE_CHANCE`, `PROACTIVE_COOLDOWN_MS`): the model can return `[silence]` instead of joining a conversation.
- `MULTI_MESSAGE_MIN_CHARS` keeps short replies in one message.

### Changed

- Bridged conversation windows are keyed by webhook + bridge username, so one Discord user does not open a window for everyone.

## [0.14.0] — 2026-12-15

### Added

- Five-second conversation windows: after a mention, name trigger or reply, the same user can keep talking in the channel without pinging again. Follow-ups refresh the window.
- `CONVERSATION_WINDOW_MS` (default `5000`, `0` disables).

## [0.13.0] — 2026-12-15

### Added

- Memory schema v3: archived per-channel history, rolling model-generated summaries, durable channel/user facts, keyword retrieval over archives, and a `!memory` stats command.
- `!remember <fact>` / `!remember me <fact>` and a `remember_fact` model tool.
- Config: `HISTORY_ARCHIVE_MAX_MESSAGES`, `MEMORY_SUMMARY`, `MEMORY_SUMMARY_BATCH`, `MEMORY_SUMMARY_MAX_TOKENS`, `MEMORY_RETRIEVAL_LIMIT`, `MEMORY_MAX_FACTS`, `USER_MEMORY_IN_GUILDS`.
- Outgoing images are downloaded and uploaded as image bytes instead of hotlinked URLs, with content-type and size validation.

### Changed

- Version 2 memory migrates to v3; incompatible versions are archived.
- Memory context (summary, facts, retrieved older messages) is appended to the system prompt.

## [0.12.0] — 2026-12-15

### Added

- Token-aware context budgeting: `HISTORY_MAX_TOKENS` (default 6000) trims old history by approximate token cost, newest-first, in addition to the message cap.

### Changed

- History is filtered for stale capability claims and token-trimmed before each OpenRouter request; the current user message is always included.

## [0.11.0] — 2026-12-15

### Added

- Text name triggers: bare `vxai`, greetings like “hey vxai”, and clear vocatives such as “vxai, you there?”. `BOT_NAME` and `RESPOND_TO_NAME` control it.
- Multi-message natural replies split at blank lines, with a typing pause between messages (`MULTI_MESSAGE_REPLIES`, `MAX_REPLY_MESSAGES`, `REPLY_DELAY_MS`).
- Current-capabilities block appended to every system prompt, covering vision/OCR, outgoing images, tool actions and multi-message behavior.

### Changed

- Conversation memory schema moved to version 2; older memory files are archived and rebuilt.
- Stale assistant denials about not being able to see/send images are filtered from history.

## [0.10.0] — 2026-12-15

### Added

- Model-driven Fluxer tools: react, pin, unpin, message search and thread creation, executed through an OpenRouter tool loop.
- Help text is generated from a single command registry, so it stays in sync with available commands and aliases.

### Fixed

- `!help` now shows the configured thinking effort and model instead of hardcoding “low”.

## [0.9.0] — 2026-12-15

### Added

- Image recognition: image attachments from messages and replied-to messages are sent to the model as OpenRouter `image_url` parts.
- OCR through the vision model: ask the bot to read or extract text from an image.
- `OPENROUTER_VISION_MODEL` for a separate vision model, plus `MAX_INPUT_IMAGES` and `MAX_INPUT_IMAGE_BYTES` limits.
- Image-only messages now get a description prompt instead of a “can't view attachments” refusal.

## [0.8.0] — 2026-12-15

### Added

- `INSULT_RESPONSE` modes: `off`, `sassy` (default) and `profane` (non-hateful profanity such as “fuck you too”).
- Prompt composition in `src/prompt.ts` with hard bans on slurs, hate speech, threats, sexual harassment and protected-trait attacks.

## [0.7.0] — 2026-12-15

### Added

- `!info` — Fluxer embed with model, thinking effort, memory, server count, uptime and tools.
- `!thread [name]` — starts a Fluxer thread; the bot answers every message in threads it created.
- `!pin` / `!unpin` — pin or unpin the replied-to message.
- `!react <emoji>` — react to the replied-to message or the command message.
- `!search <query>` / `!recall` — Fluxer message search with snippets and indexing feedback.
- Configurable bot presence via `BOT_STATUS` and `BOT_ACTIVITY`.

### Changed

- Help text lists the new Fluxer API commands.
- Moderation features remain intentionally out of scope.

## [0.6.0] — 2026-12-15

### Added

- Discord bridge support: `RESPOND_TO_BRIDGED_MESSAGES` lets the bot answer Discord→Fluxer messages relayed as webhooks, with optional `BRIDGE_WEBHOOK_IDS` allowlisting.
- `BRIDGE_RESPOND_TO_ALL` answers every bridged message without needing a mention or reply.
- Mention detection falls back to raw `<@bot-id>` text for bridged messages that lack hydrated mentions.

## [0.5.0] — 2026-12-15

### Added

- Page-to-image resolution: when the model emits `image: <page url>`, vxAI fetches the page, extracts its main image (`og:image`, `og:image:secure_url`, `twitter:image`, `image_src`, first `<img>`) and attaches it to Fluxer.
- HTML fetch safety limits (10s timeout, 2 MB cap) and re-validation of relative/final image URLs.
- Tests for page image extraction, relative images, non-HTML pages and unsafe URL rejection.

### Changed

- Image prompt now accepts either direct image URLs or pages that contain the image.

## [0.4.0] — 2026-12-15

### Added

- Direct image attachments: when the model finds a safe direct image URL, vxAI attaches it to the Fluxer reply via `image: <url>`.
- URL validation for attachments (HTTPS only, public host, known image extension, no credentials).
- Prompt and help text now explain that the bot can send existing images, but cannot generate them.
- Tests for image extraction, unsafe URL rejection, markdown images and attachment replies.

## [0.3.0] — 2026-12-15

### Added

- OpenRouter server tools support: `web_search`, `datetime`, and opt-in `web_fetch`, with `OPENROUTER_SERVER_TOOLS`, result/search caps, and `max_tool_calls`.
- Web search and datetime are enabled by default, so the companion can ground time-sensitive answers.

### Changed

- Default persona replaced with a reliable, thoughtful companion prompt: clear, honest about uncertainty, no corporate ai-slop, lowercase, no emojis, and an optional single kaomoji when something is genuinely cool.

## [0.2.2] — 2026-12-15

### Added

- Startup validation of `OPENROUTER_API_KEY` via `GET /api/v1/key` before connecting to Fluxer, with an actionable error for invalid/revoked keys.
- `OPENROUTER_VALIDATE_KEY` (default `true`) to skip validation if needed.
- Tests for key validation, 401 handling, and startup key metadata logging.

## [0.2.1] — 2026-12-15

### Changed

- Default persona is now an absolute derp: lowercase-only replies, no emojis, no kaomoji, no roleplay asterisks and no ai-slop phrasing.
- Canned bot replies (help, reset, ping, model, rate limit, errors, attachments) are lowercase and emoji-free to match.

## [0.2.0] — 2026-12-15

### Changed

- Default OpenRouter model is now `deepseek/deepseek-v4.1-flash`.
- Requests use OpenRouter reasoning with `effort: "low"` and `exclude: true` (low thinking mode; reasoning text hidden).
- Added `OPENROUTER_REASONING_EFFORT` (default `low`; `off` omits the reasoning field).
- Default persona is now intentionally silly/goofy and a bit dumb, while staying honest and careful on serious topics.
- Default temperature raised from `0.8` to `0.9`.

## [0.1.0] — 2026-12-15

### Added

- Initial release of vxAI, an AI companion bot for Fluxer powered by OpenRouter.
- Fluxer gateway integration via `@fluxerjs/core` with DM, mention, and reply triggers.
- OpenRouter Chat Completions client with retries, timeouts, and attribution headers.
- Per-channel conversation memory with trimming, TTL, channel cap, and atomic JSON persistence.
- Commands: `!help`, `!reset` (`!forget`, `!clear`), `!ping`, `!model`.
- Guild/channel allowlists, per-user rate limiting, input clipping, and safe mention handling.
- Strict TypeScript configuration, 3:1 TDD test suite, Docker support, and CI workflow.
- Documentation: README, SECURITY.md, AGENTS.md, CONTRIBUTING.md, CODE_OF_CONDUCT.md, AGPL-3.0 license.
