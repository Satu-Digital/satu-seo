export type Severity = "off" | "warn" | "error";

/** `"warn"`, or `["warn", { max: 65 }]` to also set options. */
export type RuleSetting<O = Record<string, unknown>> = Severity | [Severity, Partial<O>?];

/** What the linter knows about one page, extracted from its rendered HTML. */
export interface PageSnapshot {
  /** Final absolute URL of the page. */
  url: string;
  /** HTTP status. Pages read from disk count as 200. */
  status: number;
  /** Lowercased response headers, when known. */
  headers: Record<string, string>;
  /** File path when the page was read from disk; used for CI annotations. */
  source?: string;
  lang?: string;
  /** Every `<title>` in the document (outside SVG). */
  titles: string[];
  metas: Array<{ name?: string; property?: string; content: string }>;
  /** `<link rel="canonical">` hrefs, resolved to absolute URLs (unparseable values kept raw). */
  canonicals: string[];
  alternates: Array<{ hreflang: string; href: string }>;
  h1s: string[];
  /** Every h1–h6 in document order. */
  headings: Array<{ level: number; text: string }>;
  images: Array<{ src: string; alt: string | null }>;
  /** `<a href>` links, absolute and without fragment. */
  links: Array<{ href: string; rel?: string; internal: boolean }>;
  /** Raw contents of every `<script type="application/ld+json">`. */
  jsonLd: string[];
}

/** Everything site-level rules can see. */
export interface SiteSnapshot {
  pages: PageSnapshot[];
  /** URLs listed in the sitemap, if one was read. */
  sitemapUrls?: string[];
  /**
   * True when `pages` holds every page of the site (for example a static build folder),
   * so a link to an unknown page is broken and a page nobody links to is an orphan.
   */
  complete: boolean;
  /** The site origin; links on this origin count as internal. */
  origin: string;
}

export interface Finding {
  ruleId: string;
  severity: Exclude<Severity, "off">;
  url: string;
  source?: string;
  message: string;
  /** Machine-readable details for formatters and UIs. */
  data?: Record<string, unknown>;
  /** Link to the documentation behind the rule. */
  docs?: string;
}

export interface RuleMeta<O> {
  id: string;
  /** One line: what the rule checks. */
  description: string;
  /** Why it matters for search, in plain words. */
  why: string;
  /** Primary source, usually Google Search Central. */
  docs: string;
  defaultOptions: O;
}

export interface RuleContext<O> {
  options: O;
  /** The environment being checked, for example `production`. */
  env: string;
  report(url: string, message: string, data?: Record<string, unknown>): void;
}

export interface PageRule<O = Record<string, never>> {
  scope: "page";
  meta: RuleMeta<O>;
  check(page: PageSnapshot, context: RuleContext<O>): void;
}

export interface SiteRule<O = Record<string, never>> {
  scope: "site";
  meta: RuleMeta<O>;
  check(site: SiteSnapshot, context: RuleContext<O>): void;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Rule = PageRule<any> | SiteRule<any>;

export interface Plugin {
  rules: Record<string, Rule>;
}

export type PresetName = "recommended" | "strict";

export interface SatuSeoConfig {
  /** Preset(s) to start from. Default `recommended`. */
  extends?: PresetName | PresetName[];
  /** The environment being checked. `noindex-in-production` only runs for `production`. Default `production`. */
  env?: string;
  /** Public origin of the site, needed when linting a build folder. */
  baseUrl?: string;
  /** Rule settings; they override the preset. Plugin rules are named `plugin/rule`. */
  rules?: Record<string, RuleSetting<any>>; // eslint-disable-line @typescript-eslint/no-explicit-any
  plugins?: Record<string, Plugin>;
  /** URL path patterns to skip, for example `/admin/**`. `*` matches within a segment, `**` across segments. */
  ignore?: string[];
}

export interface LintResult {
  findings: Finding[];
  errorCount: number;
  warningCount: number;
  pageCount: number;
}
