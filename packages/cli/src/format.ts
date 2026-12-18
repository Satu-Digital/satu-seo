import { relative } from "node:path";
import type { Finding, LintResult } from "@satu-seo/rules";

const color = (code: number) => (text: string) => (process.stdout.isTTY && !process.env.NO_COLOR ? `\x1b[${code}m${text}\x1b[0m` : text);
const red = color(31);
const yellow = color(33);
const dim = color(2);
const bold = color(1);
const green = color(32);

export type Format = "pretty" | "json" | "github";

export function formatResult(result: LintResult, format: Format, options: { verbose?: boolean } = {}): string {
  switch (format) {
    case "json":
      return JSON.stringify(result, null, 2);
    case "github":
      return formatGithub(result);
    default:
      return formatPretty(result, options.verbose ?? false);
  }
}

function formatPretty(result: LintResult, verbose: boolean): string {
  const lines: string[] = [];
  const byUrl = new Map<string, Finding[]>();
  for (const f of result.findings) byUrl.set(f.url, [...(byUrl.get(f.url) ?? []), f]);
  for (const [url, findings] of byUrl) {
    lines.push("", bold(url));
    for (const f of findings) {
      const sev = f.severity === "error" ? red("error") : yellow("warn ");
      lines.push(`  ${sev}  ${f.message}  ${dim(f.ruleId)}`);
      if (verbose && f.docs) lines.push(`         ${dim(f.docs)}`);
    }
  }
  const { errorCount: e, warningCount: w, pageCount: p } = result;
  lines.push("");
  if (!e && !w) lines.push(green(`✔ ${p} page(s) checked, no problems.`));
  else lines.push(`${e ? red(`✖ ${e} error(s)`) : "0 errors"}, ${w ? yellow(`${w} warning(s)`) : "0 warnings"} in ${p} page(s).`);
  return lines.join("\n");
}

/** GitHub Actions workflow commands, which show up as annotations on the PR. */
function formatGithub(result: LintResult): string {
  const escapeData = (s: string) => s.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
  const escapeProp = (s: string) => escapeData(s).replace(/:/g, "%3A").replace(/,/g, "%2C");
  const lines = result.findings.map((f) => {
    const command = f.severity === "error" ? "error" : "warning";
    const props = [`title=${escapeProp(`satu-seo: ${f.ruleId}`)}`];
    if (f.source) props.unshift(`file=${escapeProp(relative(process.cwd(), f.source).split("\\").join("/"))}`);
    return `::${command} ${props.join(",")}::${escapeData(`${f.url}: ${f.message}`)}`;
  });
  lines.push(`satu-seo: ${result.errorCount} error(s), ${result.warningCount} warning(s) in ${result.pageCount} page(s).`);
  return lines.join("\n");
}
