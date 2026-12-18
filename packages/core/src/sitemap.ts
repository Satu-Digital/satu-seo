import { escapeXml } from "./escape.js";
import type { AlternateLink } from "./types.js";
import { isSafeHttpUrl } from "./url.js";

export type ChangeFrequency = "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never";

export interface SitemapEntry {
  /** Absolute URL of the page. */
  loc: string;
  /** Date, or an ISO 8601 date / date-time string. */
  lastmod?: Date | string;
  changefreq?: ChangeFrequency;
  /** 0.0 to 1.0. Google ignores it, other engines may not. */
  priority?: number;
  images?: Array<{ loc: string; title?: string; caption?: string }>;
  alternates?: AlternateLink[];
}

export interface SitemapIndexEntry {
  loc: string;
  lastmod?: Date | string;
}

/** The sitemap protocol allows at most 50,000 URLs per file. */
export const SITEMAP_MAX_URLS = 50_000;

export class SitemapError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SitemapError";
  }
}

function requireUrl(value: string, field: string): string {
  if (!isSafeHttpUrl(value)) throw new SitemapError(`${field} must be an absolute http(s) URL, got "${value}"`);
  return value;
}

function formatDate(value: Date | string): string {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) throw new SitemapError("lastmod is an invalid Date");
    return value.toISOString();
  }
  if (!/^\d{4}-\d{2}-\d{2}([T ][\d:.]+(Z|[+-]\d{2}:?\d{2})?)?$/.test(value)) {
    throw new SitemapError(`lastmod must be ISO 8601 (W3C datetime), got "${value}"`);
  }
  return value;
}

/** Splits entries into chunks that each fit in one sitemap file. */
export function chunkSitemap<T>(entries: T[], size: number = SITEMAP_MAX_URLS): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < entries.length; i += size) chunks.push(entries.slice(i, i + size));
  return chunks;
}

/**
 * Renders an XML sitemap. Image and hreflang extensions are added only when used.
 * Throws a `SitemapError` for invalid URLs, dates, priorities, or more than 50,000 entries.
 */
export function toSitemap(entries: SitemapEntry[]): string {
  if (entries.length > SITEMAP_MAX_URLS) {
    throw new SitemapError(`A sitemap holds at most ${SITEMAP_MAX_URLS} URLs; use chunkSitemap() and toSitemapIndex()`);
  }
  const hasImages = entries.some((e) => e.images?.length);
  const hasAlternates = entries.some((e) => e.alternates?.length);
  const ns = [
    'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"',
    hasImages ? 'xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"' : "",
    hasAlternates ? 'xmlns:xhtml="http://www.w3.org/1999/xhtml"' : "",
  ]
    .filter(Boolean)
    .join(" ");

  const lines = ['<?xml version="1.0" encoding="UTF-8"?>', `<urlset ${ns}>`];
  for (const entry of entries) {
    lines.push("  <url>");
    lines.push(`    <loc>${escapeXml(requireUrl(entry.loc, "loc"))}</loc>`);
    if (entry.lastmod !== undefined) lines.push(`    <lastmod>${escapeXml(formatDate(entry.lastmod))}</lastmod>`);
    if (entry.changefreq) lines.push(`    <changefreq>${entry.changefreq}</changefreq>`);
    if (entry.priority !== undefined) {
      if (!(entry.priority >= 0 && entry.priority <= 1)) throw new SitemapError(`priority must be 0.0–1.0, got ${entry.priority}`);
      lines.push(`    <priority>${entry.priority.toFixed(1)}</priority>`);
    }
    for (const alt of entry.alternates ?? []) {
      lines.push(
        `    <xhtml:link rel="alternate" hreflang="${escapeXml(alt.hreflang)}" href="${escapeXml(requireUrl(alt.href, "alternate href"))}"/>`,
      );
    }
    for (const image of entry.images ?? []) {
      lines.push("    <image:image>");
      lines.push(`      <image:loc>${escapeXml(requireUrl(image.loc, "image loc"))}</image:loc>`);
      if (image.title) lines.push(`      <image:title>${escapeXml(image.title)}</image:title>`);
      if (image.caption) lines.push(`      <image:caption>${escapeXml(image.caption)}</image:caption>`);
      lines.push("    </image:image>");
    }
    lines.push("  </url>");
  }
  lines.push("</urlset>");
  return lines.join("\n") + "\n";
}

/** Renders a sitemap index that points to several sitemap files. */
export function toSitemapIndex(sitemaps: SitemapIndexEntry[]): string {
  const lines = ['<?xml version="1.0" encoding="UTF-8"?>', '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'];
  for (const sitemap of sitemaps) {
    lines.push("  <sitemap>");
    lines.push(`    <loc>${escapeXml(requireUrl(sitemap.loc, "loc"))}</loc>`);
    if (sitemap.lastmod !== undefined) lines.push(`    <lastmod>${escapeXml(formatDate(sitemap.lastmod))}</lastmod>`);
    lines.push("  </sitemap>");
  }
  lines.push("</sitemapindex>");
  return lines.join("\n") + "\n";
}
