/** Returns true for http and https URLs only. Rejects `javascript:`, `data:` and anything unparseable. */
export function isSafeHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export class SeoUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SeoUrlError";
  }
}

/**
 * Parses the site URL. It must be an absolute http(s) URL.
 * Any query string or fragment is removed; a trailing slash on the base path is removed.
 */
export function parseSiteUrl(siteUrl: string): URL {
  if (!isSafeHttpUrl(siteUrl)) {
    throw new SeoUrlError(`site.url must be an absolute http(s) URL, got "${siteUrl}"`);
  }
  const url = new URL(siteUrl);
  url.search = "";
  url.hash = "";
  url.pathname = url.pathname.replace(/\/+$/, "");
  return url;
}

/**
 * Resolves `pathOrUrl` against the site URL.
 * - Absolute http(s) URLs are returned normalized.
 * - Paths are joined to the site's base path: with site `https://a.com/blog`, `/post` becomes `https://a.com/blog/post`.
 * - Anything else (`javascript:`, `data:`, `//evil.com`) throws.
 */
export function absoluteUrl(site: URL, pathOrUrl: string): string {
  const value = pathOrUrl.trim();
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) {
    if (!isSafeHttpUrl(value)) throw new SeoUrlError(`Unsafe or invalid URL "${value}"`);
    return new URL(value).toString();
  }
  if (value.startsWith("//")) {
    throw new SeoUrlError(`Protocol-relative URLs are not allowed: "${value}"`);
  }
  const path = value.startsWith("/") ? value : `/${value}`;
  const match = /^([^?#]*)(.*)$/.exec(path)!;
  const joined = new URL(site.toString());
  joined.pathname = `${site.pathname}/${match[1]}`.replace(/\/{2,}/g, "/");
  // `match[2]` is the query and/or fragment; resolving it keeps the joined path.
  return new URL(match[2] ?? "", joined).toString();
}

/**
 * Resolves a link to another page of the site (hreflang, pagination, breadcrumbs).
 * Absolute URLs are kept as given; paths follow the site's trailing-slash rule and keep their query.
 */
export function pageUrl(site: URL, pathOrUrl: string, trailingSlash: boolean | "preserve" = false): string {
  if (/^[a-z][a-z0-9+.-]*:/i.test(pathOrUrl.trim())) return absoluteUrl(site, pathOrUrl);
  return canonicalUrl(site, pathOrUrl, { trailingSlash, keepQuery: true });
}

/**
 * Builds a canonical URL: absolute, no fragment, lowercase host, default port removed,
 * query dropped unless `keepQuery` is set, and the trailing slash handled by `trailingSlash`.
 */
export function canonicalUrl(
  site: URL,
  pathOrUrl: string,
  options: { trailingSlash?: boolean | "preserve"; keepQuery?: boolean } = {},
): string {
  const url = new URL(absoluteUrl(site, pathOrUrl));
  url.hash = "";
  if (!options.keepQuery) url.search = "";
  const mode = options.trailingSlash ?? false;
  if (mode !== "preserve" && url.pathname !== "/") {
    const last = url.pathname.split("/").pop() ?? "";
    const looksLikeFile = /\.[a-z0-9]{1,8}$/i.test(last);
    if (mode === true && !looksLikeFile && !url.pathname.endsWith("/")) url.pathname += "/";
    if (mode === false) url.pathname = url.pathname.replace(/\/+$/, "") || "/";
  }
  return url.toString();
}
