import { escapeHtml, serializeJsonLd } from "./escape.js";
import type { HeadTag, ResolvedImage, ResolvedSeo } from "./types.js";

export interface HeadTagOptions {
  /** Include the JSON-LD `<script>`. Default `true`. Set `false` when the framework renders it separately. */
  jsonLd?: boolean;
}

const meta = (attrs: Record<string, string>): HeadTag => ({ tag: "meta", attrs });
const link = (attrs: Record<string, string>): HeadTag => ({ tag: "link", attrs });

function ogImageTags(image: ResolvedImage): HeadTag[] {
  const tags = [meta({ property: "og:image", content: image.url })];
  if (image.url.startsWith("https:")) tags.push(meta({ property: "og:image:secure_url", content: image.url }));
  if (image.type) tags.push(meta({ property: "og:image:type", content: image.type }));
  if (image.width !== undefined) tags.push(meta({ property: "og:image:width", content: String(image.width) }));
  if (image.height !== undefined) tags.push(meta({ property: "og:image:height", content: String(image.height) }));
  if (image.alt) tags.push(meta({ property: "og:image:alt", content: image.alt }));
  return tags;
}

/**
 * Turns resolved SEO into a list of framework-neutral head elements, in a stable order:
 * title, description, robots, canonical, alternates, pagination, Open Graph, Twitter, JSON-LD.
 */
export function toHeadTags(seo: ResolvedSeo, options: HeadTagOptions = {}): HeadTag[] {
  const tags: HeadTag[] = [{ tag: "title", children: seo.title }];
  if (seo.description) tags.push(meta({ name: "description", content: seo.description }));
  if (seo.robotsContent) tags.push(meta({ name: "robots", content: seo.robotsContent }));
  tags.push(link({ rel: "canonical", href: seo.canonical }));
  for (const alt of seo.alternates) tags.push(link({ rel: "alternate", hreflang: alt.hreflang, href: alt.href }));
  if (seo.pagination.prev) tags.push(link({ rel: "prev", href: seo.pagination.prev }));
  if (seo.pagination.next) tags.push(link({ rel: "next", href: seo.pagination.next }));

  const og = seo.openGraph;
  if (og.locale) tags.push(meta({ property: "og:locale", content: og.locale }));
  tags.push(meta({ property: "og:type", content: og.type }));
  tags.push(meta({ property: "og:title", content: og.title }));
  if (og.description) tags.push(meta({ property: "og:description", content: og.description }));
  tags.push(meta({ property: "og:url", content: og.url }));
  tags.push(meta({ property: "og:site_name", content: og.siteName }));
  for (const image of og.images) tags.push(...ogImageTags(image));
  if (seo.facebookAppId) tags.push(meta({ property: "fb:app_id", content: seo.facebookAppId }));

  const article = seo.article;
  if (seo.type === "article" && article) {
    if (article.publishedTime) tags.push(meta({ property: "article:published_time", content: article.publishedTime }));
    const modified = article.modifiedTime ?? article.publishedTime;
    if (modified) tags.push(meta({ property: "article:modified_time", content: modified }));
    if (article.section) tags.push(meta({ property: "article:section", content: article.section }));
    for (const tag of article.tags ?? []) tags.push(meta({ property: "article:tag", content: tag }));
  }

  const tw = seo.twitter;
  tags.push(meta({ name: "twitter:card", content: tw.card }));
  if (tw.site) tags.push(meta({ name: "twitter:site", content: tw.site }));
  if (tw.creator) tags.push(meta({ name: "twitter:creator", content: tw.creator }));
  tags.push(meta({ name: "twitter:title", content: tw.title }));
  if (tw.description) tags.push(meta({ name: "twitter:description", content: tw.description }));
  if (tw.image) {
    tags.push(meta({ name: "twitter:image", content: tw.image.url }));
    if (tw.image.alt) tags.push(meta({ name: "twitter:image:alt", content: tw.image.alt }));
  }

  if (options.jsonLd !== false && seo.jsonLd["@graph"].length) {
    tags.push({ tag: "script", attrs: { type: "application/ld+json" }, children: serializeJsonLd(seo.jsonLd) });
  }
  return tags;
}

function renderAttrs(attrs: Record<string, string>): string {
  return Object.entries(attrs)
    .map(([key, value]) => ` ${key}="${escapeHtml(value)}"`)
    .join("");
}

/** Renders one head element as HTML. Values are escaped; script content is already safe JSON. */
export function renderTag(tag: HeadTag): string {
  switch (tag.tag) {
    case "title":
      return `<title>${escapeHtml(tag.children)}</title>`;
    case "meta":
      return `<meta${renderAttrs(tag.attrs)}>`;
    case "link":
      return `<link${renderAttrs(tag.attrs)}>`;
    case "script":
      return `<script${renderAttrs(tag.attrs)}>${tag.children}</script>`;
  }
}

/** Renders resolved SEO as an HTML string for `<head>`, one element per line. */
export function toHtml(seo: ResolvedSeo, options: HeadTagOptions = {}): string {
  return toHeadTags(seo, options).map(renderTag).join("\n");
}
