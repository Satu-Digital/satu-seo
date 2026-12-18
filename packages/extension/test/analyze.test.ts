import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { analyze } from "../src/analyze.js";
import type { CollectedPage, FetchResult } from "../src/types.js";

const fixture = (scenario: string, name: string) => {
  try {
    return readFileSync(new URL(`../dev/fixtures/${scenario}/${name}`, import.meta.url), "utf8");
  } catch {
    return undefined;
  }
};

function result(url: string, text: string | undefined, contentType: string, extra: Partial<FetchResult> = {}): FetchResult {
  return {
    url,
    status: text === undefined ? 404 : 200,
    redirected: false,
    finalUrl: url,
    headers: { "content-type": contentType },
    contentType,
    text: text ?? "<html><title>404</title></html>",
    ...extra,
  };
}

function collected(scenario: string, overrides: Partial<CollectedPage> = {}): CollectedPage {
  const info = JSON.parse(fixture(scenario, "page.json")!) as { url: string; status?: number; words?: number; headers?: Record<string, string> };
  const origin = new URL(info.url).origin;
  return {
    url: info.url,
    collectedAt: "2026-12-18T00:00:00.000Z",
    rendered: { html: fixture(scenario, "rendered.html")!, words: info.words ?? 0 },
    raw: result(info.url, fixture(scenario, "raw.html"), "text/html", { status: info.status ?? 200, headers: { "content-type": "text/html", ...info.headers } }),
    robotsTxt: result(`${origin}/robots.txt`, fixture(scenario, "robots.txt"), "text/plain"),
    sitemap: result(`${origin}/sitemap.xml`, fixture(scenario, "sitemap.xml"), "application/xml"),
    llmsTxt: result(`${origin}/llms.txt`, fixture(scenario, "llms.txt"), "text/plain"),
    ...overrides,
  };
}

describe("analyze: a client-rendered blog post", () => {
  const report = analyze(collected("blog"));

  it("is indexable and listed in the sitemap", () => {
    expect(report.indexability.indexable).toBe(true);
    expect(report.indexability.reasons[0]).toEqual({ level: "ok", text: "Search engines can crawl and index this page." });
    expect(report.crawl.sitemap).toMatchObject({ kind: "urlset", urlCount: 4, containsPage: true });
  });

  it("shows what JavaScript adds or changes", () => {
    const changed = Object.fromEntries(report.js.diffs.filter((d) => d.change !== "same").map((d) => [d.label, d.change]));
    expect(changed).toMatchObject({ Title: "js-changed", Description: "js-added", H1: "js-added", "og:title": "js-added", "JSON-LD blocks": "js-changed" });
    expect(changed.Canonical).toBeUndefined();
    expect(report.metas.find((m) => m.key === "description")?.source).toBe("js-only");
    expect(report.metas.find((m) => m.key === "og:site_name")?.source).toBe("both");
    expect(report.jsonLd.map((b) => b.source)).toEqual(["both", "js-only"]);
    expect(report.jsonLd[1]!.types).toEqual(["BlogPosting", "Person"]);
  });

  it("builds the snippet, social card and facts from the rendered page", () => {
    expect(report.snippet.displayUrl).toBe("kopi-satu.example › blog › manual-brew-guide");
    expect(report.snippet.titleSource).toBe("title");
    expect(report.social).toMatchObject({ title: "Panduan Manual Brew di Rumah", image: "https://kopi-satu.example/img/og/manual-brew.jpg", card: "summary_large_image" });
    expect(report.facts.canonicalIsSelf).toBe(true);
    expect(report.facts.hreflang).toHaveLength(2);
    expect(report.facts.words).toBe(1240);
  });

  it("outlines headings and flags skipped levels", () => {
    expect(report.headings.map((h) => `${h.level}${h.skipped ? "!" : ""}`)).toEqual(["1", "2", "3", "2", "4!", "2"]);
  });

  it("counts images and links", () => {
    expect(report.images).toEqual({ total: 3, missingAlt: [expect.stringContaining("grinder.jpg")], decorative: 1 });
    expect(report.links).toMatchObject({ internal: 4, external: 2, nofollow: 1 });
  });

  it("reads the AI crawler policy and llms.txt", () => {
    const bot = (name: string) => report.crawl.robotsTxt.ai.find((a) => a.bot === name)?.allowed;
    expect(bot("GPTBot")).toBe(false);
    expect(bot("OAI-SearchBot")).toBe(true);
    expect(report.crawl.robotsTxt.googlebot).toMatchObject({ allowed: true, group: "*" });
    expect(report.crawl.llmsTxt).toMatchObject({ found: true, title: "Kopi Satu", linkCount: 2 });
  });

  it("runs the page rules on the rendered page", () => {
    expect(report.findings.map((f) => f.ruleId)).toContain("img-alt");
    expect(report.findings.every((f) => f.url === report.finalUrl)).toBe(true);
    expect(report.findings.find((f) => f.ruleId === "img-alt")?.why).toBeTruthy();
  });
});

describe("analyze: a page with indexing problems", () => {
  const report = analyze(collected("broken"));

  it("is not indexable, with every reason explained", () => {
    expect(report.indexability.indexable).toBe(false);
    const texts = report.indexability.reasons.map((r) => `${r.level}: ${r.text}`);
    expect(texts).toContain("error: robots.txt blocks Googlebot (Disallow: /produk/).");
    expect(texts.some((t) => t.startsWith("error: The server HTML says noindex and JavaScript removes it."))).toBe(true);
    expect(texts.some((t) => t.startsWith("warn: The canonical points to another URL"))).toBe(true);
  });

  it("reports invalid JSON-LD and missing files", () => {
    expect(report.jsonLd[0]).toMatchObject({ valid: false, types: [] });
    expect(report.crawl.sitemap.kind).toBe("missing");
    expect(report.crawl.llmsTxt.found).toBe(false);
    expect(report.findings.map((f) => f.ruleId)).toEqual(expect.arrayContaining(["h1-single", "jsonld-valid", "img-alt"]));
  });
});

describe("analyze: edge cases", () => {
  it("reads the X-Robots-Tag header and HTTP errors", () => {
    const page = collected("blog");
    page.raw = { ...page.raw!, status: 410, headers: { ...page.raw!.headers, "x-robots-tag": "noindex" } };
    const report = analyze(page);
    expect(report.indexability.indexable).toBe(false);
    expect(report.indexability.reasons.map((r) => r.text)).toEqual(
      expect.arrayContaining(["The server answers HTTP 410.", 'The X-Robots-Tag header says noindex ("noindex").']),
    );
  });

  it("flags a noindex that only JavaScript adds", () => {
    const page = collected("blog");
    page.rendered = { ...page.rendered!, html: page.rendered!.html.replace("<head>", '<head><meta name="robots" content="noindex">') };
    const reasons = analyze(page).indexability.reasons;
    expect(reasons.some((r) => r.level === "warn" && r.text.includes("added by JavaScript"))).toBe(true);
  });

  it("falls back to the server HTML when the page could not be scripted", () => {
    const { rendered: _rendered, ...rest } = collected("blog");
    const report = analyze({ ...rest, renderError: "Cannot access a chrome:// URL" });
    expect(report.js.compared).toBe(false);
    expect(report.facts.title).toBe("Kopi Satu");
  });

  it("survives a failed fetch", () => {
    const page = collected("blog");
    page.raw = { ...page.raw!, status: 0, error: "Failed to fetch", text: "" };
    const report = analyze(page);
    expect(report.fetchError).toBe("Failed to fetch");
    expect(report.js.compared).toBe(false);
    expect(report.facts.title).toContain("Panduan Manual Brew");
  });

  it("does not treat an HTML 404 page as robots.txt or llms.txt", () => {
    const page = collected("blog");
    page.robotsTxt = { ...page.robotsTxt!, status: 200, text: "<!doctype html><title>Home</title>" };
    page.llmsTxt = { ...page.llmsTxt!, status: 200, text: "<!doctype html><h1>Home</h1>" };
    const report = analyze(page);
    expect(report.crawl.robotsTxt.found).toBe(false);
    expect(report.crawl.llmsTxt.found).toBe(false);
  });
});
