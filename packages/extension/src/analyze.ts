import { AI_CRAWLERS, isAllowedByRobots, parseRobots, parseRobotsTxt, type RobotsTxtVerdict } from "@satu-seo/core";
import { builtinRules, comparableUrl, extractPage, lint, type Finding, type PageSnapshot } from "@satu-seo/rules";
import type { CollectedPage, FetchResult } from "./types.js";

export type Level = "error" | "warn" | "info" | "ok";

export interface Reason {
  level: Level;
  text: string;
}

/** How a fact differs between the server HTML and the rendered DOM. */
export type Change = "same" | "js-added" | "js-changed" | "js-removed";

export interface FactDiff {
  label: string;
  raw?: string;
  rendered?: string;
  change: Change;
}

export interface MetaRow {
  key: string;
  value: string;
  /** Present in both versions, only after JavaScript, or only in the server HTML. */
  source: "both" | "js-only" | "raw-only";
}

export interface JsonLdBlock {
  index: number;
  valid: boolean;
  error?: string;
  types: string[];
  data?: unknown;
  source: "both" | "js-only";
}

export interface ReportFinding extends Finding {
  why?: string;
}

export interface Report {
  url: string;
  finalUrl: string;
  origin: string;
  status?: number;
  responseMs?: number;
  fetchError?: string;
  indexability: { indexable: boolean; reasons: Reason[] };
  snippet: { title: string; titleSource: "title" | "h1" | "none"; displayUrl: string; description: string; descriptionSource: "meta" | "none" };
  social: { title?: string; description?: string; image?: string; siteName?: string; card?: string; domain: string };
  facts: {
    title?: string;
    description?: string;
    canonical?: string;
    canonicalIsSelf?: boolean;
    robotsMeta?: string;
    xRobotsTag?: string;
    lang?: string;
    viewport?: string;
    h1s: string[];
    words?: number;
    hreflang: Array<{ hreflang: string; href: string }>;
  };
  metas: MetaRow[];
  headings: Array<{ level: number; text: string; skipped: boolean }>;
  images: { total: number; missingAlt: string[]; decorative: number };
  links: { internal: number; external: number; nofollow: number; items: Array<{ href: string; internal: boolean; rel?: string }> };
  jsonLd: JsonLdBlock[];
  js: { compared: boolean; diffs: FactDiff[]; changedCount: number };
  findings: ReportFinding[];
  counts: { errors: number; warnings: number };
  crawl: {
    robotsTxt: { found: boolean; status?: number; googlebot?: RobotsTxtVerdict; ai: Array<{ bot: string; purpose: "training" | "search"; allowed: boolean }>; sitemaps: string[] };
    sitemap: { location?: string; status?: number; kind: "urlset" | "index" | "missing" | "invalid"; urlCount: number; containsPage?: boolean };
    llmsTxt: { found: boolean; status?: number; title?: string; linkCount: number };
  };
}

const okResponse = (r: FetchResult | undefined): r is FetchResult => Boolean(r && !r.error && r.status >= 200 && r.status < 300);

const meta = (page: PageSnapshot | undefined, key: string) =>
  page?.metas.find((m) => m.name === key || m.property === key)?.content.trim() || undefined;

function metaRows(raw: PageSnapshot | undefined, rendered: PageSnapshot): MetaRow[] {
  const key = (m: PageSnapshot["metas"][number]) => m.property ?? m.name ?? "";
  const rawSet = new Set(raw?.metas.map((m) => `${key(m)}\u0000${m.content}`) ?? []);
  const renderedSet = new Set(rendered.metas.map((m) => `${key(m)}\u0000${m.content}`));
  const rows: MetaRow[] = rendered.metas.map((m) => ({
    key: key(m),
    value: m.content,
    source: !raw || rawSet.has(`${key(m)}\u0000${m.content}`) ? "both" : "js-only",
  }));
  for (const m of raw?.metas ?? []) {
    if (!renderedSet.has(`${key(m)}\u0000${m.content}`)) rows.push({ key: key(m), value: m.content, source: "raw-only" });
  }
  return rows;
}

function diff(label: string, raw: string | undefined, rendered: string | undefined): FactDiff {
  const change: Change =
    raw === rendered ? "same" : raw === undefined ? "js-added" : rendered === undefined ? "js-removed" : "js-changed";
  const out: FactDiff = { label, change };
  if (raw !== undefined) out.raw = raw;
  if (rendered !== undefined) out.rendered = rendered;
  return out;
}

function collectTypes(value: unknown, out: Set<string>) {
  if (Array.isArray(value)) value.forEach((v) => collectTypes(v, out));
  else if (value && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    const type = obj["@type"];
    if (typeof type === "string") out.add(type);
    else if (Array.isArray(type)) type.forEach((t) => typeof t === "string" && out.add(t));
    for (const [k, v] of Object.entries(obj)) if (k !== "@context") collectTypes(v, out);
  }
}

function jsonLdBlocks(raw: PageSnapshot | undefined, rendered: PageSnapshot): JsonLdBlock[] {
  const rawSet = new Set(raw?.jsonLd ?? []);
  return rendered.jsonLd.map((text, index) => {
    const block: JsonLdBlock = { index, valid: false, types: [], source: !raw || rawSet.has(text) ? "both" : "js-only" };
    try {
      block.data = JSON.parse(text);
      block.valid = true;
      const types = new Set<string>();
      collectTypes(block.data, types);
      block.types = [...types];
    } catch (error) {
      block.error = (error as Error).message;
    }
    return block;
  });
}

function displayUrl(url: string): string {
  const u = new URL(url);
  const parts = u.pathname.split("/").filter(Boolean).map((p) => decodeURIComponent(p));
  return [u.host, ...parts].join(" › ");
}

function parseSitemap(result: FetchResult | undefined, pageUrl: string): Report["crawl"]["sitemap"] {
  if (!result) return { kind: "missing", urlCount: 0 };
  const base = { location: result.url, ...(result.status ? { status: result.status } : {}) };
  if (!okResponse(result)) return { ...base, kind: "missing", urlCount: 0 };
  const locs = [...result.text.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/gi)].map((m) => m[1]!.replace(/&amp;/g, "&"));
  if (/<sitemapindex[\s>]/i.test(result.text)) return { ...base, kind: "index", urlCount: locs.length };
  if (!/<urlset[\s>]/i.test(result.text)) return { ...base, kind: "invalid", urlCount: 0 };
  const target = comparableUrl(pageUrl);
  return { ...base, kind: "urlset", urlCount: locs.length, containsPage: locs.some((l) => comparableUrl(l) === target) };
}

function parseLlmsTxt(result: FetchResult | undefined): Report["crawl"]["llmsTxt"] {
  const found = okResponse(result) && !/^\s*</.test(result.text) && /^#\s+\S/m.test(result.text);
  const out: Report["crawl"]["llmsTxt"] = { found, linkCount: 0 };
  if (result?.status) out.status = result.status;
  if (found) {
    const title = /^#\s+(.+)$/m.exec(result!.text)?.[1]?.trim();
    if (title) out.title = title;
    out.linkCount = (result!.text.match(/^\s*-\s*\[[^\]]+\]\([^)]+\)/gm) ?? []).length;
  }
  return out;
}

const isNoindex = (content: string | undefined) => (content ? parseRobots(content).index === false : false);

/** Turns collected page data into everything the panel shows. Pure: no browser APIs. */
export function analyze(page: CollectedPage): Report {
  const finalUrl = page.raw?.finalUrl || page.url;
  const origin = new URL(finalUrl).origin;
  const headers = page.raw?.headers ?? {};
  const status = page.raw && !page.raw.error ? page.raw.status : undefined;

  const rawSnap =
    page.raw && !page.raw.error && page.raw.contentType.includes("html")
      ? extractPage(page.raw.text, { url: finalUrl, status: page.raw.status, headers, origin })
      : undefined;
  // Without a rendered DOM (e.g. a page the browser refuses to script), fall back to the server HTML.
  const renderedSnap = page.rendered
    ? extractPage(page.rendered.html, { url: finalUrl, status: status ?? 200, headers, origin })
    : (rawSnap ?? extractPage("", { url: finalUrl, status: status ?? 0, headers, origin }));
  const compared = Boolean(rawSnap && page.rendered);

  // --- Crawl files
  const robotsFound = okResponse(page.robotsTxt) && !/^\s*</.test(page.robotsTxt.text);
  const parsedRobots = robotsFound ? parseRobotsTxt(page.robotsTxt!.text) : undefined;
  const googlebot = parsedRobots ? isAllowedByRobots(parsedRobots, finalUrl, "Googlebot") : undefined;
  const ai = (["training", "search"] as const).flatMap((purpose) =>
    AI_CRAWLERS[purpose].map((bot) => ({ bot, purpose, allowed: parsedRobots ? isAllowedByRobots(parsedRobots, finalUrl, bot).allowed : true })),
  );
  const sitemap = parseSitemap(page.sitemap, finalUrl);
  const llmsTxt = parseLlmsTxt(page.llmsTxt);

  // --- Rules
  const result = lint(
    { pages: [renderedSnap], origin, complete: false, ...(sitemap.containsPage ? { sitemapUrls: [finalUrl] } : {}) },
    { env: "production" },
  );
  const findings: ReportFinding[] = result.findings.map((f) => ({ ...f, why: builtinRules[f.ruleId]?.meta.why }));

  // --- Facts
  const title = renderedSnap.titles[0] || undefined;
  const description = meta(renderedSnap, "description");
  const canonical = renderedSnap.canonicals[0];
  const robotsMeta = meta(renderedSnap, "robots");
  const xRobotsTag = headers["x-robots-tag"];
  const canonicalIsSelf = canonical ? comparableUrl(canonical) === comparableUrl(finalUrl) : undefined;

  // --- Indexability, most serious first
  const reasons: Reason[] = [];
  if (page.raw?.error) reasons.push({ level: "error", text: `The page could not be fetched without the browser: ${page.raw.error}` });
  else if (status !== undefined && status >= 400) reasons.push({ level: "error", text: `The server answers HTTP ${status}.` });
  if (page.raw?.redirected) reasons.push({ level: "info", text: `Redirects to ${page.raw.finalUrl}.` });
  if (googlebot && !googlebot.allowed) {
    reasons.push({ level: "error", text: `robots.txt blocks Googlebot (${googlebot.rule!.type === "disallow" ? "Disallow" : "Allow"}: ${googlebot.rule!.path}).` });
  }
  const rawNoindex = isNoindex(meta(rawSnap, "robots")) || isNoindex(meta(rawSnap, "googlebot"));
  const renderedNoindex = isNoindex(robotsMeta) || isNoindex(meta(renderedSnap, "googlebot"));
  if (isNoindex(xRobotsTag)) reasons.push({ level: "error", text: `The X-Robots-Tag header says noindex ("${xRobotsTag}").` });
  if (rawNoindex && !renderedNoindex && compared) {
    reasons.push({ level: "error", text: "The server HTML says noindex and JavaScript removes it. Google stops at the server HTML and will not index the page." });
  } else if (renderedNoindex) {
    reasons.push({ level: "error", text: `The robots meta tag says noindex ("${robotsMeta ?? meta(renderedSnap, "googlebot")}").` });
    if (compared && !rawNoindex) reasons.push({ level: "warn", text: "The noindex is added by JavaScript; crawlers that don't render won't see it." });
  }
  if (canonical && canonicalIsSelf === false) reasons.push({ level: "warn", text: `The canonical points to another URL: ${canonical}` });
  if (!canonical) reasons.push({ level: "info", text: "No canonical URL is declared." });
  if (sitemap.kind === "urlset" && sitemap.containsPage === false) reasons.push({ level: "info", text: "This URL is not in the sitemap." });
  const indexable = !reasons.some((r) => r.level === "error");
  if (indexable) reasons.unshift({ level: "ok", text: "Search engines can crawl and index this page." });

  // --- JavaScript differences
  const diffs: FactDiff[] = rawSnap
    ? [
        diff("Title", rawSnap.titles[0], renderedSnap.titles[0]),
        diff("Description", meta(rawSnap, "description"), description),
        diff("Canonical", rawSnap.canonicals[0], canonical),
        diff("Robots", meta(rawSnap, "robots"), robotsMeta),
        diff("H1", rawSnap.h1s[0], renderedSnap.h1s[0]),
        diff("og:title", meta(rawSnap, "og:title"), meta(renderedSnap, "og:title")),
        diff("og:image", meta(rawSnap, "og:image"), meta(renderedSnap, "og:image")),
        diff("Language", rawSnap.lang, renderedSnap.lang),
        diff("JSON-LD blocks", String(rawSnap.jsonLd.length), String(renderedSnap.jsonLd.length)),
        diff("Links", String(rawSnap.links.length), String(renderedSnap.links.length)),
      ]
    : [];

  // --- Headings with skipped levels (h2 → h4)
  let previous = 0;
  const headings = renderedSnap.headings.map((h) => {
    const skipped = previous > 0 && h.level > previous + 1;
    previous = h.level;
    return { ...h, skipped };
  });

  const snippetTitle = title ?? renderedSnap.h1s[0];
  const report: Report = {
    url: page.url,
    finalUrl,
    origin,
    indexability: { indexable, reasons },
    snippet: {
      title: snippetTitle ?? new URL(finalUrl).host,
      titleSource: title ? "title" : snippetTitle ? "h1" : "none",
      displayUrl: displayUrl(finalUrl),
      description: description ?? "",
      descriptionSource: description ? "meta" : "none",
    },
    social: { domain: new URL(finalUrl).host },
    facts: {
      h1s: renderedSnap.h1s,
      hreflang: renderedSnap.alternates,
    },
    metas: metaRows(compared ? rawSnap : undefined, renderedSnap),
    headings,
    images: {
      total: renderedSnap.images.length,
      missingAlt: renderedSnap.images.filter((i) => i.alt === null).map((i) => i.src),
      decorative: renderedSnap.images.filter((i) => i.alt === "").length,
    },
    links: {
      internal: renderedSnap.links.filter((l) => l.internal).length,
      external: renderedSnap.links.filter((l) => !l.internal).length,
      nofollow: renderedSnap.links.filter((l) => /\bnofollow\b/i.test(l.rel ?? "")).length,
      items: renderedSnap.links,
    },
    jsonLd: jsonLdBlocks(compared ? rawSnap : undefined, renderedSnap),
    js: { compared, diffs, changedCount: diffs.filter((d) => d.change !== "same").length },
    findings,
    counts: { errors: result.errorCount, warnings: result.warningCount },
    crawl: {
      robotsTxt: { found: robotsFound, ai, sitemaps: parsedRobots?.sitemaps ?? [] },
      sitemap,
      llmsTxt,
    },
  };

  // Optional fields, set only when known (keeps the report free of `undefined` noise).
  if (status !== undefined) report.status = status;
  if (page.raw?.ms !== undefined) report.responseMs = page.raw.ms;
  if (page.raw?.error) report.fetchError = page.raw.error;
  if (page.robotsTxt?.status) report.crawl.robotsTxt.status = page.robotsTxt.status;
  if (googlebot) report.crawl.robotsTxt.googlebot = googlebot;
  const f = report.facts;
  if (title) f.title = title;
  if (description) f.description = description;
  if (canonical) f.canonical = canonical;
  if (canonicalIsSelf !== undefined) f.canonicalIsSelf = canonicalIsSelf;
  if (robotsMeta) f.robotsMeta = robotsMeta;
  if (xRobotsTag) f.xRobotsTag = xRobotsTag;
  if (renderedSnap.lang) f.lang = renderedSnap.lang;
  const viewport = meta(renderedSnap, "viewport");
  if (viewport) f.viewport = viewport;
  if (page.rendered) f.words = page.rendered.words;
  const s = report.social;
  const ogTitle = meta(renderedSnap, "og:title") ?? meta(renderedSnap, "twitter:title") ?? title;
  const ogDescription = meta(renderedSnap, "og:description") ?? meta(renderedSnap, "twitter:description") ?? description;
  const ogImage = meta(renderedSnap, "og:image") ?? meta(renderedSnap, "twitter:image");
  if (ogTitle) s.title = ogTitle;
  if (ogDescription) s.description = ogDescription;
  if (ogImage) s.image = new URL(ogImage, finalUrl).toString();
  const siteName = meta(renderedSnap, "og:site_name");
  if (siteName) s.siteName = siteName;
  const card = meta(renderedSnap, "twitter:card");
  if (card) s.card = card;
  return report;
}
