# AGENTS.md

Guidance for AI coding agents and contributors working in this repository.

## Project

**vxAI** is an AI companion bot for [Fluxer](https://fluxer.app) powered by [OpenRouter](https://openrouter.ai). It is written in pure TypeScript (ESM, Node.js 22.13+) and licensed under **AGPL-3.0-or-later**.

Key docs:
- Fluxer API / Gateway / self-hosting: https://docs.fluxer.com/
- Fluxer.js SDK (used by this project): https://fluxer.js.org/
- OpenRouter API: https://openrouter.ai/docs/
- OpenRouter Chat Completions reference: https://openrouter.ai/docs/api/api-reference/chat/create-a-chat-completion
- OpenRouter reasoning tokens: https://openrouter.ai/docs/guides/best-practices/reasoning-tokens
- OpenRouter server tools (web search/datetime/web fetch): https://openrouter.ai/docs/guides/features/server-tools
- OpenRouter provider routing, fallbacks, prompt caching and usage docs: see `docs/OPENROUTER-COVERAGE.md`
- OpenRouter models: https://openrouter.ai/models
- Default model: `deepseek/deepseek-v4.1-flash` with `reasoning: { effort: "low", exclude: true }`

## Workflow: 3:1 TDD, pure TypeScript, strict typing

These are hard project requirements:

1. **Pure TypeScript** — all source and test code is `.ts` (ESM). Do not add `.js`/`.mjs` source files. Imports use `.js` extensions (NodeNext resolution).
2. **Strict typing** — `strict: true`, `noUncheckedIndexedAccess: true`, `noImplicitOverride: true`. Do not weaken tsconfig flags or use `any`/`@ts-ignore` to silence real issues. Typecheck covers both `src/` and `test/` via `tsconfig.typecheck.json`.
3. **3:1 test-driven development** — write tests before implementation. Aim for roughly **three test cases per behaviour or feature** (happy path, edge cases, failure paths). Every bug fix needs a regression test first. Tests use `node:test` + `node:assert/strict` and run through `tsx`.

Commands:

```bash
npm test          # tests
npm run typecheck # strict typecheck (src + test)
npm run build     # tsc -> dist/
npm run dev       # watch mode (requires real tokens to connect)
```

All three checks must pass before a change is considered complete. CI runs them on Node 22 and 24.

## Layout

```
src/
  index.ts        entrypoint: .env loading, wiring, graceful shutdown
  config.ts       env parsing/validation (never echo secret values)
  bot.ts          Fluxer event handling, commands, trigger → AI pipeline
  openrouter.ts   fetch-based OpenRouter Chat Completions client
  memory.ts       per-channel history, trimming, TTL, JSON persistence
  triggers.ts     trigger/command parsing, mention stripping, chunking
  rate-limit.ts   sliding-window per-user limiter
  keyed-queue.ts  per-channel serialisation of AI turns (with timeouts)
  dedupe.ts       bounded recently-seen message ids
  typing.ts       typing-indicator refresh loop
  reply.ts        mention-safe reply chunks with attachment fallback
  fluxer-errors.ts Fluxer/REST failure classification and safe replies
  threads.ts      bounded active-thread tracking
  profiles.ts     public profile formatting
  space.ts        guild/channel and pinned-message formatting
  logger.ts       minimal levelled logger
test/             one test file per module (strict TypeScript)
```

## Conventions

- Keep runtime dependencies minimal. `@fluxerjs/core` is currently the only runtime dependency; OpenRouter is called with native `fetch`.
- The OpenRouter request layer supports model fallbacks, provider routing JSON, service tiers, `middle-out`, prompt caching, extended server-tool options, usage/cost parsing and typed errors. Keep `docs/OPENROUTER-COVERAGE.md` in sync when changing request fields. Never log the API key, Authorization header or full prompt; debug logs may include token counts, cost, model and generation id.
- `OpenRouterClient` must stay dependency-injected (`fetchImpl`, `sleep`) and hermetic in tests. Retry only 408/409/425/429/5xx and 402 in-flight-budget responses with `Retry-After`; never retry 400/401/403 or ordinary 402.
- Reliability invariants: dedupe message ids (`src/dedupe.ts`), bound AI turns with `TURN_TIMEOUT_MS` and an AbortSignal, refresh typing during long turns, keep SDK message caching off, bound thread tracking, and never echo raw Fluxer errors in chat (`failureReply` in `src/fluxer-errors.ts`). The full Fluxer API status map lives in `docs/FLUXER-COVERAGE.md`.
- Name triggers use `isNameAddress` in `src/triggers.ts`: conservative vocatives only (bare name, greeting, start+punct, name+question/second-person). `BOT_NAME` and `RESPOND_TO_NAME` control it. Do not broaden this to any substring mention; it causes accidental replies.
- Conversation windows are keyed by channel+user (or webhook+username for bridges) in `conversationWindows`, set after a trigger, refreshed by follow-ups, and bounded by `CONVERSATION_WINDOW_MS` and `CONVERSATION_MAX_FOLLOWUPS`. Keep them per-user and per-channel; do not turn them into channel-wide auto-reply mode.
- `!stop` / `!bye` / `!enough` and clear stop phrases mute the channel until a new direct trigger. Natural stop phrases end silently; commands acknowledge once.
- Proactive replies (`PROACTIVE_REPLIES`) sample unaddressed messages after a per-channel cooldown and let the model return `[silence]`. They must not use tools, open windows, run in DMs/muted channels/threads, or override `RESPOND_TO_ALL`. Multi-message splitting has a minimum length so short chat stays one message.
- Memory is schema version 4; versions 2 and 3 migrate automatically, incompatible versions are archived. It includes active messages (user turns carry an `authorId`), an archive, rolling summaries, channel facts and per-user facts. `!remember`/`!memory` and the `remember_fact` tool manage facts. Summary generation and retrieval live in `src/bot.ts`/`src/context.ts`; keep token budgets and privacy (`USER_MEMORY_IN_GUILDS`) in mind. `src/history.ts` removes stale assistant denials about image capabilities, and `composeSystemPrompt` always appends the current-capabilities block. Keep these in sync when adding features.
- Context is trimmed in `src/context.ts` by approximate tokens (`HISTORY_MAX_TOKENS`) after stale-claim filtering and before building messages. The current user message is added separately and is never trimmed.
- Prompt context is scoped, not dumped: `scopeToAuthor` keeps the bot's turns plus the current speaker's turns unless the bot is in a channel-wide mode (`RESPOND_TO_ALL`, bridge respond-to-all, bot-created threads), `withAges` labels stale history, `rankFacts` limits channel facts, the channel summary is skipped for fresh conversations, and the situation block carries time, channel/server and mentioned people. Message search is channel-scoped unless the model explicitly asks for the whole server. Do not widen any of these back to "whole channel everything"; that is what made replies drag in unrelated context.
- Multi-message replies use `splitForChat` (blank lines outside code fences) plus `replyDelayMs`; commands use the old single-message path.
- Bridge support is opt-in (`RESPOND_TO_BRIDGED_MESSAGES`, optional `BRIDGE_WEBHOOK_IDS`). Bridged Discord messages arrive as Fluxer webhooks; when enabled they bypass the webhook/bot ignore path. Keep regular bot accounts ignored, and be careful about webhook loops when changing this logic.
- Default model/reasoning lives in `src/config.ts` (`deepseek/deepseek-v4.1-flash`, `low`, hidden reasoning). The default persona in `DEFAULT_SYSTEM_PROMPT` is a reliable, thoughtful companion: all lowercase, zero emojis, no corporate ai-slop, honest about uncertainty, optional single kaomoji, and one direct image URL when a picture is requested. Canned bot replies follow the same lowercase, emoji-free style.
- Use dependency injection for testability (e.g. `OpenRouterClient` accepts `fetchImpl`/`sleep`; `handleMessage` takes `BotDeps`).
- Keep the test suite hermetic: no real network calls, no real tokens, no writes outside temp dirs. Tests must not require Fluxer/OpenRouter credentials.
- Log through `src/logger.ts`. Never log tokens, API keys, or full message content at info level.
- User-facing replies go through `replyChunks` with `allowedMentions: { parse: [], repliedUser: false }`. Do not enable mention parsing in model output.
- Image input: `src/vision.ts` collects image attachments (current + replied message), validates content type/size/https, and the bot sends them as OpenRouter `image_url` content parts. `OPENROUTER_VISION_MODEL` overrides the model for image requests. Keep `MAX_INPUT_IMAGES=0` as the disable path and do not store image data in memory.
- Image sending is attachment-only: the model emits `image: <https url>` and `src/images.ts` extracts it. Direct image URLs are attached; page URLs are fetched (10s/2MB cap, public HTTPS only) and their main image (`og:image`, `twitter:image`, `image_src`, first `<img>`) is attached. Do not add image generation.
- When changing environment variables, update all of: `src/config.ts`, `.env.example`, `README.md` configuration table, and add config tests where useful.
- Preserve AGPL-3.0-or-later licensing. New files should be compatible with AGPL-3.0-or-later; do not add dependencies with incompatible licenses.
- Do not commit `.env`, real credentials, `data/`, or `dist/`.

## Security invariants

- Startup/config errors may name an environment variable but must never print its value.
- Never include API keys, tokens, or raw Authorization headers in logs, errors, or bot replies.
- `verifyOpenRouterKey` checks `GET /key` before Fluxer connects (disable with `OPENROUTER_VALIDATE_KEY=false`). `verifyOpenRouterModel` checks the primary slug and context budget when `OPENROUTER_VALIDATE_MODEL=true`; a 404 is a startup error, a network failure only warns. Keep key/model error handling actionable and keep secrets out of messages.
- Do not add commands or features that execute arbitrary code or shell commands from chat input.
- Insult responses are configurable (`INSULT_RESPONSE=off|sassy|profane`) via `composeSystemPrompt`. Hard limits: no slurs, hate speech, threats, sexual harassment or attacks on protected traits; never repeat a slur; only respond when insulted first and stop after one line.
- Fluxer API commands live in `handleCommand` (`!info`, `!server`, `!channel`, `!pins`, `!thread`, `!pin`, `!unpin`, `!react`, `!search`, `!whois`) and are described by `COMMAND_HELP`, which also generates help text. Keep moderation out of scope. Threads started with `!thread` are tracked in `activeThreads` and answer every message; `!thread rename|close|open` and the `manage_thread` tool keep that set in sync. Commands must report permission/API failures rather than crash.
- The model can call client-side tools (`src/tools.ts`: react, pin, unpin, search, start thread, user info, server info, channel info, list pins, manage thread, remember fact) through the OpenRouter tool loop in `handleMessage`. Local tool steps are capped; tool failures are returned to the model instead of thrown. Server tools and local tools share the `tools` array.
- Avoid unbounded memory growth: respect history/TTL/channel limits and rate limits.

## Making changes

1. Read the relevant module and its tests.
2. Add/adjust failing tests first (target ~3 tests per behaviour).
3. Implement the change.
4. Run `npm run typecheck && npm test && npm run build`.
5. Update docs (`README.md`, `.env.example`, `SECURITY.md`) when behaviour or configuration changes.

## License

By contributing, you agree that your contributions are licensed under AGPL-3.0-or-later.
