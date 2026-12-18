# @satu-seo/rules

## 0.2.0

### Minor Changes

- 6374910: First public release: framework-neutral core (meta tags, Open Graph, Twitter, linked JSON-LD graph, sitemaps, robots.txt with AI crawler policy, llms.txt), ESLint-style rules engine with 21 page and site rules, `satu-seo lint` CLI with GitHub annotations, GitHub Action, and the Next.js App Router adapter.
- e323f8d: Core: `parseRobotsTxt` and `isAllowedByRobots` (RFC 9309 matching), `jsonLdIds` for linking your own JSON-LD nodes into the graph, organization `alternateName`, `contactPoint` and `parentOrganization`, site `alternateName`, and `webPageType` (for example `ContactPage`). Rules: the page snapshot now includes the full h1–h6 outline, and links under `/cdn-cgi/` are no longer treated as pages.

### Patch Changes

- Updated dependencies [6374910]
- Updated dependencies [e323f8d]
  - @satu-seo/core@0.2.0
