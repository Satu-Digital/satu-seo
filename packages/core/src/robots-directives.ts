import type { RobotsDirectives } from "./types.js";

/** Merges robots directives; later values win, `undefined` never overrides. */
export function mergeRobots(...sources: Array<RobotsDirectives | undefined>): RobotsDirectives {
  const out: RobotsDirectives = {};
  for (const source of sources) {
    if (!source) continue;
    for (const [key, value] of Object.entries(source) as Array<[keyof RobotsDirectives, unknown]>) {
      if (value !== undefined) (out as Record<string, unknown>)[key] = value;
    }
  }
  return out;
}

/**
 * Formats directives as a robots meta content string, for example
 * `noindex, follow, max-image-preview:large`. Returns `undefined` when nothing is set.
 */
export function robotsToString(robots: RobotsDirectives): string | undefined {
  const parts: string[] = [];
  if (robots.index !== undefined) parts.push(robots.index ? "index" : "noindex");
  if (robots.follow !== undefined) parts.push(robots.follow ? "follow" : "nofollow");
  if (robots.noarchive) parts.push("noarchive");
  if (robots.nosnippet) parts.push("nosnippet");
  if (robots.noimageindex) parts.push("noimageindex");
  if (robots.maxSnippet !== undefined) parts.push(`max-snippet:${Math.trunc(robots.maxSnippet)}`);
  if (robots.maxImagePreview !== undefined) parts.push(`max-image-preview:${robots.maxImagePreview}`);
  if (robots.maxVideoPreview !== undefined) parts.push(`max-video-preview:${Math.trunc(robots.maxVideoPreview)}`);
  return parts.length ? parts.join(", ") : undefined;
}

/** Parses a robots meta content string. Unknown tokens are ignored. */
export function parseRobots(content: string): RobotsDirectives {
  const out: RobotsDirectives = {};
  for (const raw of content.toLowerCase().split(",")) {
    const token = raw.trim();
    const [name, value] = token.split(":").map((s) => s.trim());
    switch (name) {
      case "all":
        out.index = true;
        out.follow = true;
        break;
      case "none":
        out.index = false;
        out.follow = false;
        break;
      case "index":
      case "noindex":
        out.index = name === "index";
        break;
      case "follow":
      case "nofollow":
        out.follow = name === "follow";
        break;
      case "noarchive":
        out.noarchive = true;
        break;
      case "nosnippet":
        out.nosnippet = true;
        break;
      case "noimageindex":
        out.noimageindex = true;
        break;
      case "max-snippet":
        if (value && !Number.isNaN(Number(value))) out.maxSnippet = Number(value);
        break;
      case "max-video-preview":
        if (value && !Number.isNaN(Number(value))) out.maxVideoPreview = Number(value);
        break;
      case "max-image-preview":
        if (value === "none" || value === "standard" || value === "large") out.maxImagePreview = value;
        break;
    }
  }
  return out;
}
