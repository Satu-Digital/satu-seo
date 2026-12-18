import type { PageRule, SatuSeoConfig, SiteRule } from "./types.js";

export type * from "./types.js";
export { lint, resolveRules, availableRules, builtinRules, ConfigError, type ResolvedRule } from "./engine.js";
export { extractPage, type ExtractOptions } from "./extract.js";
export { presets, recommended, strict } from "./presets.js";
export { pageRules } from "./rules/page.js";
export { siteRules } from "./rules/site.js";
export { comparableUrl, globToRegExp, matchesAny } from "./url.js";

/** Identity helper that gives `seo.config.mjs` type checking and autocomplete via JSDoc or TypeScript. */
export function defineConfig(config: SatuSeoConfig): SatuSeoConfig {
  return config;
}

/** Identity helpers for writing custom rules in plugins. */
export function definePageRule<O>(rule: Omit<PageRule<O>, "scope">): PageRule<O> {
  return { scope: "page", ...rule };
}
export function defineSiteRule<O>(rule: Omit<SiteRule<O>, "scope">): SiteRule<O> {
  return { scope: "site", ...rule };
}
