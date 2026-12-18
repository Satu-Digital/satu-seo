import { cleanText } from "./escape.js";
import { isSafeHttpUrl } from "./url.js";

export interface LlmsTxtLink {
  title: string;
  /** Absolute URL. Ideally a clean Markdown version of the page. */
  url: string;
  description?: string;
}

export interface LlmsTxtSection {
  title: string;
  links: LlmsTxtLink[];
}

export interface LlmsTxtInput {
  /** The site or project name (the only required part of the format). */
  title: string;
  /** One- or two-sentence summary, shown as a blockquote. */
  summary?: string;
  /** Free Markdown text after the summary. */
  details?: string;
  sections?: LlmsTxtSection[];
  /** Links an AI tool may skip when it needs a shorter context. Rendered as the `## Optional` section. */
  optional?: LlmsTxtLink[];
}

const escapeLinkText = (text: string) => cleanText(text).replace(/([[\]\\])/g, "\\$1");

function renderLink(link: LlmsTxtLink): string {
  if (!isSafeHttpUrl(link.url)) throw new Error(`llms.txt link must be an absolute http(s) URL, got "${link.url}"`);
  const url = link.url.replace(/[()\s]/g, (ch) => encodeURIComponent(ch));
  const description = link.description ? `: ${cleanText(link.description)}` : "";
  return `- [${escapeLinkText(link.title)}](${url})${description}`;
}

/**
 * Renders an `/llms.txt` file following the llmstxt.org proposal:
 * an H1 title, an optional blockquote summary, optional details, then H2 sections of links.
 */
export function toLlmsTxt(input: LlmsTxtInput): string {
  const parts = [`# ${cleanText(input.title)}`];
  if (input.summary) parts.push(`> ${cleanText(input.summary)}`);
  if (input.details) parts.push(input.details.trim());
  for (const section of input.sections ?? []) {
    if (!section.links.length) continue;
    parts.push(`## ${cleanText(section.title)}\n\n${section.links.map(renderLink).join("\n")}`);
  }
  if (input.optional?.length) parts.push(`## Optional\n\n${input.optional.map(renderLink).join("\n")}`);
  return parts.join("\n\n") + "\n";
}
