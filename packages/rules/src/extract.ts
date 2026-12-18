import { Parser } from "htmlparser2";
import type { PageSnapshot } from "./types.js";

export interface ExtractOptions {
  /** Final URL of the page. Relative links are resolved against it (or against `<base href>`). */
  url: string;
  status?: number;
  headers?: Record<string, string>;
  source?: string;
  /** Origin whose links count as internal. Defaults to the page's own origin. */
  origin?: string;
}

const collapse = (s: string) => s.replace(/\s+/g, " ").trim();

/**
 * Infrastructure paths that are never content pages. Cloudflare, for example, rewrites
 * `mailto:` links to `/cdn-cgi/l/email-protection`, which deliberately returns 404 to bots.
 */
const INFRASTRUCTURE_PATH = /^\/cdn-cgi\//;

function resolve(href: string, base: string): string | undefined {
  try {
    const url = new URL(href.trim(), base);
    url.hash = "";
    return url.toString();
  } catch {
    return undefined;
  }
}

/** Parses rendered HTML into a `PageSnapshot`. Tolerates broken markup, like browsers do. */
export function extractPage(html: string, options: ExtractOptions): PageSnapshot {
  const page: PageSnapshot = {
    url: options.url,
    status: options.status ?? 200,
    headers: Object.fromEntries(Object.entries(options.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v])),
    titles: [],
    metas: [],
    canonicals: [],
    alternates: [],
    h1s: [],
    headings: [],
    images: [],
    links: [],
    jsonLd: [],
  };
  if (options.source) page.source = options.source;
  const origin = options.origin ?? new URL(options.url).origin;

  let base = options.url;
  let svgDepth = 0;
  let capture: { kind: "title" | "heading" | "jsonld"; text: string; level?: number } | null = null;
  const rawLinks: Array<{ href: string; rel?: string }> = [];
  const rawCanonicals: string[] = [];
  const rawAlternates: Array<{ hreflang: string; href: string }> = [];

  const parser = new Parser(
    {
      onopentag(name, attrs) {
        if (name === "svg") svgDepth++;
        if (svgDepth > 0) return;
        switch (name) {
          case "html":
            if (attrs.lang !== undefined) page.lang = attrs.lang.trim();
            break;
          case "base":
            if (attrs.href) base = resolve(attrs.href, options.url) ?? base;
            break;
          case "title":
            capture = { kind: "title", text: "" };
            break;
          case "h1":
          case "h2":
          case "h3":
          case "h4":
          case "h5":
          case "h6":
            capture = { kind: "heading", text: "", level: Number(name[1]) };
            break;
          case "script":
            if ((attrs.type ?? "").trim().toLowerCase() === "application/ld+json") capture = { kind: "jsonld", text: "" };
            break;
          case "meta": {
            const content = attrs.content ?? "";
            const meta: PageSnapshot["metas"][number] = { content };
            if (attrs.name) meta.name = attrs.name.trim().toLowerCase();
            if (attrs.property) meta.property = attrs.property.trim().toLowerCase();
            if (meta.name || meta.property) page.metas.push(meta);
            break;
          }
          case "link": {
            const rel = (attrs.rel ?? "").toLowerCase().split(/\s+/);
            if (rel.includes("canonical") && attrs.href !== undefined) rawCanonicals.push(attrs.href);
            if (rel.includes("alternate") && attrs.hreflang && attrs.href) rawAlternates.push({ hreflang: attrs.hreflang, href: attrs.href });
            break;
          }
          case "img":
            page.images.push({ src: attrs.src ?? attrs["data-src"] ?? "", alt: attrs.alt ?? null });
            break;
          case "a":
            if (attrs.href !== undefined) rawLinks.push({ href: attrs.href, ...(attrs.rel ? { rel: attrs.rel } : {}) });
            break;
        }
      },
      ontext(text) {
        if (capture) capture.text += text;
      },
      onclosetag(name) {
        if (name === "svg" && svgDepth > 0) {
          svgDepth--;
          return;
        }
        if (svgDepth > 0 || !capture) return;
        if (name === "title" && capture.kind === "title") page.titles.push(collapse(decode(capture.text)));
        else if (/^h[1-6]$/.test(name) && capture.kind === "heading") {
          const text = collapse(decode(capture.text));
          page.headings.push({ level: capture.level!, text });
          if (capture.level === 1) page.h1s.push(text);
        }
        else if (name === "script" && capture.kind === "jsonld") page.jsonLd.push(capture.text.trim());
        else return;
        capture = null;
      },
    },
    { decodeEntities: false, lowerCaseTags: true, lowerCaseAttributeNames: true, recognizeSelfClosing: true },
  );
  parser.write(html);
  parser.end();

  // Attribute values were left encoded so script text stays raw; decode them now.
  for (const meta of page.metas) meta.content = decode(meta.content);
  for (const img of page.images) {
    img.src = decode(img.src);
    if (img.alt !== null) img.alt = decode(img.alt);
  }
  page.canonicals = rawCanonicals.map((href) => resolve(decode(href), base) ?? decode(href));
  page.alternates = rawAlternates.map((a) => ({ hreflang: decode(a.hreflang).trim(), href: resolve(decode(a.href), base) ?? decode(a.href) }));
  for (const link of rawLinks) {
    const href = decode(link.href).trim();
    if (!href || /^(mailto|tel|javascript|data|sms):/i.test(href) || href.startsWith("#")) continue;
    const abs = resolve(href, base);
    if (!abs || !/^https?:/.test(abs) || INFRASTRUCTURE_PATH.test(new URL(abs).pathname)) continue;
    page.links.push({ href: abs, ...(link.rel ? { rel: link.rel } : {}), internal: new URL(abs).origin === origin });
  }
  return page;
}

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0" };

/** Decodes numeric and the common named HTML entities. */
function decode(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    if (entity[0] === "#") {
      const code = entity[1] === "x" || entity[1] === "X" ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
      return Number.isFinite(code) && code <= 0x10ffff ? String.fromCodePoint(code) : match;
    }
    return NAMED[entity.toLowerCase()] ?? match;
  });
}
