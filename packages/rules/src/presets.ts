import type { PresetName, RuleSetting } from "./types.js";

/** Sensible defaults: errors for things that break indexing, warnings for quality issues. */
export const recommended: Record<string, RuleSetting> = {
  "title-present": "error",
  "title-single": "error",
  "title-length": "warn",
  "description-present": "warn",
  "description-length": "warn",
  "canonical-present": "warn",
  "canonical-valid": "error",
  "noindex-in-production": "error",
  "h1-single": "warn",
  "img-alt": "warn",
  "html-lang": "warn",
  viewport: "warn",
  "og-required": "warn",
  "jsonld-valid": "error",
  "hreflang-valid": "warn",
  "page-status": "error",
  "duplicate-title": "warn",
  "duplicate-description": "warn",
  "broken-internal-link": "error",
  "orphan-page": "warn",
  "sitemap-indexable": "error",
};

/** Every recommended rule as an error. Use it to hold a mature site to a zero-warning bar. */
export const strict: Record<string, RuleSetting> = Object.fromEntries(
  Object.entries(recommended).map(([id, setting]) => [id, setting === "off" ? "off" : "error"]),
);

export const presets: Record<PresetName, Record<string, RuleSetting>> = { recommended, strict };
