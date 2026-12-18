import { readdir, readFile, stat } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { extractPage, type PageSnapshot } from "@satu-seo/rules";

export const USER_AGENT = "satu-seo/0.1 (+https://github.com/Satu-Digital/satu-seo)";

/** Build-output files that are not real pages. */
const SKIP_FILES = /(^|\/)(404|500|_not-found|_error)(\/index)?\.html?$/i;
const SKIP_DIRS = new Set(["node_modules", "_next", ".git", "assets", "static"]);

async function walk(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) out.push(...(await walk(join(dir, entry.name))));
    } else if (/\.html?$/i.test(entry.name)) out.push(join(dir, entry.name));
  }
  return out;
}

/** Maps a file in a build folder to its public URL: `about/index.html` → `/about/`, `about.html` → `/about`. */
export function fileToUrl(root: string, file: string, origin: string): string {
  const rel = relative(root, file).split(sep).join("/");
  const path = rel.replace(/(^|\/)index\.html?$/i, "$1").replace(/\.html?$/i, "");
  return new URL(`/${path}`, origin).toString();
}

/** Finds the site origin from the home page's canonical or og:url, for when `--base-url` is not given. */
async function guessOrigin(root: string, files: string[]): Promise<string | undefined> {
  const home = files.find((f) => /^index\.html?$/i.test(relative(root, f))) ?? files[0];
  if (!home) return undefined;
  const html = await readFile(home, "utf8");
  const match =
    /<link[^>]+rel=["']canonical["'][^>]*href=["'](https?:\/\/[^"']+)["']/i.exec(html) ??
    /<meta[^>]+property=["']og:url["'][^>]*content=["'](https?:\/\/[^"']+)["']/i.exec(html);
  return match ? new URL(match[1]!).origin : undefined;
}

export interface DirResult {
  pages: PageSnapshot[];
  origin: string;
  sitemapUrls?: string[];
}

/** Reads every HTML page in a static build folder (Next.js `out/`, Astro `dist/`, ...). */
export async function readBuildDir(root: string, baseUrl: string | undefined): Promise<DirResult> {
  const files = (await walk(root)).filter((f) => !SKIP_FILES.test(relative(root, f).split(sep).join("/")));
  const origin = baseUrl ? new URL(baseUrl).origin : await guessOrigin(root, files);
  if (!origin) {
    throw new Error(`Cannot tell the site's URL for ${root}. Pass --base-url https://your-site.example or set baseUrl in the config.`);
  }
  const pages: PageSnapshot[] = [];
  for (const file of files) {
    const html = await readFile(file, "utf8");
    pages.push(extractPage(html, { url: fileToUrl(root, file, origin), origin, source: file }));
  }
  const result: DirResult = { pages, origin };
  const sitemapFile = join(root, "sitemap.xml");
  if (await exists(sitemapFile)) {
    // Sitemap URLs carry the production origin; map them onto the linted origin.
    result.sitemapUrls = parseSitemapXml(await readFile(sitemapFile, "utf8")).urls.map((u) => {
      const url = new URL(u);
      return new URL(url.pathname + url.search, origin).toString();
    });
  }
  return result;
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

/** Extracts `<loc>` values. Distinguishes a sitemap index from a URL set. */
export function parseSitemapXml(xml: string): { urls: string[]; sitemaps: string[] } {
  const locs = [...xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/gi)].map((m) =>
    m[1]!.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'"),
  );
  return /<sitemapindex[\s>]/i.test(xml) ? { urls: [], sitemaps: locs } : { urls: locs, sitemaps: [] };
}

async function fetchText(url: string): Promise<{ status: number; url: string; text: string; headers: Record<string, string> }> {
  const response = await fetch(url, { headers: { "user-agent": USER_AGENT, accept: "text/html,application/xml;q=0.9,*/*;q=0.8" }, redirect: "follow" });
  const headers: Record<string, string> = {};
  response.headers.forEach((value, key) => (headers[key] = value));
  return { status: response.status, url: response.url || url, text: await response.text(), headers };
}

/** Reads a sitemap (URL or file), following sitemap indexes, up to `limit` URLs. */
export async function readSitemap(location: string, limit: number): Promise<string[]> {
  const queue = [location];
  const urls: string[] = [];
  const seen = new Set<string>();
  while (queue.length && urls.length < limit) {
    const next = queue.shift()!;
    if (seen.has(next)) continue;
    seen.add(next);
    const xml = /^https?:/i.test(next) ? (await fetchText(next)).text : await readFile(next, "utf8");
    const parsed = parseSitemapXml(xml);
    queue.push(...parsed.sitemaps);
    urls.push(...parsed.urls);
  }
  return urls.slice(0, limit);
}

export interface CrawlOptions {
  maxPages: number;
  concurrency: number;
  /** Follow internal links from the start URLs. */
  follow: boolean;
  onPage?: (url: string, done: number) => void;
}

/** Fetches pages over HTTP, optionally following internal links breadth-first. */
export async function crawl(startUrls: string[], options: CrawlOptions): Promise<{ pages: PageSnapshot[]; origin: string }> {
  const origin = new URL(startUrls[0]!).origin;
  const queue = [...startUrls];
  const seen = new Set(startUrls.map(normalize));
  const pages: PageSnapshot[] = [];

  async function worker() {
    while (queue.length && pages.length < options.maxPages) {
      const url = queue.shift()!;
      let snapshot: PageSnapshot;
      try {
        const res = await fetchText(url);
        const isHtml = (res.headers["content-type"] ?? "text/html").includes("html");
        snapshot = extractPage(isHtml ? res.text : "", { url: res.url, status: res.status, headers: res.headers, origin });
      } catch (error) {
        snapshot = extractPage("", { url, status: 599, origin });
        process.stderr.write(`  ! ${url}: ${(error as Error).message}\n`);
      }
      pages.push(snapshot);
      options.onPage?.(url, pages.length);
      if (!options.follow) continue;
      for (const link of snapshot.links) {
        const key = normalize(link.href);
        if (link.internal && !seen.has(key) && seen.size < options.maxPages * 3) {
          seen.add(key);
          queue.push(link.href);
        }
      }
    }
  }

  await Promise.all(Array.from({ length: Math.max(1, options.concurrency) }, worker));
  return { pages: pages.slice(0, options.maxPages), origin };
}

const normalize = (url: string) => url.replace(/#.*$/, "").replace(/\/$/, "");
