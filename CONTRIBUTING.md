# Contributing to Satu SEO

Thanks for helping. This guide covers setup, the design rules the project depends on, and how to add a rule.

## Setup

Requires Node.js 20 or newer.

```bash
npm install
npm run build        # compile all packages
npm test             # run every test (against source, no build needed)
npm run typecheck    # build + type-check the tests
```

Try the end-to-end flow with the example app:

```bash
npm run build && npm run example:build && npm run example:lint
```

## Design rules

These keep the core trustworthy. Pull requests that break them will be asked to change.

1. **`@satu-seo/core` has zero runtime dependencies and no I/O.** No `fetch`, no file system, no framework imports. It must run in Node, edge runtimes, Deno, Bun and browsers.
2. **The pipeline is model → resolve → render.** `resolveSeo` does all merging, fallbacks and URL normalization. Renderers (`toHeadTags`, `toHtml`, adapters) only format.
3. **Everything that reaches HTML is escaped,** and JSON-LD goes through `serializeJsonLd`. Unsafe URLs (`javascript:`, `data:`, protocol-relative) throw.
4. **`spec/` is the contract.** Any change to output must update the golden fixtures (`npm run fixtures:update`) and the JSON Schema, and the diff must be reviewed like code.
5. **Adapters stay thin.** If an adapter needs logic, it probably belongs in the core.

## Adding a rule

1. Add it to `packages/rules/src/rules/page.ts` (one page at a time) or `site.ts` (across pages).
2. Fill in `meta`: `description` (what), `why` (the search reason, in plain words) and `docs` (the primary source, usually Google Search Central). A rule without a clear "why" and a source will not be merged.
3. Add it to the `recommended` preset in `presets.ts` with a severity. **Errors** are for things that break indexing or rich results. **Warnings** are for quality.
4. Add tests in `packages/rules/test/` for both a passing and a failing page.
5. Regenerate the rules reference: `npm run build && node scripts/gen-rules-doc.mjs`.

Rules must not produce findings for a page rendered correctly by `@satu-seo/core`. A test enforces this.

## Changesets and releases

Every user-facing change needs a changeset:

```bash
npx changeset
```

All `@satu-seo/*` packages share one version. Merging the "Version packages" PR publishes to npm.

## Commit and PR style

- Small, focused PRs with tests.
- Conventional commit prefixes (`feat:`, `fix:`, `docs:`, `chore:`) are appreciated.

## Code of conduct

By taking part you agree to the [Code of Conduct](CODE_OF_CONDUCT.md).
