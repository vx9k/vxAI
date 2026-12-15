# Changelog

All notable changes to vxAI are documented here. This project follows [Semantic Versioning](https://semver.org/).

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
