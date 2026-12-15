# Contributing to vxAI

Thanks for wanting to help! vxAI is an open-source AI companion bot for Fluxer, licensed under AGPL-3.0-or-later.

## Ground rules

- Be kind and follow the [Code of Conduct](CODE_OF_CONDUCT.md).
- **Security issues go through [SECURITY.md](SECURITY.md)**, not public issues or PRs.
- By contributing, you agree your contributions are licensed under AGPL-3.0-or-later.
- Read [AGENTS.md](AGENTS.md) for the project's engineering rules. In short: **pure TypeScript, strict typing, 3:1 TDD** (tests first, roughly three test cases per behaviour).

## Development setup

Requirements: Node.js 22.13+ and npm.

```bash
git clone https://github.com/<your-username>/vxAI.git
cd vxAI
npm install
cp .env.example .env   # only needed for manual testing against Fluxer/OpenRouter
```

You do **not** need real credentials to work on the code or run the test suite.

## Checks

```bash
npm test          # unit tests (no network, no credentials)
npm run typecheck # strict typecheck of src/ and test/
npm run build     # compile TypeScript
```

All checks must pass. CI runs them on Node 22 and 24.

## Pull requests

1. Fork the repo and create a branch from `main`.
2. Add failing tests first (3:1 ratio: happy path, edge cases, failures).
3. Implement the change with strict TypeScript (no `any`/`@ts-ignore` shortcuts).
4. Update docs and `.env.example` if you add or change configuration.
5. Run `npm run typecheck && npm test && npm run build`.
6. Open a PR with a clear description of the problem, the approach, and how you tested it.

## Good first contributions

- New companion presets/personas in docs or examples
- More OpenRouter model guidance (without hardcoding paid defaults)
- Additional tests for triggers, memory edge cases, and error handling
- Compatibility fixes with new `@fluxerjs/core` releases

Please avoid adding heavy dependencies or features that require privileged access. Keep the bot safe by default.
