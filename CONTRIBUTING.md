# Contributing to IssueMint

Thank you for helping improve IssueMint. Focused bug reports, accessible UI improvements, tests, translations, documentation, and small, reviewable pull requests are all welcome.

By participating, you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md). Report security problems through the private process in [SECURITY.md](SECURITY.md), not a public issue.

## Before you start

Search existing [issues](https://github.com/KanadeK/issue-mint/issues) before opening a new one. For a behavioral change, explain the user problem and the intended outcome before investing in a large implementation. Do not include private repository data, tokens, personal information, or sensitive imported YAML in an issue or test fixture.

## Local setup

Use Node.js 20 or newer and pnpm 10.

```bash
git clone https://github.com/KanadeK/issue-mint.git
cd issue-mint
pnpm install --frozen-lockfile
pnpm dev
```

Do not commit `node_modules`, `dist`, coverage output, Playwright reports, screenshots from failed tests, or local editor state.

## Making a change

1. Create a focused branch from `main`.
2. Keep domain models, YAML conversion, validation, and UI concerns in their existing layers.
3. Add or update tests that demonstrate the behavior. A bug fix should normally include a regression test.
4. Preserve local-first behavior: no backend, tracking, telemetry, advertising, AI service, or unrequested network call.
5. Keep imported content inert. Never introduce `dangerouslySetInnerHTML` or execute imported code or raw HTML.
6. Check keyboard access, visible focus, light and dark themes, English and Chinese text, and the mobile layout when UI behavior changes.
7. Update README examples or the changelog when users need to know about the change.

## Required checks

Run the same core checks as CI:

```bash
pnpm verify
pnpm test:e2e
```

For focused development, the individual commands are `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build`. Use `pnpm test:coverage` when evaluating coverage; generated reports are not committed.

## Issue Form fixtures

Files in `examples/` serve as user examples and parser fixtures. `invalid-duplicate-id.yml` and `invalid-empty-options.yml` are intentionally invalid in exactly the way their names describe. Do not make those two fixtures valid, and do not add unrelated errors to them.

Valid examples and files under `.github/ISSUE_TEMPLATE/` must parse as YAML and pass IssueMint's own supported-schema validation. Keep key order stable and use real boolean values for required rules.

## Pull requests

In the pull request description:

- describe the problem and the chosen behavior;
- list the tests and manual checks you ran;
- include real application screenshots for visible UI changes;
- call out schema, persistence, privacy, accessibility, or compatibility implications;
- keep unrelated cleanup in a separate pull request.

Maintainers may ask for a smaller scope or additional evidence before merging. Please keep discussion constructive and update the branch rather than opening duplicate pull requests.
