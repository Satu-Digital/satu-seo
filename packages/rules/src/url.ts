/**
 * Normalizes a URL for comparing pages: no fragment, no default port, no trailing slash
 * (except the root), and `/index.html` or `.html` removed. `/about`, `/about/` and
 * `/about.html` all compare equal. The query string is kept.
 */
export function comparableUrl(value: string): string {
  try {
    const url = new URL(value);
    url.hash = "";
    let path = url.pathname.replace(/\/index\.html?$/i, "/").replace(/\.html?$/i, "");
    if (path.length > 1) path = path.replace(/\/+$/, "");
    url.pathname = path || "/";
    return url.toString();
  } catch {
    return value;
  }
}

/** Converts a simple glob (`*` within a segment, `**` across segments) to a RegExp over URL paths. */
export function globToRegExp(glob: string): RegExp {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const ch = glob[i]!;
    if (ch === "*") {
      if (glob[i + 1] === "*") {
        re += ".*";
        i++;
      } else re += "[^/]*";
    } else if (ch === "?") re += "[^/]";
    else re += ch.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`);
}

export function matchesAny(url: string, globs: string[]): boolean {
  if (!globs.length) return false;
  let path: string;
  try {
    path = new URL(url).pathname;
  } catch {
    path = url;
  }
  return globs.some((g) => globToRegExp(g).test(path));
}
