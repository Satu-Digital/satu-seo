import { readFile, stat } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { SatuSeoConfig } from "@satu-seo/rules";

export const CONFIG_FILES = ["seo.config.mjs", "seo.config.js", "seo.config.json"];

async function isFile(path: string) {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}

/** Loads the config from `--config`, or the first `seo.config.*` found in the working directory. */
export async function loadConfig(explicit: string | undefined, cwd = process.cwd()): Promise<{ config: SatuSeoConfig; path?: string }> {
  const candidates = explicit ? [resolve(cwd, explicit)] : CONFIG_FILES.map((f) => resolve(cwd, f));
  for (const path of candidates) {
    if (!(await isFile(path))) {
      if (explicit) throw new Error(`Config file not found: ${path}`);
      continue;
    }
    if (path.endsWith(".json")) return { config: JSON.parse(await readFile(path, "utf8")), path };
    const mod = await import(pathToFileURL(path).href);
    const config = (mod.default ?? mod) as SatuSeoConfig;
    if (!config || typeof config !== "object") throw new Error(`${path} must export a config object as default.`);
    return { config, path };
  }
  return { config: {} };
}

export const CONFIG_TEMPLATE = `// @ts-check
/** @type {import("@satu-seo/rules").SatuSeoConfig} */
export default {
  // Start from the recommended rules. Use "strict" to make every warning an error.
  extends: "recommended",

  // Your public site URL, used when linting a build folder.
  // baseUrl: "https://example.com",

  // Pages to skip, as path globs.
  ignore: [],

  rules: {
    // "title-length": ["warn", { min: 30, max: 65 }],
    // "noindex-in-production": ["error", { allow: ["/search*"] }],
  },
};
`;
