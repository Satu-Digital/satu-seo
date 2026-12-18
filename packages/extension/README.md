# Satu SEO for Chrome

See any page the way search engines do. Open the side panel on any website and Satu SEO shows:

- **Indexability.** Can Google crawl and index this URL? Every reason is spelled out: HTTP status, `X-Robots-Tag`, robots meta, robots.txt (with the exact rule that matched), canonical pointing elsewhere, and whether the URL is in the sitemap.
- **What JavaScript changes.** Satu SEO compares the **server HTML** (fetched like a crawler, without cookies) with the **rendered page** in your tab. A title, description, canonical, robots tag or JSON-LD block that only exists after JavaScript is flagged, because crawlers read the server HTML first and some never run JavaScript.
- **Google and link previews.** Pixel-based title truncation, description length, and the Open Graph card.
- **Issues.** The same page rules as the `satu-seo lint` CLI, each with why it matters and a link to Google's documentation.
- **Meta, Content, Schema.** All meta tags (marked when added or removed by JavaScript), hreflang, the heading outline with skipped levels, images without alt text, internal and external links, and every JSON-LD block with its types.
- **Crawl files.** robots.txt with Googlebot's verdict and the policy for each AI crawler (training vs. search), the sitemap and whether it lists this page, and llms.txt.

Everything runs locally in your browser. Satu SEO sends nothing anywhere except the requests it makes to the site you are looking at.

## Install from source

```sh
npm install
npm run extension:build
```

Then open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and choose `packages/extension/dist`. Click the Satu SEO icon on any page to open the side panel.

Requires Chrome 116 or later (side panel API). Edge and other Chromium browsers work the same way.

## Permissions

| Permission | Why |
|---|---|
| `sidePanel` | The report lives in Chrome's side panel. |
| `scripting` | Reads the rendered page (`document.documentElement.outerHTML`) from the active tab. Nothing is changed on the page. |
| Host access to `http://*/*` and `https://*/*` | Fetches the page's server HTML, `/robots.txt`, the sitemap and `/llms.txt` from the site you are viewing. Requests omit cookies so you see what a crawler sees. |

The extension does not use the `tabs` permission, has no analytics, and makes no requests to Satu Digital or any third party.

## Develop

```sh
npm run extension:dev
```

This serves the real panel UI at <http://127.0.0.1:5317/panel.html?scenario=blog> with Chrome APIs replaced by fixture files from [`dev/fixtures`](dev/fixtures). Scenarios:

- `blog`: a healthy, client-rendered blog post (JavaScript adds the description, H1 and a JSON-LD block).
- `broken`: a page that is blocked by robots.txt, has `noindex` in the server HTML that JavaScript removes, invalid JSON-LD and a canonical pointing elsewhere.

Add a scenario by creating a folder with `page.json`, `raw.html`, `rendered.html` and any of `robots.txt`, `sitemap.xml`, `llms.txt`.

The analysis itself (`src/analyze.ts`) is a pure function from collected data to a report, tested in [`test/analyze.test.ts`](test/analyze.test.ts) with the same fixtures.

| Script | What it does |
|---|---|
| `npm run build -w @satu-seo/extension` | Build into `dist/` |
| `npm run zip -w @satu-seo/extension` | Build and pack `release/satu-seo-<version>.zip` for the Chrome Web Store |
| `npm run icons -w @satu-seo/extension` | Redraw the PNG icons (no dependencies) |

The shipped code is bundled with esbuild but not minified, so Chrome Web Store reviewers can read it.

## How it works

```
active tab ──executeScript──▶ rendered DOM ─┐
site ──fetch (no cookies)──▶ server HTML ───┤
       /robots.txt, sitemap, /llms.txt ─────┼──▶ analyze() ──▶ side panel
                                            │     ├ @satu-seo/rules  extractPage + lint
                                            │     └ @satu-seo/core   robots.txt matching (RFC 9309)
```

The robots.txt matcher follows RFC 9309, the standard Google uses: the most specific user-agent group wins, then the longest matching path, with `Allow` winning ties and `*` and `$` wildcards supported.
