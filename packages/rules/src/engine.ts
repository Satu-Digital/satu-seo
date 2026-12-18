import { presets } from "./presets.js";
import { pageRules } from "./rules/page.js";
import { siteRules } from "./rules/site.js";
import type { Finding, LintResult, Rule, RuleContext, RuleSetting, SatuSeoConfig, Severity, SiteSnapshot } from "./types.js";
import { matchesAny } from "./url.js";

/** All built-in rules by id. */
export const builtinRules: Record<string, Rule> = Object.fromEntries([...pageRules, ...siteRules].map((r) => [r.meta.id, r]));

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

const SEVERITIES = new Set<Severity>(["off", "warn", "error"]);

export interface ResolvedRule {
  id: string;
  rule: Rule;
  severity: Exclude<Severity, "off">;
  options: Record<string, unknown>;
}

/** Every rule available under a config: built-ins plus plugin rules named `plugin/rule`. */
export function availableRules(config: SatuSeoConfig = {}): Record<string, Rule> {
  const all: Record<string, Rule> = { ...builtinRules };
  for (const [pluginName, plugin] of Object.entries(config.plugins ?? {})) {
    for (const [ruleName, rule] of Object.entries(plugin.rules)) all[`${pluginName}/${ruleName}`] = rule;
  }
  return all;
}

/**
 * Applies presets and rule settings and returns the active rules with their final options.
 * Throws a `ConfigError` for unknown presets, unknown rules or invalid severities, so typos fail loudly.
 */
export function resolveRules(config: SatuSeoConfig = {}): ResolvedRule[] {
  const rules = availableRules(config);
  const settings: Record<string, RuleSetting> = {};
  const extendsList = config.extends === undefined ? ["recommended"] : Array.isArray(config.extends) ? config.extends : [config.extends];
  for (const name of extendsList) {
    const preset = presets[name as keyof typeof presets];
    if (!preset) throw new ConfigError(`Unknown preset "${name}". Available: ${Object.keys(presets).join(", ")}.`);
    Object.assign(settings, preset);
  }
  for (const [id, setting] of Object.entries(config.rules ?? {})) {
    if (!rules[id]) throw new ConfigError(`Unknown rule "${id}". Run \`satu-seo rules\` to list available rules.`);
    settings[id] = setting;
  }

  const active: ResolvedRule[] = [];
  for (const [id, setting] of Object.entries(settings)) {
    const rule = rules[id];
    if (!rule) continue;
    const [severity, options] = Array.isArray(setting) ? setting : [setting, undefined];
    if (!SEVERITIES.has(severity)) throw new ConfigError(`Rule "${id}" has invalid severity "${String(severity)}"; use off, warn or error.`);
    if (severity === "off") continue;
    active.push({ id, rule, severity, options: { ...rule.meta.defaultOptions, ...(options ?? {}) } });
  }
  return active;
}

/**
 * Runs the configured rules over a set of page snapshots.
 * Page rules run once per page; site rules run once over all pages.
 * Pages matching `config.ignore` are left out of both.
 */
export function lint(site: SiteSnapshot, config: SatuSeoConfig = {}): LintResult {
  const env = config.env ?? "production";
  const ignore = config.ignore ?? [];
  const pages = site.pages.filter((p) => !matchesAny(p.url, ignore));
  const scoped: SiteSnapshot = { ...site, pages };
  const sourceByUrl = new Map(pages.map((p) => [p.url, p.source]));
  const findings: Finding[] = [];

  for (const { id, rule, severity, options } of resolveRules(config)) {
    const context: RuleContext<Record<string, unknown>> = {
      options,
      env,
      report(url, message, data) {
        if (matchesAny(url, ignore)) return;
        const finding: Finding = { ruleId: id, severity, url, message, docs: rule.meta.docs };
        const source = sourceByUrl.get(url);
        if (source) finding.source = source;
        if (data) finding.data = data;
        findings.push(finding);
      },
    };
    // Page rules only make sense for pages that rendered; `page-status` reports the others.
    if (rule.scope === "page") for (const page of pages) page.status < 300 && rule.check(page, context);
    else rule.check(scoped, context);
  }

  findings.sort((a, b) => a.url.localeCompare(b.url) || (a.severity === b.severity ? 0 : a.severity === "error" ? -1 : 1) || a.ruleId.localeCompare(b.ruleId));
  return {
    findings,
    errorCount: findings.filter((f) => f.severity === "error").length,
    warningCount: findings.filter((f) => f.severity === "warn").length,
    pageCount: pages.length,
  };
}
