import { readFile, stat, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { availableRules, ConfigError, lint, resolveRules, type SatuSeoConfig, type SiteSnapshot } from "@satu-seo/rules";
import { CONFIG_FILES, CONFIG_TEMPLATE, loadConfig } from "./config.js";
import { formatResult, type Format } from "./format.js";
import { crawl, readBuildDir, readSitemap } from "./sources.js";

const HELP = `satu-seo — SEO checks for any website

Usage
  satu-seo lint <folder | url...> [options]   Check a static build folder or live pages
  satu-seo rules                               List every rule and whether it is on
  satu-seo init                                Create seo.config.mjs

Lint options
  --base-url <url>      Public site URL, for build folders (else read from the home page canonical)
  --sitemap <url|file>  Also check every URL in this sitemap (and sitemap-only rules)
  --crawl               Follow internal links from the given URLs
  --max-pages <n>       Stop after this many pages (default 500)
  --concurrency <n>     Parallel requests when fetching (default 4)
  --config <file>       Config file (default: ${CONFIG_FILES.join(", ")})
  --env <name>          Environment being checked (default: production)
  --format <f>          pretty | json | github (default: pretty; github when GITHUB_ACTIONS is set)
  --max-warnings <n>    Fail when there are more warnings than this
  --verbose             Show the documentation link for each problem

Exit codes: 0 no errors · 1 errors found (or too many warnings) · 2 usage or runtime error
`;

async function isDirectory(path: string) {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}

async function version(): Promise<string> {
  const pkg = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
  return pkg.version;
}

export async function main(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      "base-url": { type: "string" },
      sitemap: { type: "string" },
      crawl: { type: "boolean", default: false },
      "max-pages": { type: "string", default: "500" },
      concurrency: { type: "string", default: "4" },
      config: { type: "string" },
      env: { type: "string" },
      format: { type: "string" },
      "max-warnings": { type: "string" },
      verbose: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
      version: { type: "boolean", short: "v", default: false },
    },
  });

  if (values.version) {
    console.log(await version());
    return 0;
  }
  const [command, ...targets] = positionals;
  if (values.help || !command) {
    console.log(HELP);
    return values.help ? 0 : 2;
  }

  if (command === "init") {
    const path = resolve("seo.config.mjs");
    try {
      await writeFile(path, CONFIG_TEMPLATE, { flag: "wx" });
    } catch {
      console.error(`${path} already exists.`);
      return 2;
    }
    console.log(`Created ${path}`);
    return 0;
  }

  const { config: fileConfig, path: configPath } = await loadConfig(values.config);
  const config: SatuSeoConfig = { ...fileConfig, ...(values.env ? { env: values.env } : {}) };

  if (command === "rules") {
    const active = new Map(resolveRules(config).map((r) => [r.id, r.severity]));
    for (const [id, rule] of Object.entries(availableRules(config))) {
      console.log(`${(active.get(id) ?? "off").padEnd(5)}  ${id.padEnd(24)}  ${rule.meta.description}`);
    }
    return 0;
  }

  if (command !== "lint") {
    console.error(`Unknown command "${command}".\n\n${HELP}`);
    return 2;
  }
  if (!targets.length) {
    console.error("lint needs a build folder or at least one URL.");
    return 2;
  }

  const maxPages = Number(values["max-pages"]);
  const concurrency = Number(values.concurrency);
  const format = (values.format ?? (process.env.GITHUB_ACTIONS ? "github" : "pretty")) as Format;
  if (!["pretty", "json", "github"].includes(format)) {
    console.error(`Unknown format "${format}".`);
    return 2;
  }
  const progress = (msg: string) => format !== "json" && process.stderr.write(msg);

  // Validate the config before any slow work.
  resolveRules(config);

  let site: SiteSnapshot;
  const first = targets[0]!;
  if (await isDirectory(first)) {
    if (targets.length > 1) {
      console.error("Give one build folder at a time.");
      return 2;
    }
    const dir = await readBuildDir(first, values["base-url"] ?? config.baseUrl);
    site = { pages: dir.pages, origin: dir.origin, complete: true, ...(dir.sitemapUrls ? { sitemapUrls: dir.sitemapUrls } : {}) };
    progress(`Read ${dir.pages.length} page(s) from ${first}${configPath ? ` using ${configPath}` : ""}\n`);
  } else if (/^https?:\/\//i.test(first)) {
    const sitemapUrls = values.sitemap ? await readSitemap(values.sitemap, maxPages) : undefined;
    const start = [...targets, ...(sitemapUrls ?? [])];
    const crawled = await crawl([...new Set(start)], {
      maxPages,
      concurrency,
      follow: values.crawl,
      onPage: (_url, done) => progress(`\rFetched ${done} page(s)…`),
    });
    progress("\n");
    site = { pages: crawled.pages, origin: crawled.origin, complete: false, ...(sitemapUrls ? { sitemapUrls } : {}) };
  } else {
    console.error(`"${first}" is neither a folder nor an http(s) URL.`);
    return 2;
  }

  const result = lint(site, config);
  console.log(formatResult(result, format, { verbose: values.verbose }));

  const maxWarnings = values["max-warnings"] === undefined ? Infinity : Number(values["max-warnings"]);
  return result.errorCount > 0 || result.warningCount > maxWarnings ? 1 : 0;
}

export async function run(argv: string[]): Promise<void> {
  try {
    process.exitCode = await main(argv);
  } catch (error) {
    const message = error instanceof ConfigError ? `Config error: ${error.message}` : (error as Error).message;
    console.error(`satu-seo: ${message}`);
    process.exitCode = 2;
  }
}
