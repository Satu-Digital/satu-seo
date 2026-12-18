# Satu SEO

**Open-source SEO toolkit for every web stack.** Yoast tells you whether your text follows rules. Satu SEO tells you whether your pages are right, on any framework, in your editor and in CI.

- **One engine, any stack.** A zero-dependency core renders meta tags, Open Graph, a linked JSON-LD graph, sitemaps, `robots.txt` and `llms.txt`. Thin adapters plug it into Next.js today, and into Laravel, edge workers and more next.
- **SEO checks in your pipeline.** `satu-seo lint` reads your build folder or live site and fails the PR on `noindex` in production, broken canonicals, invalid JSON-LD, broken internal links, bad sitemap entries and more.
- **Rules you configure like ESLint.** Presets, severities, options, ignores and plugin rules. Every finding says *why* it matters and links to the source.
- **Ready for AI search.** `llms.txt` generation and an explicit robots policy for AI crawlers that separates *training* from *search*.

> Status: **v0.1, early.** APIs may change before 1.0. See the [roadmap](#roadmap).

## Packages

| Package | What it does |
|---|---|
| [`@satu-seo/core`](packages/core) | Resolve site + page settings, render head tags / HTML, JSON-LD graph, sitemap, robots.txt, llms.txt. No dependencies; runs in Node, edge runtimes, Deno, Bun and browsers. |
| [`@satu-seo/rules`](packages/rules) | The rules engine: extract facts from rendered HTML and run page and site-wide rules. |
| [`@satu-seo/cli`](packages/cli) | `satu-seo lint` for build folders and live URLs, with pretty, JSON and GitHub annotation output. |
| [`@satu-seo/next`](packages/next) | Next.js App Router: `generateMetadata`, `<JsonLd>`, `sitemap.ts` and `robots.ts` helpers. |
| [`extension`](packages/extension) | Chrome side panel: indexability, server HTML vs. rendered page, Google and link previews, JSON-LD, robots.txt and AI crawlers, sitemap and llms.txt for any website. |
| [`action/`](action) | GitHub Action wrapping the CLI. |
| [`spec/`](spec) | The language-neutral contract: JSON Schema and golden fixtures every port must pass. |

## Quick start (Next.js)

```bash
npm install @satu-seo/next @satu-seo/core
npm install -D @satu-seo/cli
```

```ts
// lib/seo.ts
import { createSeo } from "@satu-seo/next";

export const seo = createSeo({
  name: "Kopi Satu",
  url: "https://kopi-satu.example",
  locale: "id_ID",
  defaultImage: { url: "/og.png", width: 1200, height: 630 },
  organization: { type: "LocalBusiness", name: "Kopi Satu", logo: "/logo.png" },
});
```

```tsx
// app/blog/[slug]/page.tsx
import { JsonLd } from "@satu-seo/next";
import { seo } from "@/lib/seo";

const pageFor = (post) => ({
  path: `/blog/${post.slug}`,
  title: post.title,
  description: post.excerpt,
  article: { publishedTime: post.date, authors: [post.author] },
  breadcrumbs: [{ name: "Blog", path: "/blog" }, { name: post.title, path: `/blog/${post.slug}` }],
});

export async function generateMetadata({ params }) {
  return seo.metadata(pageFor(await getPost((await params).slug)));
}

export default async function Page({ params }) {
  const post = await getPost((await params).slug);
  return (
    <article>
      <JsonLd data={seo.jsonLd(pageFor(post))} />
      <h1>{post.title}</h1>
    </article>
  );
}
```

A complete app is in [`examples/next-app`](examples/next-app).

## Any other stack

The core has no framework code. Render the head yourself:

```ts
import { resolveSeo, toHtml, toHeadTags } from "@satu-seo/core";

const seo = resolveSeo({ site, page: { path: "/about", title: "About" } });
toHtml(seo);     // "<title>About | Site</title>\n<meta name=\"description\" ...>"
toHeadTags(seo); // [{ tag: "title", children: "..." }, { tag: "meta", attrs: {...} }, ...]
```

For non-JavaScript stacks, ports follow [`spec/`](spec): the same JSON input must produce the same output as the golden fixtures.

## Lint any site

```bash
npx @satu-seo/cli lint ./out                            # a static build folder
npx @satu-seo/cli lint https://example.com --crawl      # a live site, following links
npx @satu-seo/cli lint https://example.com --sitemap https://example.com/sitemap.xml
npx @satu-seo/cli rules                                 # list rules and their severity
npx @satu-seo/cli init                                  # create seo.config.mjs
```

```js
// seo.config.mjs
/** @type {import("@satu-seo/rules").SatuSeoConfig} */
export default {
  extends: "recommended", // or "strict"
  baseUrl: "https://example.com",
  ignore: ["/admin/**"],
  rules: {
    "title-length": ["warn", { min: 30, max: 65 }],
    "noindex-in-production": ["error", { allow: ["/search*"] }],
  },
};
```

All rules are documented in [docs/rules.md](docs/rules.md).

### In GitHub Actions

```yaml
- run: npm run build
- uses: Satu-Digital/satu-seo/action@v0
  with:
    target: out
    base-url: https://example.com
```

Problems show up as annotations on the pull request, and errors fail the job.

## Roadmap

| Version | Scope |
|---|---|
| **v0.1** (now) | Core (meta, JSON-LD graph, sitemaps, robots.txt, llms.txt), rules engine, CLI, GitHub Action, Next.js adapter |
| v0.5 | Content analysis (keyphrases with synonyms, readability) with first-class Indonesian (`lang-id`) and English, React editor panel, redirects |
| v1.0 | Rendered-page checks for JS apps, cross-site analysis (cannibalization, internal-link suggestions), Laravel port, edge adapter, stable API |

## Contributing

Contributions are welcome: new rules, language packs, adapters and ports. Read [CONTRIBUTING.md](CONTRIBUTING.md) first.

## License

[MIT](LICENSE) © Satu Digital Creative by Duluin
