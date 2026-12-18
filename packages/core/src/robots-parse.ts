/** One `Allow` or `Disallow` line. */
export interface RobotsTxtRule {
  type: "allow" | "disallow";
  path: string;
}

export interface RobotsTxtGroup {
  userAgents: string[];
  rules: RobotsTxtRule[];
}

export interface ParsedRobotsTxt {
  groups: RobotsTxtGroup[];
  sitemaps: string[];
}

export interface RobotsTxtVerdict {
  allowed: boolean;
  /** The user-agent token of the group that applied, or `undefined` when no group applied. */
  group?: string;
  /** The rule that decided, or `undefined` when no rule matched (allowed by default). */
  rule?: RobotsTxtRule;
}

/**
 * Parses robots.txt following RFC 9309 (the standard Google uses).
 * Unknown lines are ignored; consecutive `User-agent` lines share one group.
 */
export function parseRobotsTxt(text: string): ParsedRobotsTxt {
  const groups: RobotsTxtGroup[] = [];
  const sitemaps: string[] = [];
  let current: RobotsTxtGroup | null = null;
  let lastWasAgent = false;

  for (const rawLine of text.replace(/^\uFEFF/, "").split(/\r\n|\r|\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    const sep = line.indexOf(":");
    if (sep < 1) continue;
    const key = line.slice(0, sep).trim().toLowerCase();
    const value = line.slice(sep + 1).trim();

    if (key === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { userAgents: [], rules: [] };
        groups.push(current);
      }
      current.userAgents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    if (key === "sitemap") {
      if (value) sitemaps.push(value);
      continue;
    }
    lastWasAgent = false;
    if ((key === "allow" || key === "disallow") && current) current.rules.push({ type: key, path: value });
  }
  return { groups, sitemaps };
}

/** True when a pattern (with `*` and a trailing `$`) matches the path, per RFC 9309. */
function patternMatches(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith("$");
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const regex = body
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${regex}${anchored ? "$" : ""}`).test(path);
}

/** Decodes safe percent-escapes so `/a%2Db` and `/a-b` compare equal, as RFC 9309 asks. */
function normalizePath(path: string): string {
  return path.replace(/%([0-9a-f]{2})/gi, (match, hex: string) => {
    const ch = String.fromCharCode(parseInt(hex, 16));
    return /[A-Za-z0-9\-._~]/.test(ch) ? ch : match.toUpperCase();
  });
}

/**
 * Finds the group for a crawler: the group naming the crawler's product token
 * (`Googlebot` matches `googlebot`, and `googlebot-image` is more specific than `googlebot`),
 * else the `*` group. Groups with the same user-agent are merged.
 */
function selectRules(parsed: ParsedRobotsTxt, userAgent: string): { token?: string; rules: RobotsTxtRule[] } {
  const ua = userAgent.toLowerCase();
  let best: string | undefined;
  for (const group of parsed.groups) {
    for (const token of group.userAgents) {
      if (token !== "*" && (ua === token || ua.startsWith(token)) && (!best || token.length > best.length)) best = token;
    }
  }
  const token = best ?? (parsed.groups.some((g) => g.userAgents.includes("*")) ? "*" : undefined);
  if (!token) return { rules: [] };
  return { token, rules: parsed.groups.filter((g) => g.userAgents.includes(token)).flatMap((g) => g.rules) };
}

/**
 * Says whether a crawler may fetch a URL. The longest matching rule wins; on a tie `Allow` wins.
 * `/robots.txt` itself is always allowed.
 */
export function isAllowedByRobots(robotsTxt: string | ParsedRobotsTxt, url: string, userAgent = "Googlebot"): RobotsTxtVerdict {
  const parsed = typeof robotsTxt === "string" ? parseRobotsTxt(robotsTxt) : robotsTxt;
  const target = new URL(url);
  const path = normalizePath(target.pathname + target.search);
  if (target.pathname === "/robots.txt") return { allowed: true };

  const { token, rules } = selectRules(parsed, userAgent);
  let winner: RobotsTxtRule | undefined;
  for (const rule of rules) {
    if (!rule.path) continue; // An empty Disallow allows everything.
    const pattern = normalizePath(rule.path);
    if (!patternMatches(pattern, path)) continue;
    if (
      !winner ||
      pattern.length > normalizePath(winner.path).length ||
      (pattern.length === normalizePath(winner.path).length && rule.type === "allow")
    ) {
      winner = rule;
    }
  }
  const verdict: RobotsTxtVerdict = { allowed: winner ? winner.type === "allow" : true };
  if (token) verdict.group = token;
  if (winner) verdict.rule = winner;
  return verdict;
}
