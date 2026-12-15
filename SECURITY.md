# Security Policy

## Supported versions

vxAI is pre-1.0 and ships from `main`. Security fixes are applied to the latest release / `main` only.

| Version | Supported |
| --- | --- |
| `0.1.x` / `main` | ✅ |
| Older | ❌ |

## Reporting a vulnerability

**Please do not open a public GitHub issue for security problems.**

Instead, report privately using one of these channels:

1. **GitHub Security Advisories** — open the repository's **Security** tab and click **Report a vulnerability** (preferred).
2. If advisories are unavailable, contact the maintainers privately before disclosing any details publicly.

Please include:

- A description of the issue and its impact
- Steps to reproduce or a proof of concept
- Affected version / commit
- Any suggested mitigation

We will acknowledge your report as soon as possible and keep you updated on remediation. Please give us a reasonable opportunity to release a fix before public disclosure.

## Scope

In scope:

- Leakage of `FLUXER_BOT_TOKEN`, `OPENROUTER_API_KEY`, or stored conversation data
- Mention/command injection that causes unintended pings, privilege abuse, or cross-channel data leaks
- Authentication or authorisation issues in the bot
- Dependency vulnerabilities in runtime packages
- Denial-of-service vectors caused by the bot's own code (e.g. unbounded memory or request amplification)

Out of scope:

- Vulnerabilities in Fluxer itself, OpenRouter, or third-party model providers (report those to the respective project)
- Prompt injection that only affects the content of an AI reply (unless it breaks one of the guarantees above)
- Issues requiring a compromised host, shell access, or a leaked token

## Security model and operational guidance

vxAI is a self-hosted bot. The operator is responsible for the host and credentials.

- **Secrets**: `FLUXER_BOT_TOKEN` and `OPENROUTER_API_KEY` are read from environment variables / `.env`. They are never logged, sent to Fluxer, or included in error messages returned to users. `.env` and `data/` are gitignored. At startup the OpenRouter key is checked against `GET /api/v1/key`; only safe metadata (label, usage, limits) is logged, never the key. Set `OPENROUTER_VALIDATE_KEY=false` to skip that check.
- **Credentials in transit**: tokens are sent only to Fluxer (gateway/REST) and the API key only to the configured `OPENROUTER_BASE_URL` (default `https://openrouter.ai/api/v1`). Changing `OPENROUTER_BASE_URL` sends your key to that endpoint — only point it at a proxy you trust.
- **Message content**: user messages and AI replies are sent to OpenRouter and stored locally in `data/memory.json` when persistence is enabled. Treat that file as sensitive and restrict access. With `web_search`/`web_fetch` server tools enabled, search queries and URLs are sent through OpenRouter to its search/fetch backends; disable them with `OPENROUTER_SERVER_TOOLS=none` if needed.
- **Memory limits**: history is capped by `HISTORY_MAX_MESSAGES`, `HISTORY_MAX_TOKENS`, `HISTORY_ARCHIVE_MAX_MESSAGES`, `HISTORY_TTL_MS`, and `HISTORY_MAX_CHANNELS`; input is clipped by `MAX_INPUT_CHARS`; per-user requests are limited by `RATE_LIMIT_PER_MINUTE`.
- **Long-term memory**: summaries, channel facts and per-user facts are stored in `data/memory.json` and sent to OpenRouter as context. Per-user facts are included in public channels when `USER_MEMORY_IN_GUILDS=true`; set it to `false` to restrict them to DMs and bot-created threads. Old memory versions are archived, not silently overwritten.
- **Mention safety**: replies are sent with mention parsing disabled and reply pings suppressed.
- **Image input**: image attachments from a message (and from the replied-to message) are sent to OpenRouter as `image_url` content parts for vision/OCR. Only png/jpeg/webp/gif/avif under `MAX_INPUT_IMAGE_BYTES` are included, up to `MAX_INPUT_IMAGES`. Set `MAX_INPUT_IMAGES=0` to disable, and set `OPENROUTER_VISION_MODEL` if your text model is not vision-capable. Images are not stored in `data/memory.json`.
- **Image attachments**: when the model emits `image: <url>`, vxAI accepts only HTTPS URLs on public hosts. Direct images need a known extension (`.jpg`, `.jpeg`, `.png`, `.gif`, `.webp`, `.avif`). For page URLs it fetches the HTML with a 10s timeout and 2 MB limit, extracts `og:image`/`twitter:image`/`image_src`/first `<img>`, and re-validates the result. localhost, private IPs, credentials in URLs and non-image URLs are rejected. Fluxer fetches the final attachment URL. Image generation is not enabled.
- **Access control**: use `ALLOWED_GUILD_IDS` and `ALLOWED_CHANNEL_IDS` to restrict where the bot runs, and keep `RESPOND_TO_ALL=false` unless you really want it.
- **Bridge webhooks**: `RESPOND_TO_BRIDGED_MESSAGES` is off by default. When enabled, vxAI accepts messages from webhooks (Discord bridges and any other webhook in scope). Use `BRIDGE_WEBHOOK_IDS` to limit this to your bridge. Make sure the bridge has loop protection and does not echo the bot's replies back into Fluxer indefinitely.
- **Token rotation**: if a token or key is exposed, rotate it immediately in Fluxer / OpenRouter. Rotating the Fluxer bot token ends its gateway sessions.

## Dependencies

Keep runtime dependencies minimal (currently only `@fluxerjs/core`). Dependabot is configured to propose updates; review them before merging.
