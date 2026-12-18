import { describe, expect, it } from "vitest";
import { resolveSeo, SeoUrlError, type SiteSeo } from "@satu-seo/core";

const site: SiteSeo = {
  name: "Satu Digital",
  url: "https://satu.example",
  description: "Agensi digital di Indonesia.",
  locale: "id_ID",
  defaultImage: { url: "/og.png", width: 1200, height: 630, alt: "Satu Digital" },
  organization: { name: "Satu Digital", logo: "/logo.png", sameAs: ["https://www.linkedin.com/company/example"] },
  twitter: { site: "@satudigital" },
};

describe("resolveSeo: titles", () => {
  it("applies the default template", () => {
    expect(resolveSeo({ site, page: { path: "/about", title: "Tentang Kami" } }).title).toBe("Tentang Kami | Satu Digital");
  });

  it("uses defaultTitle, then the site name, when the page has no title", () => {
    expect(resolveSeo({ site, page: { path: "/" } }).title).toBe("Satu Digital");
    expect(resolveSeo({ site: { ...site, defaultTitle: "Satu Digital — Agensi" }, page: { path: "/" } }).title).toBe(
      "Satu Digital — Agensi",
    );
  });

  it("supports a custom template and opting out with `titleTemplate: false`", () => {
    const custom = { ...site, titleTemplate: "%site% · %title%" };
    expect(resolveSeo({ site: custom, page: { path: "/a", title: "A" } }).title).toBe("Satu Digital · A");
    expect(resolveSeo({ site: custom, page: { path: "/a", title: "Exact", titleTemplate: false } }).title).toBe("Exact");
  });

  it("keeps `$&` and similar patterns in titles literally", () => {
    expect(resolveSeo({ site, page: { path: "/x", title: "Price $& more" } }).title).toBe("Price $& more | Satu Digital");
  });

  it("uses the bare page title for Open Graph and Twitter", () => {
    const seo = resolveSeo({ site, page: { path: "/about", title: "Tentang Kami" } });
    expect(seo.openGraph.title).toBe("Tentang Kami");
    expect(seo.twitter.title).toBe("Tentang Kami");
  });
});

describe("resolveSeo: description fallbacks", () => {
  it("prefers the page description", () => {
    expect(resolveSeo({ site, page: { path: "/", description: "  Halaman   utama. " } }).description).toBe("Halaman utama.");
  });

  it("falls back to content, stripped and cut at a word boundary", () => {
    const text = `<p>${"kata ".repeat(60)}</p>`;
    const seo = resolveSeo({ site, page: { path: "/blog/a" }, content: { text } });
    expect(seo.description!.length).toBeLessThanOrEqual(155);
    expect(seo.description).toMatch(/^kata kata .*kata…$/);
  });

  it("falls back to the site description last", () => {
    expect(resolveSeo({ site, page: { path: "/x" } }).description).toBe("Agensi digital di Indonesia.");
  });

  it("leaves description undefined when nothing is available", () => {
    const { description: _omit, ...bare } = site;
    expect(resolveSeo({ site: bare, page: { path: "/x" } }).description).toBeUndefined();
  });
});

describe("resolveSeo: canonical URLs", () => {
  it("drops query strings and fragments from the page path", () => {
    expect(resolveSeo({ site, page: { path: "/blog/post?utm_source=x#top" } }).canonical).toBe("https://satu.example/blog/post");
  });

  it("follows the trailingSlash setting", () => {
    expect(resolveSeo({ site, page: { path: "/blog/" } }).canonical).toBe("https://satu.example/blog");
    expect(resolveSeo({ site: { ...site, trailingSlash: true }, page: { path: "/blog" } }).canonical).toBe(
      "https://satu.example/blog/",
    );
    expect(resolveSeo({ site: { ...site, trailingSlash: true }, page: { path: "/file.pdf" } }).canonical).toBe(
      "https://satu.example/file.pdf",
    );
  });

  it("joins paths to a site with a base path", () => {
    const sub = { ...site, url: "https://satu.example/id/" };
    expect(resolveSeo({ site: sub, page: { path: "/blog" } }).canonical).toBe("https://satu.example/id/blog");
  });

  it("accepts an explicit canonical, absolute or relative", () => {
    expect(resolveSeo({ site, page: { path: "/a", canonical: "/b" } }).canonical).toBe("https://satu.example/b");
    expect(resolveSeo({ site, page: { path: "/a", canonical: "https://other.example/b?id=2" } }).canonical).toBe(
      "https://other.example/b?id=2",
    );
  });

  it("rejects unsafe URLs", () => {
    expect(() => resolveSeo({ site, page: { path: "/a", canonical: "javascript:alert(1)" } })).toThrow(SeoUrlError);
    expect(() => resolveSeo({ site, page: { path: "/a", image: "//evil.example/x.png" } })).toThrow(SeoUrlError);
    expect(() => resolveSeo({ site: { ...site, url: "satu.example" }, page: { path: "/" } })).toThrow(SeoUrlError);
  });
});

describe("resolveSeo: robots, images and types", () => {
  it("merges site and page robots, page winning", () => {
    const seo = resolveSeo({
      site: { ...site, robots: { index: true, follow: true, maxImagePreview: "large" } },
      page: { path: "/search", robots: { index: false } },
    });
    expect(seo.robotsContent).toBe("noindex, follow, max-image-preview:large");
  });

  it("outputs no robots content when nothing is set", () => {
    expect(resolveSeo({ site, page: { path: "/" } }).robotsContent).toBeUndefined();
  });

  it("uses the site default image and a large Twitter card", () => {
    const seo = resolveSeo({ site, page: { path: "/" } });
    expect(seo.images[0]).toEqual({ url: "https://satu.example/og.png", width: 1200, height: 630, alt: "Satu Digital" });
    expect(seo.twitter.card).toBe("summary_large_image");
  });

  it("uses a summary card without images", () => {
    const { defaultImage: _omit, ...bare } = site;
    expect(resolveSeo({ site: bare, page: { path: "/" } }).twitter.card).toBe("summary");
  });

  it("infers the page type", () => {
    expect(resolveSeo({ site, page: { path: "/", article: {} } }).type).toBe("article");
    expect(resolveSeo({ site, page: { path: "/", product: {} } }).type).toBe("product");
    expect(resolveSeo({ site, page: { path: "/" } }).type).toBe("website");
  });
});
