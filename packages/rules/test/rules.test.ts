import { describe, expect, it } from "vitest";
import { resolveSeo, toHtml } from "@satu-seo/core";
import { ConfigError, defineConfig, definePageRule, extractPage, lint, type PageSnapshot, type SatuSeoConfig } from "@satu-seo/rules";

const ORIGIN = "https://satu.example";

/** Builds a realistic page with the core renderer, so rules are tested against what Satu SEO itself outputs. */
function goodHtml(path: string, title: string, body = "", extraHead = ""): string {
  const head = toHtml(
    resolveSeo({
      site: { name: "Satu Digital", url: ORIGIN, defaultImage: "/og.png" },
      page: { path, title, description: `${title}: a page long enough to make a reasonable meta description for search results.` },
    }),
  );
  return `<!doctype html><html lang="id"><head><meta name="viewport" content="width=device-width">${head}${extraHead}</head><body><h1>${title}</h1>${body}</body></html>`;
}

const page = (path: string, html: string, extra: Partial<PageSnapshot> = {}): PageSnapshot => ({
  ...extractPage(html, { url: `${ORIGIN}${path}` }),
  ...extra,
});

const run = (pages: PageSnapshot[], config: SatuSeoConfig = {}, site: { complete?: boolean; sitemapUrls?: string[] } = {}) =>
  lint({ pages, origin: ORIGIN, complete: site.complete ?? false, ...(site.sitemapUrls ? { sitemapUrls: site.sitemapUrls } : {}) }, config);

const ids = (result: ReturnType<typeof run>) => result.findings.map((f) => f.ruleId);

describe("extractPage", () => {
  it("reads head and body facts, ignoring SVG titles", () => {
    const snap = extractPage(
      `<html lang="en"><head><title>A &amp; B</title><meta name="Description" content="d &quot;x&quot;"><link rel="canonical" href="/a"><base href="https://satu.example/base/"></head>
       <body><svg><title>icon</title></svg><h1> Hello <b>world</b> </h1><img src="x.png"><img src="y.png" alt="">
       <a href="next">n</a><a href="#top">t</a><a href="mailto:a@b.c">m</a><a href="https://other.example/">o</a><a href="/cdn-cgi/l/email-protection#abc">e</a>
       <script type="application/ld+json">{"@context":"https://schema.org","@type":"Thing","name":"</b>"}</script></body></html>`,
      { url: `${ORIGIN}/a` },
    );
    expect(snap.titles).toEqual(["A & B"]);
    expect(snap.metas).toContainEqual({ name: "description", content: 'd "x"' });
    expect(snap.canonicals).toEqual([`${ORIGIN}/a`]);
    expect(snap.h1s).toEqual(["Hello world"]);
    expect(snap.headings).toEqual([{ level: 1, text: "Hello world" }]);
    expect(snap.images).toEqual([{ src: "x.png", alt: null }, { src: "y.png", alt: "" }]);
    expect(snap.links).toEqual([
      { href: `${ORIGIN}/base/next`, internal: true },
      { href: "https://other.example/", internal: false },
    ]);
    expect(JSON.parse(snap.jsonLd[0]!).name).toBe("</b>");
  });
});

describe("page rules", () => {
  it("a page rendered by @satu-seo/core passes the recommended preset", () => {
    const result = run([page("/about", goodHtml("/about", "About Satu Digital and our team"))]);
    expect(result.findings).toEqual([]);
  });

  it("flags a missing title, description, canonical, h1, lang and viewport", () => {
    const result = run([page("/x", "<html><head></head><body></body></html>")]);
    expect(ids(result)).toEqual(
      expect.arrayContaining(["title-present", "description-present", "canonical-present", "h1-single", "html-lang", "viewport", "og-required"]),
    );
    expect(result.errorCount).toBe(1); // only title-present is an error
  });

  it("checks title length with configurable options", () => {
    const html = goodHtml("/x", "Short");
    expect(ids(run([page("/x", html)]))).toContain("title-length");
    expect(ids(run([page("/x", html)], { rules: { "title-length": ["warn", { min: 5 }] } }))).not.toContain("title-length");
  });

  it("flags noindex in production only, and honours the allow list", () => {
    const html = goodHtml("/search", "Search results for products", "", '<meta name="robots" content="noindex, follow">');
    const snap = page("/search", html);
    expect(ids(run([snap]))).toContain("noindex-in-production");
    expect(ids(run([snap], { env: "staging" }))).not.toContain("noindex-in-production");
    expect(ids(run([snap], { rules: { "noindex-in-production": ["error", { allow: ["/search*"] }] } }))).not.toContain(
      "noindex-in-production",
    );
  });

  it("detects noindex sent as an X-Robots-Tag header", () => {
    const snap = page("/a", goodHtml("/a", "A page title that is long enough"), { headers: { "x-robots-tag": "noindex" } });
    expect(ids(run([snap]))).toContain("noindex-in-production");
  });

  it("flags conflicting and relative canonicals", () => {
    const snap = page("/a", "<html><head></head></html>", { canonicals: [`${ORIGIN}/a`, "a"] });
    const result = run([snap], { extends: "strict" });
    expect(result.findings.filter((f) => f.ruleId === "canonical-valid").map((f) => f.message)).toEqual([
      "Page declares 2 different canonical URLs.",
      'Canonical "a" is not an absolute http(s) URL.',
    ]);
  });

  it("flags invalid JSON-LD", () => {
    const html = goodHtml("/a", "A page title that is long enough", "", '<script type="application/ld+json">{bad json}</script>');
    expect(run([page("/a", html)]).findings.find((f) => f.ruleId === "jsonld-valid")?.message).toMatch(/not valid JSON/);
  });

  it("flags images without alt but accepts empty alt", () => {
    const html = goodHtml("/a", "A page title that is long enough", '<img src="a.png"><img src="b.png" alt="">');
    const finding = run([page("/a", html)]).findings.find((f) => f.ruleId === "img-alt");
    expect(finding?.data).toEqual({ count: 1, examples: ["a.png"] });
  });

  it("requires hreflang sets to include the page itself", () => {
    const html = goodHtml("/a", "A page title that is long enough", "", '<link rel="alternate" hreflang="en" href="https://satu.example/en/a">');
    expect(ids(run([page("/a", html)]))).toContain("hreflang-valid");
  });
});

describe("site rules", () => {
  it("flags duplicate titles and descriptions across indexable pages", () => {
    const a = page("/a", goodHtml("/a", "Same title for both of these pages"));
    const b = page("/b", goodHtml("/b", "Same title for both of these pages"));
    const result = run([a, b]);
    expect(result.findings.filter((f) => f.ruleId === "duplicate-title")).toHaveLength(2);
    expect(result.findings.filter((f) => f.ruleId === "duplicate-description")).toHaveLength(2);
  });

  it("finds broken internal links in a complete site, ignoring assets", () => {
    const home = page("/", goodHtml("/", "Home of Satu Digital agency site", '<a href="/about/">a</a><a href="/missing">m</a><a href="/doc.pdf">d</a>'));
    const about = page("/about", goodHtml("/about", "About Satu Digital and our team", '<a href="/">home</a>'));
    const result = run([home, about], {}, { complete: true });
    const broken = result.findings.filter((f) => f.ruleId === "broken-internal-link");
    expect(broken).toHaveLength(1);
    expect(broken[0]!.data).toEqual({ links: { [`${ORIGIN}/missing`]: "missing" } });
  });

  it("finds orphan pages but never the home page", () => {
    const home = page("/", goodHtml("/", "Home of Satu Digital agency site", '<a href="/about">a</a>'));
    const about = page("/about", goodHtml("/about", "About Satu Digital and our team", '<a href="/">home</a>'));
    const lonely = page("/lonely", goodHtml("/lonely", "A lonely page that nobody links to"));
    const orphans = run([home, about, lonely], {}, { complete: true }).findings.filter((f) => f.ruleId === "orphan-page");
    expect(orphans.map((f) => f.url)).toEqual([`${ORIGIN}/lonely`]);
    // Without a complete site or sitemap the rule stays silent.
    expect(ids(run([home, about, lonely]))).not.toContain("orphan-page");
  });

  it("checks that sitemap URLs are indexable and canonical", () => {
    const ok = page("/ok", goodHtml("/ok", "A page title that is long enough"));
    const noindex = page("/hidden", goodHtml("/hidden", "Hidden page with noindex robots", "", '<meta name="robots" content="noindex">'));
    const gone = page("/gone", "<html></html>", { status: 404 });
    const elsewhere = page("/dup", goodHtml("/ok", "Duplicate that canonicalizes to ok"));
    const result = run([ok, noindex, gone, elsewhere], { env: "staging" }, {
      sitemapUrls: [`${ORIGIN}/ok`, `${ORIGIN}/hidden`, `${ORIGIN}/gone`, `${ORIGIN}/dup`],
    });
    expect(result.findings.filter((f) => f.ruleId === "sitemap-indexable").map((f) => f.url).sort()).toEqual([
      `${ORIGIN}/dup`,
      `${ORIGIN}/gone`,
      `${ORIGIN}/hidden`,
    ]);
  });
});

describe("configuration", () => {
  it("rejects unknown rules, presets and severities", () => {
    expect(() => run([], { rules: { "no-such-rule": "warn" } })).toThrow(ConfigError);
    expect(() => run([], { extends: "nope" as never })).toThrow(ConfigError);
    expect(() => run([], { rules: { "title-present": "loud" as never } })).toThrow(ConfigError);
  });

  it("turns rules off and skips ignored paths", () => {
    const empty = page("/admin/x", "<html></html>");
    expect(run([empty], { ignore: ["/admin/**"] }).findings).toEqual([]);
    expect(ids(run([empty], { rules: { "title-present": "off" } }))).not.toContain("title-present");
  });

  it("strict turns warnings into errors", () => {
    const result = run([page("/x", "<html><head><title>x</title></head></html>")], { extends: "strict" });
    expect(result.warningCount).toBe(0);
    expect(result.errorCount).toBeGreaterThan(3);
  });

  it("runs plugin rules", () => {
    const noLorem = definePageRule<{ word: string }>({
      meta: { id: "no-lorem", description: "No placeholder text", why: "Placeholder text looks unfinished.", docs: "https://example.com", defaultOptions: { word: "lorem" } },
      check(p, ctx) {
        if (p.titles.some((t) => t.toLowerCase().includes(ctx.options.word))) ctx.report(p.url, "Title contains placeholder text.");
      },
    });
    const config = defineConfig({ plugins: { acme: { rules: { "no-lorem": noLorem } } }, rules: { "acme/no-lorem": "error" } });
    const result = run([page("/x", goodHtml("/x", "Lorem ipsum dolor sit amet consectetur"))], config);
    expect(result.findings).toEqual([expect.objectContaining({ ruleId: "acme/no-lorem", severity: "error" })]);
  });
});
