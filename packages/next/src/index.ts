import type { Metadata, MetadataRoute } from "next";
import { createElement, type ReactElement } from "react";
import {
  AI_CRAWLERS,
  resolveSeo,
  serializeJsonLd,
  type ContentInput,
  type JsonLdDocument,
  type PageSeo,
  type ResolvedImage,
  type ResolvedSeo,
  type RobotsTxtInput,
  type SitemapEntry,
  type SiteSeo,
} from "@satu-seo/core";

type Robots = Exclude<NonNullable<Metadata["robots"]>, string>;

function toNextRobots(seo: ResolvedSeo): Robots | undefined {
  if (!seo.robotsContent) return undefined;
  const r = seo.robots;
  const out: Robots = {};
  if (r.index !== undefined) out.index = r.index;
  if (r.follow !== undefined) out.follow = r.follow;
  if (r.noarchive) out.noarchive = true;
  if (r.nosnippet) out.nosnippet = true;
  if (r.noimageindex) out.noimageindex = true;
  if (r.maxSnippet !== undefined) out["max-snippet"] = r.maxSnippet;
  if (r.maxImagePreview !== undefined) out["max-image-preview"] = r.maxImagePreview;
  if (r.maxVideoPreview !== undefined) out["max-video-preview"] = r.maxVideoPreview;
  return out;
}

const ogImage = (img: ResolvedImage) => ({
  url: img.url,
  ...(img.width !== undefined && { width: img.width }),
  ...(img.height !== undefined && { height: img.height }),
  ...(img.alt && { alt: img.alt }),
  ...(img.type && { type: img.type }),
});

const authorName = (a: string | { name: string }) => (typeof a === "string" ? a : a.name);

/**
 * Maps resolved SEO to a Next.js `Metadata` object.
 *
 * The title is set as `{ absolute }`, so a `title.template` in a parent layout is not applied twice.
 * Next.js has no `og:type` of `product`; product pages use `website` there (the JSON-LD still says Product).
 */
export function toNextMetadata(seo: ResolvedSeo): Metadata {
  const og = seo.openGraph;
  const base = {
    title: og.title,
    url: og.url,
    siteName: og.siteName,
    ...(og.description && { description: og.description }),
    ...(og.locale && { locale: og.locale }),
    ...(og.images.length && { images: og.images.map(ogImage) }),
  };
  const article = seo.article;
  const openGraph: Metadata["openGraph"] =
    seo.type === "article"
      ? {
          ...base,
          type: "article",
          ...(article?.publishedTime && { publishedTime: article.publishedTime }),
          ...((article?.modifiedTime ?? article?.publishedTime) && { modifiedTime: article?.modifiedTime ?? article?.publishedTime }),
          ...(article?.authors?.length && { authors: article.authors.map(authorName) }),
          ...(article?.section && { section: article.section }),
          ...(article?.tags?.length && { tags: article.tags }),
        }
      : seo.type === "profile"
        ? { ...base, type: "profile" }
        : { ...base, type: "website" };

  const tw = seo.twitter;
  const metadata: Metadata = {
    title: { absolute: seo.title },
    alternates: {
      canonical: seo.canonical,
      ...(seo.alternates.length && { languages: Object.fromEntries(seo.alternates.map((a) => [a.hreflang, a.href])) }),
    },
    openGraph,
    twitter: {
      card: tw.card,
      title: tw.title,
      ...(tw.description && { description: tw.description }),
      ...(tw.site && { site: tw.site }),
      ...(tw.creator && { creator: tw.creator }),
      ...(tw.image && { images: [{ url: tw.image.url, ...(tw.image.alt && { alt: tw.image.alt }) }] }),
    },
  };
  if (seo.description) metadata.description = seo.description;
  const robots = toNextRobots(seo);
  if (robots) metadata.robots = robots;
  if (seo.pagination.prev || seo.pagination.next) {
    metadata.pagination = {
      ...(seo.pagination.prev && { previous: seo.pagination.prev }),
      ...(seo.pagination.next && { next: seo.pagination.next }),
    };
  }
  if (seo.facebookAppId) metadata.facebook = { appId: seo.facebookAppId };
  return metadata;
}

/**
 * Renders JSON-LD as a `<script type="application/ld+json">`. Safe against `</script>` injection.
 *
 * ```tsx
 * <JsonLd data={seo.jsonLd(page)} />
 * ```
 */
export function JsonLd({ data }: { data: JsonLdDocument | Record<string, unknown> }): ReactElement {
  return createElement("script", { type: "application/ld+json", dangerouslySetInnerHTML: { __html: serializeJsonLd(data) } });
}

export interface SatuSeoNext {
  site: SiteSeo;
  /** Resolves a page against the site settings. */
  resolve(page: PageSeo, content?: ContentInput): ResolvedSeo;
  /** Next.js `Metadata` for a page; return it from `generateMetadata` or export it as `metadata`. */
  metadata(page: PageSeo, content?: ContentInput): Metadata;
  /** The JSON-LD `@graph` for a page, for `<JsonLd data={...} />`. */
  jsonLd(page: PageSeo, content?: ContentInput): JsonLdDocument;
}

/**
 * Creates a site-wide helper. Define it once (for example in `lib/seo.ts`) and use it in every page.
 *
 * ```ts
 * export const seo = createSeo({ name: "Acme", url: "https://acme.example" });
 *
 * // app/about/page.tsx
 * const page = { path: "/about", title: "About" };
 * export const metadata = seo.metadata(page);
 * ```
 */
export function createSeo(site: SiteSeo): SatuSeoNext {
  const resolve = (page: PageSeo, content?: ContentInput) => resolveSeo(content ? { site, page, content } : { site, page });
  return {
    site,
    resolve,
    metadata: (page, content) => toNextMetadata(resolve(page, content)),
    jsonLd: (page, content) => resolve(page, content).jsonLd,
  };
}

const toDate = (value: Date | string | undefined) => (value === undefined ? undefined : value instanceof Date ? value : new Date(value));

/** Maps Satu SEO sitemap entries to the return value of Next.js `app/sitemap.ts`. */
export function toNextSitemap(entries: SitemapEntry[]): MetadataRoute.Sitemap {
  return entries.map((entry) => {
    const lastModified = toDate(entry.lastmod);
    return {
      url: entry.loc,
      ...(lastModified && { lastModified }),
      ...(entry.changefreq && { changeFrequency: entry.changefreq }),
      ...(entry.priority !== undefined && { priority: entry.priority }),
      ...(entry.alternates?.length && { alternates: { languages: Object.fromEntries(entry.alternates.map((a) => [a.hreflang, a.href])) } }),
      ...(entry.images?.length && { images: entry.images.map((i) => i.loc) }),
    };
  });
}

/**
 * Maps Satu SEO robots.txt input, including the AI crawler policy, to the return value of `app/robots.ts`.
 */
export function toNextRobotsTxt(input: RobotsTxtInput): MetadataRoute.Robots {
  const rules: Array<{ userAgent: string | string[]; allow?: string | string[]; disallow?: string | string[]; crawlDelay?: number }> =
    input.rules.map((rule) => ({
      userAgent: rule.userAgent,
      ...(rule.allow !== undefined && { allow: rule.allow }),
      ...(rule.disallow !== undefined && { disallow: rule.disallow }),
      ...(rule.crawlDelay !== undefined && { crawlDelay: rule.crawlDelay }),
    }));
  const ai = input.aiCrawlers;
  if (ai?.training) rules.push({ userAgent: [...AI_CRAWLERS.training], ...(ai.training === "disallow" ? { disallow: "/" } : { allow: "/" }) });
  if (ai?.search) rules.push({ userAgent: [...AI_CRAWLERS.search], ...(ai.search === "disallow" ? { disallow: "/" } : { allow: "/" }) });
  return { rules, ...(input.sitemaps?.length && { sitemap: input.sitemaps }) };
}

export type { ResolvedSeo, PageSeo, SiteSeo, ContentInput, JsonLdDocument } from "@satu-seo/core";
