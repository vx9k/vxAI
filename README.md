# vxAI

**vxAI** is an open-source, reliable AI companion bot for [Fluxer](https://fluxer.app), powered by [OpenRouter](https://openrouter.ai) with **DeepSeek** and configurable thinking effort. It remembers the flow of a conversation per channel, replies naturally in DMs, mentions, and reply threads, can use Fluxer actions like pins and reactions, search the web for current information, and can be given any personality you like.

Licensed under [AGPL-3.0-or-later](LICENSE).

## Features

- 🤖 **Reliable AI companion** — clear, honest and genuinely helpful, with all-lowercase replies, zero emojis and no corporate ai-slop; occasional kaomoji when something is cool
- 🐋 **DeepSeek with configurable thinking** — defaults to `deepseek/deepseek-v4.1-flash` with `reasoning: { effort: "low" }`; override with `OPENROUTER_REASONING_EFFORT`
- 🌐 **Web-aware** — OpenRouter server tools for web search and datetime by default, with optional web fetch
- 🖼️ **Sends images directly** — when the model finds a good image URL or a page with a main image, the bot attaches the image to the Fluxer reply instead of just linking it
- 👁️ **Image recognition + OCR** — attached images and images in replied-to messages are passed to the vision model; ask what’s in them or ask it to read the text
- 🧠 **Per-channel memory** — sliding window with TTL, optional JSON persistence, `!reset` to forget
- 💬 **Natural triggers** — DMs, `@mentions`, replies, and clear name vocatives like “hey vxai, you there?”; a short follow-up window lets a user continue without pinging again; optional `RESPOND_TO_ALL`
- 💬 **Multi-message replies** — naturally splits longer answers into a few short messages with a typing pause
- 🌉 **Bridge-aware** — can optionally answer Discord→Fluxer messages relayed through webhooks (Bifröst/Fluxcord)
- 🧰 **Fluxer API features** — threads, pins, reactions, embeds, message search, presence, and typing indicators
- 🔀 **Any OpenRouter model** — change `OPENROUTER_MODEL`, thinking effort and server tools, with retries, timeouts, and optional attribution headers
- 🛡️ **Safety controls** — startup API-key validation, guild/channel allowlists, per-user rate limiting, input clipping, no mention pings, and no leaking of secrets
- 🔌 **Self-hosted Fluxer support** — instance discovery via `/.well-known/fluxer` when `FLUXER_INSTANCE_ORIGIN` is set
- 🧩 **Pure TypeScript** — strict typing across `src/` and `test/`, minimal dependencies (`@fluxerjs/core` only at runtime)
- 🐳 **Docker** — multi-stage Dockerfile and Compose example included

## How it works

```
Fluxer Gateway (WebSocket) ──▶ @fluxerjs/core ──▶ src/bot.ts
                                                     │
                                       trigger + memory + rate limit
                                                     │
                                                     ▼
                              OpenRouter Chat Completions API
                          (https://openrouter.ai/api/v1/chat/completions)
                                                     │
                                                     ▼
                                         reply sent via Fluxer REST
```

Conversation memory is stored per channel in `data/memory.json` by default (configurable, or disable persistence with `STORE_PATH=none`). Each request sends the system prompt, a scoped view of the recent history for that channel, and the new user message. User messages are labelled with the speaker's display name so multi-user channels stay understandable, and in one-to-one conversations other people's turns are left out so the model is not handed unrelated chatter.

By default requests go to `deepseek/deepseek-v4.1-flash` with `reasoning: { effort: "low", exclude: true }`: DeepSeek thinks a little before replying, and the reasoning text is hidden so only the answer is posted. Requests also include OpenRouter server tools for web search and current date/time, so the bot can ground time-sensitive answers without extra code. The default persona is a reliable, thoughtful companion: lowercase only, no emojis, no corporate ai-slop, honest about uncertainty, and careful with health, safety, money, legal and emergency topics.

When a user asks for a picture, the model can include a link as `image: https://…` on its own line. The link can be a direct image (`jpg`, `jpeg`, `png`, `gif`, `webp`, `avif`) or a normal page: for pages, vxAI fetches the HTML and extracts the main image from `og:image`, `twitter:image`, `image_src` or the first `<img>` tag. It validates that every URL is HTTPS, on a public host, and ultimately an image, then attaches it to the Fluxer reply. It does **not** generate images.

## Quick start

### 1. Create a Fluxer bot

1. Open Fluxer → **User Settings** → **Applications** → **Create app**.
2. Give it a name (for example `vxAI`) and create it.
3. Generate the **bot token** and copy it. Treat it like a password — it grants full control of the bot account.

See the Fluxer docs for details:
- [Fluxer API and self-hosting docs](https://docs.fluxer.com/)
- [Fluxer.js SDK docs](https://fluxer.js.org/)
- [Create Bot guide](https://fluxer.net/get_started/bot.html)

### 2. Get an OpenRouter API key

Create a key at [openrouter.ai/keys](https://openrouter.ai/keys). Browse available models at [openrouter.ai/models](https://openrouter.ai/models). The default model is `deepseek/deepseek-v4.1-flash`; set `OPENROUTER_MODEL` to use any other model and `OPENROUTER_REASONING_EFFORT` to change how much it thinks.

### 3. Run vxAI locally

Requirements: **Node.js 22.13+** (or Docker).

```bash
git clone https://github.com/<your-username>/vxAI.git
cd vxAI
npm install
cp .env.example .env
# edit .env and set FLUXER_BOT_TOKEN and OPENROUTER_API_KEY
npm run dev
```

For production:

```bash
npm run build
npm start
```

The app automatically loads `.env` from the working directory if present. Existing environment variables take precedence.

### 4. Run with Docker

```bash
cp .env.example .env
# edit .env
docker compose up -d --build
```

History is persisted in `./data` on the host.

## Talking to vxAI

- **Direct messages** — every message gets a reply.
- **Servers** — mention the bot, reply to one of its messages, or address it by name (“hey vxai, you there?”). Set `RESPOND_TO_ALL=true` if you want it to answer every message it can see.
- **Commands** — work in DMs and allowlisted server channels without mentioning the bot:

| Command | Description |
| --- | --- |
| `!help` | Show help |
| `!reset` (also `!forget`, `!clear`) | Clear this channel's conversation memory |
| `!ping` | Check that the bot is alive |
| `!model` | Show the current OpenRouter model |
| `!info` | Embed with model, memory, servers, uptime and enabled tools |
| `!server` (also `!serverinfo`) | Show this server's name, member count and creation date |
| `!channel` (also `!channelinfo`) | Show this channel's type, topic and slowmode |
| `!pins` | List recently pinned messages here |
| `!thread [name]` | Start a thread from the command message; the bot answers every message there |
| `!thread rename <name>` / `!thread close` / `!thread open` | Manage the current thread |
| `!pin` / `!unpin` | Pin or unpin the message you replied to |
| `!react <emoji>` | React to the message you replied to (or the command message) |
| `!search <query>` (also `!recall`) | Search this channel through Fluxer's search API |
| `!whois [@user]` (also `!profile`) | Show public profile info for a mentioned or replied-to person |
| `!stop` (also `!bye`, `!enough`) | End the conversation and mute the channel until you ping again |

The prefix is configurable with `BOT_PREFIX`. Commands are case-insensitive. Unknown `!commands` in DMs fall through to normal chat.

Name triggers are deliberately conservative: a bare `vxai`, a greeting such as “hey vxai”, a name at the start with punctuation, or a name followed by a question/second-person word. Ordinary mentions like “vxai is a bot” do not trigger. Change `BOT_NAME` or set `RESPOND_TO_NAME=false` if you want this off.

Once a user gets the bot's attention (mention, name, or reply), that user gets a **5-second conversation window** in the channel. Follow-up messages in that window are answered without another ping, and each follow-up refreshes the window. Follow-ups are capped by `CONVERSATION_MAX_FOLLOWUPS` (default 2) so a window cannot turn into endless back-and-forth. Other users and other channels are separate.

To end a conversation early, use `!stop` (or `!bye` / `!enough`) or a clear phrase such as “that’s all”, “stop replying”, or “please stop”. Commands send a short acknowledgement; natural phrases end silently. The channel stays muted until someone pings the bot again. Set `CONVERSATION_WINDOW_MS=0` to disable windows entirely.

Bridged Discord messages use the webhook plus the bridge username as the window key, so one Discord user’s ping does not open a window for every user in the bridge channel.

### Memory and capabilities

Conversation history is stored per channel and filtered before each request. Assistant messages that claim the bot cannot see/send images are dropped, and every system prompt includes a current-capabilities block: image vision, OCR, outgoing image attachments, reactions, pins, search, threads and facts.

Memory schema is now **version 4**: active recent messages (each user turn tagged with its author id), an archived history, rolling model-generated summaries, durable channel/user facts, keyword retrieval over archives, and token-aware active history trimming. Version 2 and 3 memory migrates automatically; incompatible versions are archived and rebuilt. Active history is trimmed to `HISTORY_MAX_TOKENS` in addition to `HISTORY_MAX_MESSAGES`, and the current user message is always included.

Before each request the prompt is assembled from a scoped view of that memory, so the model is not handed unrelated channel chatter:

- **Speaker-scoped transcript.** One-to-one conversations get the bot's own turns plus that person's turns. Turns from other people are dropped as channel noise. In `RESPOND_TO_ALL` mode, bridged respond-to-all mode, and bot-created threads the bot follows everyone, so the full channel transcript is kept. Turns written before schema 4 carry no author id, so they are kept in storage and in search but left out of one-to-one prompts.
- **Ages on stale history.** Entries older than two minutes are prefixed with their age (`(3h ago)`), so a seven-day-old turn does not read as a fresh one.
- **Situation block.** Every prompt carries the current time, the channel and server name (or that it is a DM), and the display names of anyone mentioned in the message.
- **Reply context.** The text of the message being replied to is included, which is what makes `yeah, that one` resolvable.
- **Resolved mentions.** `<@id>` and `<@&id>` markup is replaced with readable names before the model sees it.
- **Ranked context.** Only the most relevant channel facts are injected (up to 5), the channel summary is skipped when this is a fresh conversation, and archive retrieval ignores other people's turns.

Memory commands:

- `!remember <fact>` — save a channel fact
- `!remember me <fact>` — save a fact about you across channels
- `!memory` — show active/archive counts, summary status, facts and token estimate

If `MEMORY_SUMMARY=true`, archived messages are summarized in batches. Relevant archived messages are retrieved by keyword overlap (`MEMORY_RETRIEVAL_LIMIT`). Summaries, facts and retrieved snippets are appended to the system prompt as a `memory context` block.

### Contextual proactive replies

Set `PROACTIVE_REPLIES=true` to let the model occasionally consider joining a conversation it was not addressed in. It is off by default because this is the easiest way to make a bot feel crowded.

When enabled, an eligible unaddressed message is sampled (`PROACTIVE_CHANCE`, default 5%) after the per-channel `PROACTIVE_COOLDOWN_MS` has passed. The model gets the recent context and must either write a short, relevant reply or output exactly `[silence]`. Silence means no message and no memory write. Proactive replies do not open conversation windows and are never used in DMs, muted channels, `RESPOND_TO_ALL` mode, or active threads.

### Images and OCR

vxAI sends image attachments to the model as OpenRouter `image_url` content parts. It includes images from the current message and from the message you replied to, up to `MAX_INPUT_IMAGES`, skipping files larger than `MAX_INPUT_IMAGE_BYTES`. Supported types: png, jpeg, webp, gif and avif.

- send an image with a question: “what is this?”
- reply to an image and ask: “describe this”
- OCR: “read the text in this image” or “ocr this”
- image-only messages get a short description prompt

The default `deepseek/deepseek-v4.1-flash` supports image input. If you switch `OPENROUTER_MODEL` to a text-only model, set `OPENROUTER_VISION_MODEL` to a vision-capable model (for example `deepseek/deepseek-v4-flash-vision-exp`). Images are sent to OpenRouter for inference.

### Insult responses

vxAI is kind by default, but can clap back when someone insults it first:

- `INSULT_RESPONSE=off` — no special comeback behaviour
- `INSULT_RESPONSE=sassy` — one dry, sarcastic line
- `INSULT_RESPONSE=profane` — one short, non-hateful insult, including blunt profanity such as “fuck you too”

Slurs, hate speech, threats, sexual harassment and attacks on protected traits are never allowed. Slurs are never repeated back. The bot only responds when insulted first and disengages after one line.

### Model-driven Fluxer actions

The model can call Fluxer actions through tools, so users can ask naturally instead of remembering commands:

- “pin that” / “unpin that” — acts on the message you replied to
- “react with 🐱” — reacts to your message or the one you replied to
- “search for what we said about cats” — returns matching snippets
- “who is that?” / “what do you know about them?” — looks up a public Fluxer profile
- “what server is this?” / “what channel is this?” — shows public server or channel details
- “what's pinned here?” — lists pinned messages
- “start a thread called cat chat” — creates a tracked thread, then keeps chatting there
- “rename/close/reopen this thread” — manages the current thread

The `!` commands remain as a manual fallback. The help text is generated from one command registry, so it stays in sync with the command list. The thinking effort shown in `!help` and `!info` comes from the active config, not a hardcoded “low”.

### Fluxer API features

Beyond chat, vxAI uses the Fluxer API for:

- **threads** — `!thread` starts a thread and makes it a dedicated conversation (all messages in that thread get answered); `!thread rename|close|open` manages it, as does the model's `manage_thread` tool
- **pins** — `!pin` / `!unpin` act on the message you replied to, and `!pins` lists recent pins
- **server and channel info** — `!server` and `!channel` show public guild/channel metadata
- **reactions** — `!react <emoji>` reacts to the replied message or the command
- **embeds** — `!info` renders a compact Fluxer embed
- **search** — `!search <query>` uses Fluxer's message search scoped to the current channel; the model's `search_messages` tool does the same unless it explicitly asks to search the whole server
- **profiles** — `!whois` and the `user_info` tool use Fluxer's user + profile endpoint for join dates, roles and public bios
- **media proxy** — vision input asks Fluxer to resize `/attachments/` and `/external/` images to 1024px before the model sees them
- **presence** — configurable `BOT_STATUS`, `BOT_ACTIVITY` and `BOT_LOCALE`
- **messages** — replies, mentions, typing indicators, attachments and message splitting

See [`docs/FLUXER-COVERAGE.md`](docs/FLUXER-COVERAGE.md) for the full map of Fluxer APIs that are used, planned, or deliberately skipped.

### Reliability

- **At-most-once messages.** Replayed gateway dispatches are deduplicated with a bounded id set, so a resume or reconnect cannot make the bot answer twice.
- **Bounded turns.** `TURN_TIMEOUT_MS` (default 180s) aborts a stuck model request and frees the channel; typing is refreshed while the turn runs.
- **Safe sends.** Attachment upload failures fall back to a text reply, and Fluxer permission/rate-limit/not-found errors become short actionable messages instead of crashes.
- **Bounded caches.** SDK message caching is off, thread tracking is capped, and memory keeps its own history/TTL/channel/fact limits.
- **Crash containment.** Unhandled rejections are logged without taking the bot offline; shutdown disconnects and flushes memory.

Moderation features are intentionally out of scope. Commands respect Fluxer permissions: if the bot cannot pin, start a thread, or react, it reports the failure instead of crashing.

### Discord bridge support

Bridges such as [Bifröst](https://github.com/KartoffelChipss/bifrost) and [Fluxcord](https://github.com/Fluxcord-Bot/core) mirror Discord messages into Fluxer as **webhook messages**. vxAI ignores those by default.

Enable bridge replies with:

```env
RESPOND_TO_BRIDGED_MESSAGES=true
# optional: answer every bridged message, not just mentions/replies/commands
BRIDGE_RESPOND_TO_ALL=false
# optional: restrict to your bridge's webhook IDs
BRIDGE_WEBHOOK_IDS=123456789012345678,987654321098765432
```

When enabled, bridged messages are treated like normal guild messages: mentions, replies, `!commands`, and `RESPOND_TO_ALL` all work. Mention detection also checks the raw `<@bot-id>` text, so it still triggers when a bridge does not hydrate `mentions`. Your bot's Fluxer reply is a normal reply, so the bridge can relay it back to Discord.

If Discord users cannot mention the Fluxer bot, set `BRIDGE_RESPOND_TO_ALL=true` to answer every bridged message, reply to one of its bridged messages, or use commands such as `!help`. Keep an eye on bridge loop protection: the bridge should ignore bot messages or otherwise avoid echoing the bot back into Fluxer.

## Configuration

All configuration is done through environment variables (see [`.env.example`](.env.example)).

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `FLUXER_BOT_TOKEN` | ✅ | — | Fluxer bot token (`<application_id>.<secret>`) |
| `OPENROUTER_API_KEY` | ✅ | — | OpenRouter API key |
| `OPENROUTER_VALIDATE_KEY` | | `true` | Validate the key with `GET /key` at startup before connecting to Fluxer |
| `FLUXER_INSTANCE_ORIGIN` | | hosted Fluxer | Origin of a self-hosted Fluxer instance (uses `/.well-known/fluxer` discovery) |
| `OPENROUTER_MODEL` | | `deepseek/deepseek-v4.1-flash` | Model or router ID |
| `OPENROUTER_VISION_MODEL` | | same as `OPENROUTER_MODEL` | Optional separate model for messages with images |
| `MAX_INPUT_IMAGES` | | `2` | Max image attachments sent to the model per message (`0` disables) |
| `MAX_INPUT_IMAGE_BYTES` | | `10000000` | Max bytes per input image |
| `OPENROUTER_REASONING_EFFORT` | | `low` | Thinking effort: `max`, `xhigh`, `high`, `medium`, `low`, `minimal`, `none`, or `off` to omit reasoning |
| `OPENROUTER_REASONING_MAX_TOKENS` | | — | Optional reasoning token budget for models that support it |
| `OPENROUTER_MODEL_FALLBACKS` | | — | Comma-separated models tried in order if the primary model fails (max 9) |
| `OPENROUTER_PROVIDER_JSON` | | — | One-line JSON `provider` object: `order`, `only`, `ignore`, `allow_fallbacks`, `require_parameters`, `data_collection`, `zdr`, `sort`, `quantizations`, `max_price`, throughput/latency percentiles |
| `OPENROUTER_SERVICE_TIER` | | — | `auto`, `default`, `flex`, `priority`, `fast`, `ultrafast`, or `scale` |
| `OPENROUTER_TRANSFORMS` | | — | `middle-out` enables OpenRouter context compression |
| `OPENROUTER_PROMPT_CACHING` | | `false` | Send `cache_control` breakpoints; `session_id` already provides sticky routing |
| `OPENROUTER_PARALLEL_TOOL_CALLS` | | `false` | Let the model request several local tools at once |
| `OPENROUTER_VALIDATE_MODEL` | | `true` | Check the primary model slug at startup (404 fails, network warns; custom gateways without `/model` should disable this) |
| `OPENROUTER_APP_CATEGORIES` | | `general-chat` | Up to 2 attribution categories, comma-separated |
| `OPENROUTER_APP_VISIBILITY` | | — | `hidden` keeps a newly attributed app out of public rankings |
| `OPENROUTER_BASE_URL` | | `https://openrouter.ai/api/v1` | API base URL override |
| `OPENROUTER_SITE_URL` | | — | `HTTP-Referer` attribution header |
| `OPENROUTER_SITE_NAME` | | `vxAI` | `X-OpenRouter-Title` attribution header |
| `SYSTEM_PROMPT` | | built-in reliable companion prompt | Custom persona/instructions |
| `OPENROUTER_SERVER_TOOLS` | | `web_search,datetime` | Comma-separated server tools: `web_search`, `datetime`, `web_fetch`; use `none` to disable |
| `OPENROUTER_WEB_SEARCH_MAX_RESULTS` | | `5` | Max results per web search (`1`–`25`) |
| `OPENROUTER_WEB_SEARCH_MAX_USES` | | `2` | Max searches per request (`1`–`10`) |
| `OPENROUTER_WEB_SEARCH_ENGINE` | | — | `auto`, `native`, `exa`, `firecrawl`, `parallel`, or `perplexity` |
| `OPENROUTER_WEB_SEARCH_CONTEXT_SIZE` | | — | `low`, `medium`, or `high` |
| `OPENROUTER_WEB_FETCH_MAX_CONTENT_TOKENS` | | — | Truncate fetched page content to an approximate token budget |
| `OPENROUTER_DATETIME_TIMEZONE` | | `UTC` | IANA timezone for the datetime server tool |
| `OPENROUTER_MAX_TOOL_CALLS` | | `3` | Max server-tool steps per request (`1`–`30`) |
| `OPENROUTER_MAX_TOKENS` | | `600` | Max completion tokens |
| `OPENROUTER_TEMPERATURE` | | `0.9` | Sampling temperature (`0`–`2`) |
| `OPENROUTER_TIMEOUT_MS` | | `60000` | Request timeout |
| `OPENROUTER_MAX_RETRIES` | | `1` | Retries for 429/5xx/network errors |
| `HISTORY_MAX_MESSAGES` | | `24` | Messages kept per channel (`0` disables memory) |
| `HISTORY_MAX_TOKENS` | | `6000` | Approximate token budget for history sent per request (`0` disables) |
| `HISTORY_ARCHIVE_MAX_MESSAGES` | | `500` | Older messages kept per channel for summaries/retrieval |
| `MEMORY_SUMMARY` | | `true` | Generate rolling summaries of archived history |
| `MEMORY_SUMMARY_BATCH` | | `10` | Archived messages per summary update |
| `MEMORY_SUMMARY_MAX_TOKENS` | | `300` | Max tokens per generated summary |
| `MEMORY_RETRIEVAL_LIMIT` | | `3` | Relevant archived messages injected per request |
| `MEMORY_MAX_FACTS` | | `20` | Max durable facts per channel/user |
| `USER_MEMORY_IN_GUILDS` | | `true` | Include per-user facts in public channels too |
| `HISTORY_TTL_MS` | | `604800000` (7 days) | Expire messages older than this (`0` = never) |
| `HISTORY_MAX_CHANNELS` | | `500` | Max channels retained in memory |
| `STORE_PATH` | | `data/memory.json` | Persistence file; `none`/empty = in-memory only |
| `BOT_PREFIX` | | `!` | Command prefix |
| `BOT_NAME` | | `vxai` | Name used for text triggers |
| `RESPOND_TO_NAME` | | `true` | Respond to clear name vocatives |
| `CONVERSATION_WINDOW_MS` | | `5000` | Keep replying to the same user for this long after a trigger (`0` disables) |
| `CONVERSATION_MAX_FOLLOWUPS` | | `2` | Max follow-ups per window before a new ping is needed (`0` = unlimited) |
| `PROACTIVE_REPLIES` | | `false` | Let the model occasionally decide whether to chime in unprompted |
| `PROACTIVE_CHANCE` | | `0.05` | Chance to evaluate an eligible unaddressed message |
| `PROACTIVE_COOLDOWN_MS` | | `600000` | Per-channel cooldown for proactive evaluation |
| `MULTI_MESSAGE_REPLIES` | | `true` | Split longer replies at blank lines into separate messages |
| `MAX_REPLY_MESSAGES` | | `3` | Max natural messages per reply (`1`–`5`) |
| `MULTI_MESSAGE_MIN_CHARS` | | `240` | Replies shorter than this stay as one message |
| `REPLY_DELAY_MS` | | `700` | Typing pause between those messages |
| `RESPOND_TO_ALL` | | `false` | Reply to every visible guild message |
| `RESPOND_TO_BRIDGED_MESSAGES` | | `false` | Answer Discord→Fluxer messages relayed as webhooks |
| `BRIDGE_RESPOND_TO_ALL` | | `false` | Answer every bridged message, not just triggers |
| `BRIDGE_WEBHOOK_IDS` | | all | Comma-separated webhook allowlist for bridge replies |
| `ALLOWED_GUILD_IDS` | | all | Comma-separated guild allowlist |
| `ALLOWED_CHANNEL_IDS` | | all | Comma-separated channel allowlist (applies to DMs too) |
| `RATE_LIMIT_PER_MINUTE` | | `8` | Per-user AI requests per minute (`0` disables) |
| `MAX_INPUT_CHARS` | | `4000` | Max user message characters sent to the model |
| `LOG_LEVEL` | | `info` | `debug`, `info`, `warn`, `error`, or `silent` |
| `BOT_STATUS` | | `online` | Presence: `online`, `idle`, `dnd`, or `invisible` |
| `BOT_ACTIVITY` | | — | Optional activity text shown under the bot's name |
| `BOT_LOCALE` | | — | Optional BCP 47 tag (for example `en-US`) sent as `Accept-Language` |
| `TURN_TIMEOUT_MS` | | `180000` | Maximum time one AI turn may occupy a channel before it is aborted |
| `INSULT_RESPONSE` | | `sassy` | When insulted first: `off`, `sassy` (dry comebacks), or `profane` (non-hateful profanity) |

### Customising the companion

The built-in persona is a reliable, thoughtful companion: it writes only in lowercase, never uses emojis, avoids corporate ai-slop, admits uncertainty, and uses at most one kaomoji when something is genuinely cool. Override it with `SYSTEM_PROMPT` in `.env`, for example:

```env
SYSTEM_PROMPT="you are vxai, a calm space nerd who keeps replies short and warm. never claim to be human."
```

To change how much DeepSeek thinks, set `OPENROUTER_REASONING_EFFORT` (`low` by default; `off` disables the reasoning field entirely). If you pick a model that does not support `reasoning.effort`, set `OPENROUTER_REASONING_EFFORT=off`.

### OpenRouter features

vxAI uses OpenRouter's [server tools](https://openrouter.ai/docs/guides/features/server-tools) through the standard `tools` array:

- **`web_search`** (default) — the model can search the web when it needs current information, with configurable result/search caps, engine, context size and optional domain filters. Search calls cost extra OpenRouter credits (for example, Exa auto search is about $0.007/request plus tokens).
- **`datetime`** (default) — gives the model the current date and time. Free and local to OpenRouter; set `OPENROUTER_DATETIME_TIMEZONE` for a non-UTC zone.
- **`web_fetch`** (opt-in) — lets the model fetch a URL when that would help. Add it to `OPENROUTER_SERVER_TOOLS`; `OPENROUTER_WEB_FETCH_MAX_CONTENT_TOKENS` bounds the returned content.

Set `OPENROUTER_SERVER_TOOLS=none` to turn server tools off entirely, and use `OPENROUTER_MAX_TOOL_CALLS` / `OPENROUTER_WEB_SEARCH_MAX_USES` to bound cost.

Routing and cost controls:

- **Fallbacks** — `OPENROUTER_MODEL_FALLBACKS` adds a `models` array after the primary model, so a provider outage or moderation refusal can fail over.
- **Provider preferences** — `OPENROUTER_PROVIDER_JSON` maps directly to OpenRouter's `provider` object, including provider order/allowlists, `data_collection`, `zdr`, sorting and price/throughput/latency limits.
- **Service tiers and transforms** — `OPENROUTER_SERVICE_TIER` and `OPENROUTER_TRANSFORMS=middle-out`.
- **Prompt caching** — `OPENROUTER_PROMPT_CACHING=true` adds cache breakpoints; channel `session_id` already keeps sticky routing warm.
- **Usage logging** — debug logs include token counts, cached/reasoning tokens, total cost and the OpenRouter generation id.
- **Startup validation** — the key is checked with `GET /key`; `OPENROUTER_VALIDATE_MODEL=true` also checks the primary model slug, context length and price, and fails fast on a missing model.

Image generation is intentionally not enabled; vxAI only attaches images that already exist at direct URLs. See [`docs/OPENROUTER-COVERAGE.md`](docs/OPENROUTER-COVERAGE.md) for the full audit of adopted and skipped OpenRouter features.

## Development

This project follows a **3:1 test-driven development** workflow in **pure TypeScript** with **strict typing**:

1. Write failing tests first (roughly three test cases per behaviour/feature).
2. Implement the smallest change that makes them pass.
3. Keep tests and source typechecked under strict settings.

```bash
npm test          # run the test suite (node:test via tsx)
npm run typecheck # strict typecheck of src/ and test/
npm run dev       # watch mode
npm run build     # compile to dist/
```

Layout:

```
src/
  index.ts        entrypoint, env loading, graceful shutdown
  config.ts       env parsing and validation
  bot.ts          Fluxer event handling, commands, AI pipeline
  openrouter.ts   OpenRouter chat completions client (fetch)
  memory.ts       per-channel conversation memory + JSON persistence
  mentions.ts     resolves <@id> mentions to readable names
  triggers.ts     command/trigger parsing, message splitting
  rate-limit.ts   sliding-window per-user limiter
  keyed-queue.ts  per-channel request serialisation with timeouts
  dedupe.ts       bounded recently-seen message ids
  typing.ts       typing-indicator refresh loop
  reply.ts        mention-safe reply chunks + attachment fallback
  fluxer-errors.ts Fluxer/REST failure classification
  threads.ts      bounded active-thread tracking
  profiles.ts     public profile formatting
  space.ts        guild/channel and pinned-message formatting
  logger.ts       minimal levelled logger
test/             strict TypeScript unit tests (node:test)
```

### Startup key check

Before connecting to Fluxer, vxAI calls OpenRouter's `GET /api/v1/key` with your API key. A typo, revoked key, or expired key fails fast with an actionable message instead of a vague `401 User not found` later:

```text
vxAI failed to start: OpenRouter rejected OPENROUTER_API_KEY (HTTP 401: User not found). Check the key for typos or create a new one at https://openrouter.ai/keys.
```

Set `OPENROUTER_VALIDATE_KEY=false` to skip the check (for example if your proxy does not expose `/key`).

See [AGENTS.md](AGENTS.md) for contributor and AI-agent guidelines, [CONTRIBUTING.md](CONTRIBUTING.md) for the PR process, and [SECURITY.md](SECURITY.md) for vulnerability reporting.

## Security

- Never commit `.env`, tokens, API keys, or `data/` (already gitignored).
- Logs never include credentials; startup errors only print the variable name / safe message.
- Bot replies disable mention parsing and reply pings to prevent mention abuse.
- With `web_search` or `web_fetch` enabled, search queries and URLs go through OpenRouter to its search/fetch backends; disable with `OPENROUTER_SERVER_TOOLS=none` if that is not acceptable.
- OpenRouter provider data policies can be tightened with `OPENROUTER_PROVIDER_JSON`, for example `{"data_collection":"deny","zdr":true}`. This may make some models unavailable; test before relying on it.
- Image attachments from messages and replies are sent to OpenRouter as image URLs for vision/OCR. Use `MAX_INPUT_IMAGES=0` to disable image input. Images are not stored in `data/memory.json`.
- Memory summaries and durable facts are sent to OpenRouter as context. Per-user facts are included in public channels when `USER_MEMORY_IN_GUILDS=true`; set it to `false` to keep them to DMs and bot-created threads. Treat `data/memory.json` as sensitive.
- Outgoing images are only created for HTTPS URLs on public hosts. Direct images need a known image extension; page URLs are fetched with a 10s timeout and 2 MB HTML limit. vxAI downloads the image bytes, checks the actual content type and size, then uploads them to Fluxer instead of hotlinking the URL. Private, localhost, credentialed and non-image URLs are ignored.
- If you believe you found a vulnerability, please follow [SECURITY.md](SECURITY.md) instead of opening a public issue.

## License

vxAI is free software: you can redistribute it and/or modify it under the terms of the **GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version**.

See [LICENSE](LICENSE) for the full text. Because this is AGPL-3.0-or-later, if you run a modified version as a network service, you must offer its corresponding source code to users of that service.
