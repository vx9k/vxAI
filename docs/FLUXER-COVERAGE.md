# Fluxer API coverage

This is the working map between the Fluxer documentation and vxAI. It records
what the bot uses today, what is planned, and what is deliberately out of scope.
Keep it in sync when a feature is added or removed.

Status key:

- **used** — implemented and covered by tests
- **partial** — some capabilities are used; the rest is planned
- **planned** — useful and compatible with the project, not implemented yet
- **skipped** — intentionally not used (security, policy, or bot-token limits)

## Topics

| Area | Status | Notes |
| --- | --- | --- |
| [Uploads](https://docs.fluxer.com/topics/uploads/) | partial | Outgoing images are downloaded and sent as multipart attachments by `@fluxerjs/core`. The SDK also exposes `requestAttachmentUploads` / `completeAttachmentUploads` for the pre-signed flow; large-file uploads should use it explicitly in a later phase. |
| [Locales](https://docs.fluxer.com/topics/locales/) | used | `BOT_LOCALE` is sent as `Accept-Language`, so API errors and messages come back in the configured language. Reply language is chosen by the model from the conversation, not forced. |
| [Errors](https://docs.fluxer.com/http-api/errors/) | used | `src/fluxer-errors.ts` classifies 401/403/404/429/5xx, network failures and Fluxer error codes into safe replies. Raw server messages are never echoed to chat. |
| [Rate limits](https://docs.fluxer.com/topics/rate-limits/) | used | The SDK REST layer owns route/global buckets and 429 retries. vxAI adds a per-user chat limiter and maps exhausted limits to an actionable reply. |

## HTTP API

| Area | Status | Notes |
| --- | --- | --- |
| [Users](https://docs.fluxer.com/http-api/users/) | used | `!whois` / `!profile` and the `user_info` model tool use `client.users.fetchWithProfile`. |
| [Current user](https://docs.fluxer.com/http-api/users/current-user/) | used | Startup, presence and `!info` read `client.user`; the bot never edits its own account. |
| [User settings and metadata](https://docs.fluxer.com/http-api/users/settings/) | skipped | Bot tokens cannot use personal settings, and the companion does not need presence metadata beyond the configured status/activity. |
| [Channels](https://docs.fluxer.com/http-api/channels/) | used | Sending, typing and pinned-message listing are used; `!channel` and `channel_info` format public channel metadata. Channel edits are not performed. |
| [Messages](https://docs.fluxer.com/http-api/messages/) | used | Replies, chunked messages, attachments, reactions, pin/unpin, pinned listing, search and message references. Message caching in the SDK is disabled (`messages: false`) because history lives in `ConversationMemory`. |
| [Polls](https://docs.fluxer.com/http-api/polls/) | planned | Polls are behind the `polls` experiment and the SDK has no poll helper yet. Add a `create_poll` tool with raw REST only when the experiment is generally available. |
| [Threads](https://docs.fluxer.com/http-api/threads/) | used | `!thread` and the `start_thread` tool create threads. `!thread rename|close|open` and the `manage_thread` tool manage them. Threads are tracked in a bounded set, archived/deleted threads stop being answered automatically, and `!stop` archives the current thread. |
| [Thread members](https://docs.fluxer.com/http-api/thread-members/) | planned | The SDK exposes member add/remove/list. Useful for private threads, not needed for the current public-thread flow. |
| [Forums](https://docs.fluxer.com/http-api/forums/) | planned | Forum/media posts need `ThreadManager.createPost` on a known parent channel. Add when the bot is invited to a forum channel and a command/tool needs to create posts. |
| [Read states](https://docs.fluxer.com/http-api/read-states/) | skipped | Read state is a per-account UI concern. Bots do not need to mark messages read to answer them. |
| [Favorites](https://docs.fluxer.com/http-api/favorites/) | skipped | Bot tokens get 403 `ACCESS_DENIED` / `FAVORITES_UNAVAILABLE`. |
| [Memes](https://docs.fluxer.com/http-api/memes/) | skipped | Bot tokens cannot use the collection routes; image sending already covers the companion's use case. |
| [GIFs](https://docs.fluxer.com/http-api/gifs/) | skipped | GIF search requires a session token; bot and OAuth2 tokens get 403 `ACCESS_DENIED`. |
| [Webhooks](https://docs.fluxer.com/http-api/webhooks/) | partial | Incoming Discord bridge webhooks are supported (`RESPOND_TO_BRIDGED_MESSAGES`, `BRIDGE_WEBHOOK_IDS`). The bot does not create or manage webhooks. |
| [Guilds](https://docs.fluxer.com/http-api/guilds/) | used | Guild names/counts feed context and `!info`; `!server` and `server_info` show public name, member counts, creation date and features. Guild management is out of scope. |
| [Guild channels](https://docs.fluxer.com/http-api/guild-channels/) | used | Channel names feed the situation block; `!channel` and `channel_info` show type, topic, slowmode and thread state. Channel edits are not performed. |
| [Guild members](https://docs.fluxer.com/http-api/guild-members/) | used | Nicknames and join dates appear in profiles; member editing is not performed. |
| [Guild member search](https://docs.fluxer.com/http-api/guild-member-search/) | skipped | The route requires at least one moderation permission (`MANAGE_GUILD`, `MANAGE_ROLES`, `MANAGE_NICKNAMES`, `BAN_MEMBERS`, `MODERATE_MEMBERS`, `KICK_MEMBERS`). vxAI avoids asking for those, so name lookup stays mention/reply based. |
| [Guild emojis](https://docs.fluxer.com/http-api/guild-emojis/) | partial | Custom emoji reactions work through `react`; listing/managing emojis is not needed. |
| [Guild moderation](https://docs.fluxer.com/http-api/guild-moderation/) | skipped | Moderation is explicitly out of scope for vxAI and would need permissions the companion should not request. |
| [Guild stickers](https://docs.fluxer.com/http-api/guild-stickers/) | skipped | The companion does not send stickers; manage-only routes are unnecessary. |
| [Unfurl](https://docs.fluxer.com/http-api/unfurl/) | skipped | The route is user-only; bot tokens get 403 `ACCESS_DENIED`. The model can still read pages with `web_fetch`. |
| [Search](https://docs.fluxer.com/http-api/search/) | used | `!search` and the `search_messages` tool search the current channel, or the whole server only when explicitly asked. |

## Gateway

| Area | Status | Notes |
| --- | --- | --- |
| [Overview](https://docs.fluxer.com/gateway/overview/) | used | `@fluxerjs/core` owns the WebSocket, heartbeats, identify/resume and framing. |
| [Commands](https://docs.fluxer.com/gateway/commands/) | partial | Only Identify/Resume/presence are needed. Guild-member requests, voice and stage commands are not used. |
| [Events](https://docs.fluxer.com/gateway/events/) | partial | `Ready`, `Resumed`, `MessageCreate`, `ThreadUpdate`, `ThreadDelete`, `ChannelDelete`, shard disconnect/reconnect/error and `Error` are consumed. Replayed message ids are deduplicated. |
| [Threads](https://docs.fluxer.com/gateway/threads/) | used | Thread update/delete events remove archived threads from the active set. |
| [Limits and rate limits](https://docs.fluxer.com/gateway/limits-and-rate-limits/) | used | Payload/heartbeat budgets are handled by the SDK. The bot adds no unsolicited gateway traffic. |
| [Opcodes and close codes](https://docs.fluxer.com/gateway/opcodes-and-close-codes/) | used | Disconnect codes and shard errors are logged with their code. Reconnect/identify backoff is SDK-owned. |

## Media proxy

| Area | Status | Notes |
| --- | --- | --- |
| [Overview](https://docs.fluxer.com/media-proxy/overview/) | used | Attachment and proxy URLs are treated as opaque, signed URLs; vxAI never rewrites the signature. |
| [Routes](https://docs.fluxer.com/media-proxy/routes/) | partial | `/attachments/` and `/external/` URLs are recognized. |
| [Transformations](https://docs.fluxer.com/media-proxy/transformations/) | used | Vision input asks the media proxy for `width=1024` so large screenshots/avatars do not waste model tokens. Unrelated or already-sized URLs are left alone. |
| [Upload relay](https://docs.fluxer.com/media-proxy/upload-relay/) | partial | The SDK chooses storage vs relay for multipart uploads. The explicit pre-signed flow is planned for large files. |
| [Responses and limits](https://docs.fluxer.com/media-proxy/responses-and-limits/) | used | Outgoing downloads are capped at 10 MB and validated by content type; incoming vision images are capped by `MAX_INPUT_IMAGE_BYTES`. |

## Reliability invariants

1. A message id is processed at most once per process (bounded 5,000-entry set).
2. One AI turn cannot occupy a channel forever (`TURN_TIMEOUT_MS`, default 180s); the
   AbortSignal reaches OpenRouter and the request is cancelled.
3. Typing is refreshed every 8 seconds while a turn runs, and the timer is unref'd.
4. Attachment sends fall back to text if Fluxer rejects the upload.
5. Fluxer failures are classified into permission/not-found/rate-limit/auth/server/
   network replies without echoing raw server messages or credentials.
6. SDK message caching is disabled; memory has explicit size, token, TTL and channel
   limits. Thread tracking and deduplication are bounded too.
7. Persistence writes to a temp file, renames atomically, and cleans the temp file on
   failure; corrupt or incompatible files are archived instead of crashing startup.
8. Gateway shard disconnects, reconnects, errors and required sharding are logged;
   unhandled rejections are logged without taking the bot offline.
