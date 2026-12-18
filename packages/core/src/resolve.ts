import { cleanText, stripTags, truncate } from "./escape.js";
import { buildJsonLd } from "./jsonld.js";
import { mergeRobots, robotsToString } from "./robots-directives.js";
import type {
  AlternateLink,
  ImageInput,
  PageType,
  ResolvedImage,
  ResolvedSeo,
  SeoInput,
  SiteSeo,
} from "./types.js";
import { absoluteUrl, canonicalUrl, pageUrl, parseSiteUrl } from "./url.js";

export const DEFAULT_TITLE_TEMPLATE = "%title% | %site%";
/** Descriptions made from page content are cut to this length. */
export const DESCRIPTION_FALLBACK_LENGTH = 155;

export function resolveImage(site: URL, image: ImageInput): ResolvedImage {
  const obj = typeof image === "string" ? { url: image } : image;
  const out: ResolvedImage = { url: absoluteUrl(site, obj.url) };
  if (obj.width !== undefined) out.width = obj.width;
  if (obj.height !== undefined) out.height = obj.height;
  if (obj.alt !== undefined) out.alt = cleanText(obj.alt);
  if (obj.type !== undefined) out.type = obj.type;
  return out;
}

export function applyTitleTemplate(template: string, title: string, siteName: string): string {
  // Function replacements, so `$&` and friends in titles are kept literally.
  return cleanText(template.replace(/%title%/g, () => title).replace(/%site%/g, () => siteName));
}

function resolveTitle(site: SiteSeo, input: SeoInput["page"]): string {
  const siteName = cleanText(site.name);
  const pageTitle = input.title ? cleanText(input.title) : "";
  if (!pageTitle) return cleanText(site.defaultTitle ?? siteName);
  if (input.titleTemplate === false) return pageTitle;
  const template = input.titleTemplate ?? site.titleTemplate ?? DEFAULT_TITLE_TEMPLATE;
  return applyTitleTemplate(template, pageTitle, siteName);
}

function resolveDescription(input: SeoInput): string | undefined {
  const fromPage = input.page.description && cleanText(input.page.description);
  if (fromPage) return fromPage;
  const fromContent = input.content?.excerpt ?? input.content?.text;
  if (fromContent) {
    const text = truncate(stripTags(fromContent), DESCRIPTION_FALLBACK_LENGTH);
    if (text) return text;
  }
  const fromSite = input.site.description && cleanText(input.site.description);
  return fromSite || undefined;
}

function resolveType(input: SeoInput["page"]): PageType {
  if (input.type) return input.type;
  if (input.article) return "article";
  if (input.product) return "product";
  return "website";
}

/**
 * Resolves site and page settings into one complete, normalized result.
 *
 * Precedence: page settings, then content fallbacks, then site settings, then built-in defaults.
 * All URLs come out absolute. Unsafe URLs (`javascript:` and similar) throw a `SeoUrlError`.
 */
export function resolveSeo(input: SeoInput): ResolvedSeo {
  const { site, page } = input;
  const siteUrl = parseSiteUrl(site.url);
  const trailingSlash = site.trailingSlash ?? false;

  const title = resolveTitle(site, page);
  const description = resolveDescription(input);
  // Query strings are dropped from the canonical, except on paginated pages: each page of a
  // series (`?page=2`) is its own canonical, as Google recommends.
  const canonical = page.canonical
    ? canonicalUrl(siteUrl, page.canonical, { trailingSlash: "preserve", keepQuery: true })
    : canonicalUrl(siteUrl, page.path, { trailingSlash, keepQuery: Boolean(page.pagination) });

  const robots = mergeRobots(site.robots, page.robots);
  const robotsContent = robotsToString(robots);
  const type = resolveType(page);

  const pageImages = page.image === undefined ? [] : Array.isArray(page.image) ? page.image : [page.image];
  const images = (pageImages.length ? pageImages : site.defaultImage ? [site.defaultImage] : []).map((img) =>
    resolveImage(siteUrl, img),
  );

  const alternates: AlternateLink[] = (page.alternates ?? []).map((alt) => ({
    hreflang: alt.hreflang.trim(),
    href: pageUrl(siteUrl, alt.href, trailingSlash),
  }));

  const pagination: ResolvedSeo["pagination"] = {};
  if (page.pagination?.prev) pagination.prev = pageUrl(siteUrl, page.pagination.prev, trailingSlash);
  if (page.pagination?.next) pagination.next = pageUrl(siteUrl, page.pagination.next, trailingSlash);

  // Open Graph and Twitter use the page title without the site suffix when there is one.
  const socialTitle = page.title ? cleanText(page.title) : title;
  const siteName = cleanText(site.name);

  const resolved: ResolvedSeo = {
    title,
    canonical,
    robots,
    type,
    images,
    openGraph: { type, title: socialTitle, url: canonical, siteName, images },
    twitter: {
      card: images.length ? "summary_large_image" : "summary",
      title: socialTitle,
    },
    alternates,
    pagination,
    jsonLd: { "@context": "https://schema.org", "@graph": [] },
  };
  if (description !== undefined) {
    resolved.description = description;
    resolved.openGraph.description = description;
    resolved.twitter.description = description;
  }
  if (robotsContent !== undefined) resolved.robotsContent = robotsContent;
  if (site.locale) {
    resolved.locale = site.locale;
    resolved.openGraph.locale = site.locale;
  }
  if (site.twitter?.site) resolved.twitter.site = site.twitter.site;
  if (site.twitter?.creator) resolved.twitter.creator = site.twitter.creator;
  if (images[0]) resolved.twitter.image = images[0];
  if (page.article) resolved.article = page.article;
  if (site.facebookAppId) resolved.facebookAppId = site.facebookAppId;

  resolved.jsonLd = buildJsonLd(input, resolved, siteUrl);
  return resolved;
}
