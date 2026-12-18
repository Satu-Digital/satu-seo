import { parseRobots } from "@satu-seo/core";
import type { PageSnapshot, SiteRule } from "../types.js";
import { comparableUrl, matchesAny } from "../url.js";

const GOOGLE = "https://developers.google.com/search/docs";

function groupBy(pages: PageSnapshot[], key: (page: PageSnapshot) => string | undefined): Map<string, PageSnapshot[]> {
  const groups = new Map<string, PageSnapshot[]>();
  for (const page of pages) {
    const value = key(page);
    if (!value) continue;
    const list = groups.get(value) ?? [];
    list.push(page);
    groups.set(value, list);
  }
  return groups;
}

const isNoindex = (page: PageSnapshot) =>
  page.metas.some((m) => (m.name === "robots" || m.name === "googlebot") && parseRobots(m.content).index === false) ||
  (page.headers["x-robots-tag"] ? parseRobots(page.headers["x-robots-tag"]).index === false : false);

/** Pages that are meant to be indexed: status 200 and not noindex. */
const indexable = (pages: PageSnapshot[]) => pages.filter((p) => p.status < 300 && !isNoindex(p));

export const duplicateTitle: SiteRule = {
  scope: "site",
  meta: {
    id: "duplicate-title",
    description: "Indexable pages have unique titles.",
    why: "Identical titles make pages compete with each other and make it hard for searchers to tell them apart. Duplicates are usually a template that ignores the page title.",
    docs: `${GOOGLE}/appearance/title-link`,
    defaultOptions: {},
  },
  check(site, ctx) {
    for (const [title, pages] of groupBy(indexable(site.pages), (p) => p.titles[0]?.toLowerCase())) {
      if (pages.length < 2) continue;
      for (const page of pages) {
        ctx.report(page.url, `Title is shared with ${pages.length - 1} other page(s): "${page.titles[0]}".`, {
          title,
          others: pages.filter((p) => p !== page).map((p) => p.url),
        });
      }
    }
  },
};

export const duplicateDescription: SiteRule = {
  scope: "site",
  meta: {
    id: "duplicate-description",
    description: "Indexable pages have unique meta descriptions.",
    why: "A description copied across pages tells searchers nothing about each page, so Google tends to replace it with page text.",
    docs: `${GOOGLE}/appearance/snippet`,
    defaultOptions: {},
  },
  check(site, ctx) {
    const description = (p: PageSnapshot) => p.metas.find((m) => m.name === "description")?.content.trim().toLowerCase() || undefined;
    for (const [, pages] of groupBy(indexable(site.pages), description)) {
      if (pages.length < 2) continue;
      for (const page of pages) {
        ctx.report(page.url, `Meta description is shared with ${pages.length - 1} other page(s).`, {
          others: pages.filter((p) => p !== page).map((p) => p.url),
        });
      }
    }
  },
};

export const brokenInternalLink: SiteRule<{ max: number }> = {
  scope: "site",
  meta: {
    id: "broken-internal-link",
    description: "Internal links point to pages that exist.",
    why: "Broken links waste crawl budget, leak ranking signals and frustrate visitors.",
    docs: `${GOOGLE}/crawling-indexing/links-crawlable`,
    defaultOptions: { max: 10 },
  },
  check(site, ctx) {
    const byUrl = new Map(site.pages.map((p) => [comparableUrl(p.url), p]));
    for (const page of site.pages) {
      const broken = new Map<string, number | "missing">();
      for (const link of page.links) {
        if (!link.internal) continue;
        const key = comparableUrl(link.href.split("?")[0]!);
        const target = byUrl.get(key) ?? byUrl.get(comparableUrl(link.href));
        if (target && target.status >= 400) broken.set(link.href, target.status);
        else if (!target && site.complete && !looksLikeAsset(link.href)) broken.set(link.href, "missing");
      }
      if (!broken.size) continue;
      const list = [...broken.entries()].slice(0, ctx.options.max);
      ctx.report(
        page.url,
        `${broken.size} broken internal link(s): ${list.map(([href, s]) => `${href} (${s === "missing" ? "not found" : s})`).join(", ")}.`,
        { links: Object.fromEntries(broken) },
      );
    }
  },
};

const looksLikeAsset = (href: string) => /\.(pdf|jpe?g|png|gif|webp|avif|svg|ico|css|js|mjs|json|xml|txt|zip|mp4|webm|mp3|woff2?)$/i.test(new URL(href).pathname);

export const orphanPage: SiteRule<{ ignore: string[] }> = {
  scope: "site",
  meta: {
    id: "orphan-page",
    description: "Every indexable page is linked from at least one other page. `ignore` takes path globs.",
    why: "Search engines discover and value pages mainly through links. A page no other page links to is hard to find and is treated as unimportant.",
    docs: `${GOOGLE}/crawling-indexing/links-crawlable`,
    defaultOptions: { ignore: [] },
  },
  check(site, ctx) {
    // Without the full site or a sitemap, "nobody links here" cannot be told apart from "not crawled".
    if (!site.complete && !site.sitemapUrls?.length) return;
    if (site.pages.length < 2) return;
    const linked = new Set<string>();
    for (const page of site.pages) {
      const self = comparableUrl(page.url);
      for (const link of page.links) {
        const key = comparableUrl(link.href);
        if (link.internal && key !== self) linked.add(key);
      }
    }
    const root = comparableUrl(new URL("/", site.origin).toString());
    for (const page of indexable(site.pages)) {
      const key = comparableUrl(page.url);
      if (key === root || linked.has(key) || matchesAny(page.url, ctx.options.ignore)) continue;
      ctx.report(page.url, "No other page links to this page (orphan page).");
    }
  },
};

export const sitemapIndexable: SiteRule = {
  scope: "site",
  meta: {
    id: "sitemap-indexable",
    description: "The sitemap lists only indexable, canonical pages that return 200.",
    why: "A sitemap is a list of URLs you want indexed. Listing noindex, redirected, broken or non-canonical URLs sends mixed signals and makes Google trust the sitemap less.",
    docs: `${GOOGLE}/crawling-indexing/sitemaps/build-sitemap`,
    defaultOptions: {},
  },
  check(site, ctx) {
    if (!site.sitemapUrls?.length) return;
    const byUrl = new Map(site.pages.map((p) => [comparableUrl(p.url), p]));
    for (const url of site.sitemapUrls) {
      const page = byUrl.get(comparableUrl(url));
      if (!page) {
        if (site.complete) ctx.report(url, "Sitemap lists a URL that does not exist in the site.");
        continue;
      }
      if (page.status >= 300) ctx.report(url, `Sitemap lists a URL that returns ${page.status}.`);
      else if (isNoindex(page)) ctx.report(url, "Sitemap lists a URL that is set to noindex.");
      else {
        const canonical = page.canonicals[0];
        if (canonical && comparableUrl(canonical) !== comparableUrl(url)) {
          ctx.report(url, `Sitemap lists a URL whose canonical points elsewhere (${canonical}).`, { canonical });
        }
      }
    }
  },
};

export const pageStatus: SiteRule = {
  scope: "site",
  meta: {
    id: "page-status",
    description: "Checked pages return a success status.",
    why: "Pages that return 4xx or 5xx are dropped from the index, and links to them waste crawl budget.",
    docs: `${GOOGLE}/crawling-indexing/http-network-errors`,
    defaultOptions: {},
  },
  check(site, ctx) {
    for (const page of site.pages) {
      if (page.status >= 400) ctx.report(page.url, page.status === 599 ? "Page could not be fetched." : `Page returned HTTP ${page.status}.`, { status: page.status });
    }
  },
};

export const siteRules = [pageStatus, duplicateTitle, duplicateDescription, brokenInternalLink, orphanPage, sitemapIndexable] as const;
