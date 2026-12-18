import { describe, expect, it } from "vitest";
import {
  AI_CRAWLERS,
  chunkSitemap,
  SitemapError,
  toLlmsTxt,
  toRobotsTxt,
  toSitemap,
  toSitemapIndex,
  parseRobots,
  robotsToString,
} from "@satu-seo/core";

describe("toSitemap", () => {
  it("renders entries and escapes XML", () => {
    const xml = toSitemap([
      { loc: "https://a.example/?q=1&b=2", lastmod: "2026-12-01", changefreq: "weekly", priority: 0.8 },
    ]);
    expect(xml).toContain("<loc>https://a.example/?q=1&amp;b=2</loc>");
    expect(xml).toContain("<lastmod>2026-12-01</lastmod>");
    expect(xml).toContain("<priority>0.8</priority>");
    expect(xml).not.toContain("xmlns:image");
  });

  it("adds image and hreflang extensions only when used", () => {
    const xml = toSitemap([
      {
        loc: "https://a.example/",
        images: [{ loc: "https://a.example/x.png", title: "X & Y" }],
        alternates: [{ hreflang: "en", href: "https://a.example/en" }],
      },
    ]);
    expect(xml).toContain('xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"');
    expect(xml).toContain('<xhtml:link rel="alternate" hreflang="en" href="https://a.example/en"/>');
    expect(xml).toContain("<image:title>X &amp; Y</image:title>");
  });

  it("rejects relative URLs, bad dates and bad priorities", () => {
    expect(() => toSitemap([{ loc: "/relative" }])).toThrow(SitemapError);
    expect(() => toSitemap([{ loc: "https://a.example/", lastmod: "yesterday" }])).toThrow(SitemapError);
    expect(() => toSitemap([{ loc: "https://a.example/", priority: 2 }])).toThrow(SitemapError);
  });

  it("chunks and indexes large sets", () => {
    const entries = Array.from({ length: 5 }, (_, i) => ({ loc: `https://a.example/${i}` }));
    expect(chunkSitemap(entries, 2).map((c) => c.length)).toEqual([2, 2, 1]);
    expect(toSitemapIndex([{ loc: "https://a.example/sitemap-1.xml" }])).toContain("<sitemapindex");
  });
});

describe("toRobotsTxt", () => {
  it("renders groups and sitemaps", () => {
    expect(
      toRobotsTxt({
        rules: [{ userAgent: "*", disallow: ["/admin", "/api"] }],
        sitemaps: ["https://a.example/sitemap.xml"],
      }),
    ).toBe("User-agent: *\nDisallow: /admin\nDisallow: /api\n\nSitemap: https://a.example/sitemap.xml\n");
  });

  it("writes an empty Disallow for allow-all groups", () => {
    expect(toRobotsTxt({ rules: [{ userAgent: "*" }] })).toBe("User-agent: *\nDisallow:\n");
  });

  it("can opt out of AI training while allowing AI search", () => {
    const txt = toRobotsTxt({ rules: [{ userAgent: "*" }], aiCrawlers: { training: "disallow", search: "allow" } });
    for (const bot of AI_CRAWLERS.training) expect(txt).toContain(`User-agent: ${bot}`);
    expect(txt).toMatch(/User-agent: CCBot\n(User-agent: .*\n)*Disallow: \//);
    expect(txt).toMatch(/User-agent: OAI-SearchBot\n(User-agent: .*\n)*Allow: \//);
  });

  it("rejects line breaks that would inject directives", () => {
    expect(() => toRobotsTxt({ rules: [{ userAgent: "*", disallow: "/a\nAllow: /secret" }] })).toThrow();
  });
});

describe("toLlmsTxt", () => {
  it("follows the llms.txt structure", () => {
    const txt = toLlmsTxt({
      title: "Satu Digital",
      summary: "Agensi digital.",
      sections: [{ title: "Layanan", links: [{ title: "Web [dev]", url: "https://a.example/web.md", description: "Pembuatan website" }] }],
      optional: [{ title: "Blog", url: "https://a.example/blog.md" }],
    });
    expect(txt).toBe(
      "# Satu Digital\n\n> Agensi digital.\n\n## Layanan\n\n- [Web \\[dev\\]](https://a.example/web.md): Pembuatan website\n\n## Optional\n\n- [Blog](https://a.example/blog.md)\n",
    );
  });

  it("rejects unsafe links", () => {
    expect(() => toLlmsTxt({ title: "x", sections: [{ title: "s", links: [{ title: "a", url: "javascript:x" }] }] })).toThrow();
  });
});

describe("robots directives", () => {
  it("parses and formats round-trip", () => {
    const parsed = parseRobots("NOINDEX, follow, max-snippet:-1, max-image-preview:large");
    expect(parsed).toEqual({ index: false, follow: true, maxSnippet: -1, maxImagePreview: "large" });
    expect(robotsToString(parsed)).toBe("noindex, follow, max-snippet:-1, max-image-preview:large");
    expect(parseRobots("none")).toEqual({ index: false, follow: false });
  });
});
