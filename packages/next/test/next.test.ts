import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createSeo, JsonLd, toNextRobotsTxt, toNextSitemap } from "@satu-seo/next";

const seo = createSeo({
  name: "Satu Digital",
  url: "https://satu.example",
  locale: "id_ID",
  defaultImage: { url: "/og.png", width: 1200, height: 630 },
  twitter: { site: "@satu" },
  robots: { maxImagePreview: "large" },
});

describe("createSeo().metadata", () => {
  it("maps a page to Next.js Metadata", () => {
    const metadata = seo.metadata({
      path: "/blog/a",
      title: "Artikel A",
      description: "Deskripsi.",
      article: { publishedTime: "2026-12-01", authors: ["Rina"], tags: ["seo"] },
      alternates: [{ hreflang: "en", href: "/en/blog/a" }],
    });
    expect(metadata).toEqual({
      title: { absolute: "Artikel A | Satu Digital" },
      description: "Deskripsi.",
      alternates: { canonical: "https://satu.example/blog/a", languages: { en: "https://satu.example/en/blog/a" } },
      robots: { "max-image-preview": "large" },
      openGraph: {
        type: "article",
        title: "Artikel A",
        description: "Deskripsi.",
        url: "https://satu.example/blog/a",
        siteName: "Satu Digital",
        locale: "id_ID",
        images: [{ url: "https://satu.example/og.png", width: 1200, height: 630 }],
        publishedTime: "2026-12-01",
        modifiedTime: "2026-12-01",
        authors: ["Rina"],
        tags: ["seo"],
      },
      twitter: {
        card: "summary_large_image",
        title: "Artikel A",
        description: "Deskripsi.",
        site: "@satu",
        images: [{ url: "https://satu.example/og.png" }],
      },
    });
  });

  it("maps robots and pagination", () => {
    const metadata = seo.metadata({ path: "/blog?page=2", robots: { index: false }, pagination: { prev: "/blog", next: "/blog?page=3" } });
    expect(metadata.robots).toEqual({ index: false, "max-image-preview": "large" });
    expect(metadata.pagination).toEqual({ previous: "https://satu.example/blog", next: "https://satu.example/blog?page=3" });
    expect(metadata.alternates?.canonical).toBe("https://satu.example/blog?page=2");
  });
});

describe("JsonLd", () => {
  it("renders an injection-safe script element", () => {
    const html = renderToStaticMarkup(JsonLd({ data: seo.jsonLd({ path: "/", title: "</script><script>alert(1)</script>" }) }));
    expect(html.startsWith('<script type="application/ld+json">')).toBe(true);
    expect(html.match(/<\/script>/g)).toHaveLength(1);
    const graph: Array<Record<string, unknown>> = JSON.parse(html.replace(/^<script[^>]*>|<\/script>$/g, ""))["@graph"];
    expect(graph.find((n) => n["@type"] === "WebPage")?.name).toContain("</script>");
  });
});

describe("sitemap and robots helpers", () => {
  it("maps sitemap entries", () => {
    expect(
      toNextSitemap([
        {
          loc: "https://satu.example/",
          lastmod: "2026-12-01",
          changefreq: "weekly",
          priority: 1,
          alternates: [{ hreflang: "en", href: "https://satu.example/en" }],
        },
      ]),
    ).toEqual([
      {
        url: "https://satu.example/",
        lastModified: new Date("2026-12-01"),
        changeFrequency: "weekly",
        priority: 1,
        alternates: { languages: { en: "https://satu.example/en" } },
      },
    ]);
  });

  it("expands the AI crawler policy", () => {
    const robots = toNextRobotsTxt({ rules: [{ userAgent: "*", disallow: "/admin" }], sitemaps: ["https://satu.example/sitemap.xml"], aiCrawlers: { training: "disallow" } });
    expect(robots.sitemap).toEqual(["https://satu.example/sitemap.xml"]);
    expect(robots.rules).toEqual([
      { userAgent: "*", disallow: "/admin" },
      expect.objectContaining({ disallow: "/", userAgent: expect.arrayContaining(["GPTBot", "ClaudeBot", "Google-Extended"]) }),
    ]);
  });
});
