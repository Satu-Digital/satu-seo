import { isSafeHttpUrl } from "./url.js";

export interface RobotsRule {
  userAgent: string | string[];
  allow?: string | string[];
  disallow?: string | string[];
  /** Seconds. Google ignores it; Bing and Yandex respect it. */
  crawlDelay?: number;
}

/**
 * Known AI crawlers, split by purpose, so a site can allow AI search and answers
 * while opting out of model training (or the other way round).
 *
 * - `training`: collect content to train models.
 * - `search`: fetch pages to show or cite them in AI search and answers, including fetches a user asked for.
 *
 * This list changes over time; contributions are welcome. Check each vendor's documentation for the current names.
 */
export const AI_CRAWLERS = {
  training: [
    "GPTBot",
    "ClaudeBot",
    "anthropic-ai",
    "Google-Extended",
    "Applebot-Extended",
    "CCBot",
    "Bytespider",
    "meta-externalagent",
  ],
  search: ["OAI-SearchBot", "ChatGPT-User", "Claude-SearchBot", "Claude-User", "PerplexityBot", "Perplexity-User"],
} as const;

export type AiCrawlerPolicy = "allow" | "disallow";

export interface RobotsTxtInput {
  rules: RobotsRule[];
  /** Absolute sitemap URLs. */
  sitemaps?: string[];
  /**
   * Explicit policy for AI crawlers. Adds one group per category.
   * Leave it out to say nothing about AI crawlers (they then follow your `*` rules).
   */
  aiCrawlers?: { training?: AiCrawlerPolicy; search?: AiCrawlerPolicy };
}

const list = (value: string | string[] | undefined): string[] => (value === undefined ? [] : Array.isArray(value) ? value : [value]);

function assertNoNewline(value: string, field: string): string {
  if (/[\r\n]/.test(value)) throw new Error(`robots.txt ${field} must not contain line breaks: ${JSON.stringify(value)}`);
  return value.trim();
}

/**
 * Renders robots.txt. An empty `disallow` list renders as `Disallow:` (allow everything), which keeps
 * groups valid for older parsers.
 */
export function toRobotsTxt(input: RobotsTxtInput): string {
  const rules = [...input.rules];
  const ai = input.aiCrawlers;
  if (ai?.training) rules.push({ userAgent: [...AI_CRAWLERS.training], ...(ai.training === "disallow" ? { disallow: "/" } : { allow: "/" }) });
  if (ai?.search) rules.push({ userAgent: [...AI_CRAWLERS.search], ...(ai.search === "disallow" ? { disallow: "/" } : { allow: "/" }) });

  const groups = rules.map((rule) => {
    const agents = list(rule.userAgent);
    if (!agents.length) throw new Error("robots.txt rule needs at least one userAgent");
    const lines = agents.map((agent) => `User-agent: ${assertNoNewline(agent, "userAgent")}`);
    for (const path of list(rule.allow)) lines.push(`Allow: ${assertNoNewline(path, "allow")}`);
    const disallow = list(rule.disallow);
    if (!disallow.length && !list(rule.allow).length) lines.push("Disallow:");
    for (const path of disallow) lines.push(`Disallow: ${assertNoNewline(path, "disallow")}`);
    if (rule.crawlDelay !== undefined) lines.push(`Crawl-delay: ${rule.crawlDelay}`);
    return lines.join("\n");
  });

  const sitemaps = (input.sitemaps ?? []).map((url) => {
    if (!isSafeHttpUrl(url)) throw new Error(`robots.txt sitemap must be an absolute http(s) URL, got "${url}"`);
    return `Sitemap: ${url}`;
  });

  return [...groups, ...(sitemaps.length ? [sitemaps.join("\n")] : [])].join("\n\n") + "\n";
}
