import type { PageRule, PageSnapshot } from "../types.js";
import { matchesAny } from "../url.js";

const GOOGLE = "https://developers.google.com/search/docs";

const metaContent = (page: PageSnapshot, key: string): string[] =>
  page.metas.filter((m) => m.name === key || m.property === key).map((m) => m.content);

export const titlePresent: PageRule = {
  scope: "page",
  meta: {
    id: "title-present",
    description: "Every page has a non-empty <title>.",
    why: "Google uses the title as the main source for the clickable headline in results. Without one it invents a title from page text.",
    docs: `${GOOGLE}/appearance/title-link`,
    defaultOptions: {},
  },
  check(page, ctx) {
    if (!page.titles.some((t) => t.length > 0)) ctx.report(page.url, "Page has no <title> or the title is empty.");
  },
};

export const titleSingle: PageRule = {
  scope: "page",
  meta: {
    id: "title-single",
    description: "A page has only one <title>.",
    why: "Several titles usually mean two layouts or plugins both write the head. Which one wins is unpredictable.",
    docs: `${GOOGLE}/appearance/title-link`,
    defaultOptions: {},
  },
  check(page, ctx) {
    if (page.titles.length > 1) ctx.report(page.url, `Page has ${page.titles.length} <title> elements.`, { titles: page.titles });
  },
};

export const titleLength: PageRule<{ min: number; max: number }> = {
  scope: "page",
  meta: {
    id: "title-length",
    description: "Titles are long enough to be descriptive and short enough not to be cut off.",
    why: "Google has no fixed limit, but cuts titles to the width of the results page (around 600px, often 50–60 characters). Very short titles waste the most visible spot in the result.",
    docs: `${GOOGLE}/appearance/title-link`,
    defaultOptions: { min: 30, max: 60 },
  },
  check(page, ctx) {
    const title = page.titles[0];
    if (!title) return;
    const { min, max } = ctx.options;
    const length = [...title].length;
    if (length < min) ctx.report(page.url, `Title is ${length} characters; aim for at least ${min}.`, { length, title });
    else if (length > max) ctx.report(page.url, `Title is ${length} characters; it may be cut off after about ${max}.`, { length, title });
  },
};

export const descriptionPresent: PageRule = {
  scope: "page",
  meta: {
    id: "description-present",
    description: "Every page has a meta description.",
    why: "Google often uses the meta description as the snippet under the title. Without one it picks text from the page, which may not sell the click.",
    docs: `${GOOGLE}/appearance/snippet`,
    defaultOptions: {},
  },
  check(page, ctx) {
    if (!metaContent(page, "description").some((d) => d.trim())) ctx.report(page.url, "Page has no meta description.");
  },
};

export const descriptionLength: PageRule<{ min: number; max: number }> = {
  scope: "page",
  meta: {
    id: "description-length",
    description: "Meta descriptions are neither too short nor likely to be truncated.",
    why: "Snippets are cut to the width of the results page, commonly around 150–160 characters on desktop. Very short descriptions rarely give enough reason to click.",
    docs: `${GOOGLE}/appearance/snippet`,
    defaultOptions: { min: 70, max: 160 },
  },
  check(page, ctx) {
    const description = metaContent(page, "description")[0]?.trim();
    if (!description) return;
    const { min, max } = ctx.options;
    const length = [...description].length;
    if (length < min) ctx.report(page.url, `Description is ${length} characters; aim for at least ${min}.`, { length });
    else if (length > max) ctx.report(page.url, `Description is ${length} characters; it may be cut off after about ${max}.`, { length });
  },
};

export const canonicalPresent: PageRule = {
  scope: "page",
  meta: {
    id: "canonical-present",
    description: "Every page declares a canonical URL.",
    why: "The same page is often reachable through several URLs (tracking parameters, trailing slashes, http/https). A canonical tells search engines which one to index and where to send ranking signals.",
    docs: `${GOOGLE}/crawling-indexing/consolidate-duplicate-urls`,
    defaultOptions: {},
  },
  check(page, ctx) {
    if (!page.canonicals.length) ctx.report(page.url, 'Page has no <link rel="canonical">.');
  },
};

export const canonicalValid: PageRule = {
  scope: "page",
  meta: {
    id: "canonical-valid",
    description: "There is at most one canonical, and it is an absolute http(s) URL without a fragment.",
    why: "Google ignores conflicting or invalid canonicals, so the page's preferred URL is lost.",
    docs: `${GOOGLE}/crawling-indexing/consolidate-duplicate-urls`,
    defaultOptions: {},
  },
  check(page, ctx) {
    const unique = [...new Set(page.canonicals)];
    if (unique.length > 1) ctx.report(page.url, `Page declares ${unique.length} different canonical URLs.`, { canonicals: unique });
    for (const href of unique) {
      let url: URL | undefined;
      try {
        url = new URL(href);
      } catch {
        /* reported below */
      }
      if (!url || !/^https?:$/.test(url.protocol)) ctx.report(page.url, `Canonical "${href}" is not an absolute http(s) URL.`);
      else if (url.hash) ctx.report(page.url, `Canonical "${href}" contains a fragment (#), which is ignored.`);
    }
  },
};

export const noindexInProduction: PageRule<{ allow: string[] }> = {
  scope: "page",
  meta: {
    id: "noindex-in-production",
    description: "Production pages are not blocked with noindex (unless the path is allowed).",
    why: "A noindex left over from staging removes pages from search entirely. It is one of the most common and most expensive SEO incidents after a release.",
    docs: `${GOOGLE}/crawling-indexing/block-indexing`,
    defaultOptions: { allow: [] },
  },
  check(page, ctx) {
    if (ctx.env !== "production" || matchesAny(page.url, ctx.options.allow)) return;
    const sources = [
      ...metaContent(page, "robots").map((v) => ({ from: '<meta name="robots">', v })),
      ...metaContent(page, "googlebot").map((v) => ({ from: '<meta name="googlebot">', v })),
      ...(page.headers["x-robots-tag"] ? [{ from: "X-Robots-Tag header", v: page.headers["x-robots-tag"] }] : []),
    ];
    for (const { from, v } of sources) {
      if (/(^|[\s,:])(noindex|none)(\s*,|\s*$)/i.test(v)) {
        ctx.report(page.url, `Page is set to noindex in production (${from}: "${v}").`, { source: from, value: v });
        return;
      }
    }
  },
};

export const h1Single: PageRule = {
  scope: "page",
  meta: {
    id: "h1-single",
    description: "A page has exactly one non-empty <h1>.",
    why: "The main heading tells readers and search engines what the page is about. Missing or repeated H1s often point to template mistakes. Google can handle several, so this is a warning.",
    docs: `${GOOGLE}/fundamentals/seo-starter-guide`,
    defaultOptions: {},
  },
  check(page, ctx) {
    const h1s = page.h1s.filter(Boolean);
    if (h1s.length === 0) ctx.report(page.url, "Page has no <h1>.");
    else if (h1s.length > 1) ctx.report(page.url, `Page has ${h1s.length} <h1> elements.`, { h1s });
  },
};

export const imgAlt: PageRule<{ max: number }> = {
  scope: "page",
  meta: {
    id: "img-alt",
    description: "Images have an alt attribute (alt=\"\" is fine for decorative images).",
    why: "Alt text helps Google understand images and is how screen readers describe them. A missing attribute is different from an intentionally empty one.",
    docs: `${GOOGLE}/appearance/google-images`,
    defaultOptions: { max: 5 },
  },
  check(page, ctx) {
    const missing = page.images.filter((img) => img.alt === null);
    if (!missing.length) return;
    const examples = missing.slice(0, ctx.options.max).map((img) => img.src);
    ctx.report(page.url, `${missing.length} image(s) without an alt attribute, e.g. ${examples.join(", ")}.`, {
      count: missing.length,
      examples,
    });
  },
};

export const htmlLang: PageRule = {
  scope: "page",
  meta: {
    id: "html-lang",
    description: "The <html> element has a lang attribute.",
    why: "The language helps search engines serve the page to the right audience and helps browsers and screen readers.",
    docs: "https://developer.mozilla.org/docs/Web/HTML/Global_attributes/lang",
    defaultOptions: {},
  },
  check(page, ctx) {
    if (!page.lang) ctx.report(page.url, "<html> has no lang attribute.");
  },
};

export const viewport: PageRule = {
  scope: "page",
  meta: {
    id: "viewport",
    description: "The page has a viewport meta tag.",
    why: "Google indexes the mobile version of pages. Without a viewport, mobile browsers render a zoomed-out desktop page.",
    docs: `${GOOGLE}/crawling-indexing/mobile/mobile-sites-mobile-first-indexing`,
    defaultOptions: {},
  },
  check(page, ctx) {
    if (!metaContent(page, "viewport").length) ctx.report(page.url, 'Page has no <meta name="viewport">.');
  },
};

export const ogRequired: PageRule<{ properties: string[] }> = {
  scope: "page",
  meta: {
    id: "og-required",
    description: "Pages have the basic Open Graph tags used for link previews.",
    why: "Social networks and chat apps (WhatsApp, LinkedIn, Facebook) build link previews from Open Graph tags. Without them shared links look broken.",
    docs: "https://ogp.me/",
    defaultOptions: { properties: ["og:title", "og:type", "og:image", "og:url"] },
  },
  check(page, ctx) {
    const missing = ctx.options.properties.filter((p) => !metaContent(page, p).some((v) => v.trim()));
    if (missing.length) ctx.report(page.url, `Missing Open Graph tags: ${missing.join(", ")}.`, { missing });
  },
};

export const jsonLdValid: PageRule = {
  scope: "page",
  meta: {
    id: "jsonld-valid",
    description: "Every JSON-LD block is valid JSON with @context and @type (or @graph).",
    why: "Invalid structured data is ignored, so the page loses rich results such as breadcrumbs, FAQ, products and articles.",
    docs: `${GOOGLE}/appearance/structured-data/intro-structured-data`,
    defaultOptions: {},
  },
  check(page, ctx) {
    page.jsonLd.forEach((raw, index) => {
      let data: unknown;
      try {
        data = JSON.parse(raw);
      } catch (error) {
        ctx.report(page.url, `JSON-LD block ${index + 1} is not valid JSON: ${(error as Error).message}`);
        return;
      }
      const items = Array.isArray(data) ? data : [data];
      for (const item of items) {
        if (!item || typeof item !== "object") {
          ctx.report(page.url, `JSON-LD block ${index + 1} is not an object.`);
          continue;
        }
        const node = item as Record<string, unknown>;
        if (!node["@context"]) ctx.report(page.url, `JSON-LD block ${index + 1} has no @context.`);
        if (!node["@type"] && !node["@graph"]) ctx.report(page.url, `JSON-LD block ${index + 1} has neither @type nor @graph.`);
      }
    });
  },
};

const HREFLANG = /^(x-default|[a-z]{2,3}(-[a-z0-9]{2,8})*)$/i;

export const hreflangValid: PageRule = {
  scope: "page",
  meta: {
    id: "hreflang-valid",
    description: "hreflang alternates use valid codes, absolute URLs, and include the page itself.",
    why: "Google ignores hreflang sets with invalid codes or without a self-reference, so users may land on the wrong language version.",
    docs: `${GOOGLE}/specialty/international/localized-versions`,
    defaultOptions: {},
  },
  check(page, ctx) {
    if (!page.alternates.length) return;
    for (const alt of page.alternates) {
      if (!HREFLANG.test(alt.hreflang)) ctx.report(page.url, `Invalid hreflang code "${alt.hreflang}".`);
      if (!/^https?:\/\//.test(alt.href)) ctx.report(page.url, `hreflang "${alt.hreflang}" href is not an absolute URL: "${alt.href}".`);
    }
    const self = new Set([page.url, ...page.canonicals].map((u) => u.replace(/\/$/, "")));
    if (!page.alternates.some((a) => self.has(a.href.replace(/\/$/, "")))) {
      ctx.report(page.url, "hreflang alternates do not include this page itself.");
    }
  },
};

export const pageRules = [
  titlePresent,
  titleSingle,
  titleLength,
  descriptionPresent,
  descriptionLength,
  canonicalPresent,
  canonicalValid,
  noindexInProduction,
  h1Single,
  imgAlt,
  htmlLang,
  viewport,
  ogRequired,
  jsonLdValid,
  hreflangValid,
] as const;
