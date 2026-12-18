import { analyze, type Level, type Report } from "./analyze.js";
import type { Collector } from "./types.js";
import { clear, h, link, safeUrl, truncateToWidth } from "./ui.js";

type Tab = "overview" | "issues" | "meta" | "content" | "schema" | "crawl";

const TABS: Array<{ id: Tab; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "issues", label: "Issues" },
  { id: "meta", label: "Meta" },
  { id: "content", label: "Content" },
  { id: "schema", label: "Schema" },
  { id: "crawl", label: "Crawl" },
];

const TITLE_FONT = "20px Arial, sans-serif";
const TITLE_MAX_PX = 600;
const DESCRIPTION_MAX = 160;

const ICON: Record<Level, string> = { error: "✕", warn: "!", info: "i", ok: "✓" };

let activeTab: Tab = "overview";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
let lastReport: Report | undefined;

function badge(text: string, tone: "error" | "warn" | "ok" | "info" | "muted" | "js" = "muted", title?: string) {
  return h("span", { class: `badge badge-${tone}`, title }, text);
}

function card(title: string, ...children: Parameters<typeof h>[2][]) {
  return h("section", { class: "card" }, h("h2", null, title), ...children);
}

function reasonList(reasons: Array<{ level: Level; text: string }>) {
  return h(
    "ul",
    { class: "reasons" },
    reasons.map((r) => h("li", { class: `reason reason-${r.level}` }, h("span", { class: "reason-icon", "aria-hidden": "true" }, ICON[r.level]), h("span", null, r.text))),
  );
}

function row(label: string, value: Parameters<typeof h>[2], extra?: Parameters<typeof h>[2]) {
  return h("div", { class: "row" }, h("dt", null, label), h("dd", null, value ?? h("span", { class: "missing" }, "missing"), extra ?? null));
}

// ---------------------------------------------------------------- Overview

function googlePreview(report: Report) {
  const title = truncateToWidth(report.snippet.title, TITLE_MAX_PX, TITLE_FONT);
  const description =
    report.snippet.description.length > DESCRIPTION_MAX
      ? `${report.snippet.description.slice(0, DESCRIPTION_MAX).replace(/\s+\S*$/, "")} ...`
      : report.snippet.description;
  const titleLength = report.facts.title?.length ?? 0;
  const descriptionLength = report.facts.description?.length ?? 0;
  // Badge colours follow the same rules as the Issues tab, so the two never disagree.
  const flagged = (...ids: string[]) => report.findings.find((f) => ids.includes(f.ruleId));
  const titleIssue = flagged("title-present", "title-length");
  const descriptionIssue = flagged("description-present", "description-length");
  const tone = (issue: typeof titleIssue) => (!issue ? "ok" : issue.severity === "error" ? "error" : "warn");
  return card(
    "Google preview",
    h(
      "div",
      { class: "serp" },
      h("div", { class: "serp-site" }, h("span", { class: "serp-favicon", "aria-hidden": "true" }, report.social.domain.slice(0, 1).toUpperCase()), h("span", null, report.snippet.displayUrl)),
      h("div", { class: "serp-title" }, title.text),
      description
        ? h("div", { class: "serp-description" }, description)
        : h("div", { class: "serp-description missing" }, "No meta description: Google will pick text from the page."),
    ),
    h(
      "div",
      { class: "measures" },
      badge(`Title ${titleLength} chars`, titleIssue ? tone(titleIssue) : title.truncated ? "warn" : "ok", titleIssue?.message ?? (title.truncated ? "Cut off in results (about 600px)" : undefined)),
      badge(`Description ${descriptionLength} chars`, tone(descriptionIssue), descriptionIssue?.message),
      report.snippet.titleSource === "h1" ? badge("Title taken from H1", "warn") : null,
    ),
  );
}

function socialPreview(report: Report) {
  const s = report.social;
  const image = safeUrl(s.image);
  const img = image ? h("img", { src: image, alt: "", loading: "lazy", referrerpolicy: "no-referrer" }) : null;
  img?.addEventListener("error", () => img.replaceWith(h("div", { class: "social-noimage" }, "Image failed to load")));
  return card(
    "Link preview",
    h(
      "div",
      { class: "social" },
      img ?? h("div", { class: "social-noimage" }, "No og:image: links will show without a picture"),
      h("div", { class: "social-body" }, h("div", { class: "social-domain" }, s.domain.toUpperCase()), h("div", { class: "social-title" }, s.title ?? "(no title)"), s.description ? h("div", { class: "social-description" }, s.description) : null),
    ),
  );
}

function jsCard(report: Report) {
  if (!report.js.compared) {
    return card("What JavaScript changes", h("p", { class: "muted" }, report.fetchError ? `Could not fetch the server HTML: ${report.fetchError}` : "Only one version of the page was available, so nothing was compared."));
  }
  const changed = report.js.diffs.filter((d) => d.change !== "same");
  const label = { "js-added": "added by JS", "js-changed": "changed by JS", "js-removed": "removed by JS", same: "" } as const;
  return card(
    "What JavaScript changes",
    changed.length === 0
      ? h("p", { class: "ok-text" }, "✓ The server HTML and the rendered page agree on every key tag. Crawlers that don't run JavaScript see the same thing.")
      : [
          h("p", { class: "muted" }, "Search engines read the server HTML first; some never run JavaScript. These tags differ:"),
          h(
            "ul",
            { class: "diffs" },
            changed.map((d) =>
              h(
                "li",
                null,
                h("div", { class: "diff-head" }, h("strong", null, d.label), badge(label[d.change], "js")),
                d.raw !== undefined ? h("div", { class: "diff-line" }, h("span", { class: "diff-tag" }, "Server"), h("span", null, d.raw)) : null,
                d.rendered !== undefined ? h("div", { class: "diff-line" }, h("span", { class: "diff-tag" }, "Rendered"), h("span", null, d.rendered)) : null,
              ),
            ),
          ),
        ],
  );
}

function overview(report: Report) {
  const f = report.facts;
  const types = [...new Set(report.jsonLd.flatMap((b) => b.types))];
  return [
    card("Indexability", reasonList(report.indexability.reasons)),
    googlePreview(report),
    jsCard(report),
    socialPreview(report),
    card(
      "Quick facts",
      h(
        "dl",
        { class: "facts" },
        row("Canonical", f.canonical ? link(f.canonical, f.canonical) : undefined, f.canonical ? badge(f.canonicalIsSelf ? "self" : "other URL", f.canonicalIsSelf ? "ok" : "warn") : null),
        row("Robots", f.robotsMeta ?? h("span", { class: "muted" }, "not set (index, follow)")),
        f.xRobotsTag ? row("X-Robots-Tag", f.xRobotsTag) : null,
        row("Language", f.lang),
        row("H1", f.h1s.length ? f.h1s[0] : undefined, f.h1s.length > 1 ? badge(`${f.h1s.length} H1s`, "warn") : null),
        row("Words", f.words !== undefined ? f.words.toLocaleString() : h("span", { class: "muted" }, "unknown")),
        row("Images", `${report.images.total}`, report.images.missingAlt.length ? badge(`${report.images.missingAlt.length} without alt`, "warn") : null),
        row("Links", `${report.links.internal} internal · ${report.links.external} external`),
        row("Structured data", types.length ? types.join(", ") : h("span", { class: "muted" }, "none")),
        row("hreflang", f.hreflang.length ? `${f.hreflang.length} alternates` : h("span", { class: "muted" }, "none")),
      ),
    ),
  ];
}

// ---------------------------------------------------------------- Issues

function issues(report: Report) {
  if (!report.findings.length) {
    return card("Issues", h("p", { class: "ok-text" }, "✓ No problems found by Satu SEO's page checks."));
  }
  return report.findings.map((f) =>
    h(
      "article",
      { class: `issue issue-${f.severity}` },
      h("div", { class: "issue-head" }, badge(f.severity === "error" ? "Error" : "Warning", f.severity === "error" ? "error" : "warn"), h("code", null, f.ruleId)),
      h("p", { class: "issue-message" }, f.message),
      f.why ? h("p", { class: "issue-why" }, f.why) : null,
      f.docs ? link(f.docs, "Read the guidance →") : null,
    ),
  );
}

// ---------------------------------------------------------------- Meta

function meta(report: Report) {
  const groups: Record<string, typeof report.metas> = { "Open Graph": [], Twitter: [], Other: [] };
  for (const m of report.metas) {
    if (m.key.startsWith("og:") || m.key.startsWith("article:") || m.key.startsWith("fb:")) groups["Open Graph"]!.push(m);
    else if (m.key.startsWith("twitter:")) groups.Twitter!.push(m);
    else groups.Other!.push(m);
  }
  const sourceBadge = (source: string) =>
    source === "js-only" ? badge("added by JS", "js") : source === "raw-only" ? badge("removed by JS", "js") : null;
  const f = report.facts;
  return [
    card(
      "Core tags",
      h(
        "dl",
        { class: "facts" },
        row("Title", f.title),
        row("Description", f.description),
        row("Canonical", f.canonical ? link(f.canonical, f.canonical) : undefined),
        row("Robots", f.robotsMeta ?? h("span", { class: "muted" }, "not set")),
        row("X-Robots-Tag", f.xRobotsTag ?? h("span", { class: "muted" }, "not set")),
        row("Viewport", f.viewport),
        row("Language", f.lang),
      ),
    ),
    f.hreflang.length
      ? card("hreflang", h("table", { class: "table" }, h("tbody", null, f.hreflang.map((a) => h("tr", null, h("td", null, h("code", null, a.hreflang)), h("td", null, link(a.href, a.href)))))))
      : null,
    ...Object.entries(groups)
      .filter(([, rows]) => rows.length)
      .map(([name, rows]) =>
        card(name, h("table", { class: "table" }, h("tbody", null, rows.map((m) => h("tr", null, h("td", null, h("code", null, m.key)), h("td", null, m.value, " ", sourceBadge(m.source))))))),
      ),
  ];
}

// ---------------------------------------------------------------- Content

function content(report: Report) {
  const outline = report.headings.length
    ? h(
        "ol",
        { class: "outline" },
        report.headings.map((hd) =>
          h(
            "li",
            { style: `--level:${hd.level}`, class: hd.skipped ? "skipped" : undefined },
            h("span", { class: "htag", title: hd.skipped ? "A heading level is skipped before this one" : undefined }, `H${hd.level}`),
            hd.text || h("span", { class: "missing" }, "(empty)"),
          ),
        ),
      )
    : h("p", { class: "muted" }, "No headings found.");
  const internal = report.links.items.filter((l) => l.internal);
  const external = report.links.items.filter((l) => !l.internal);
  const linkList = (items: typeof internal) =>
    h("ul", { class: "linklist" }, items.slice(0, 300).map((l) => h("li", null, link(l.href, l.href), l.rel ? badge(l.rel, "muted") : null)));
  return [
    card("Heading outline", outline),
    card(
      "Images",
      h("p", null, `${plural(report.images.total, "image")} · ${report.images.decorative} decorative (alt="") · ${report.images.missingAlt.length} without alt`),
      report.images.missingAlt.length ? h("ul", { class: "linklist" }, report.images.missingAlt.slice(0, 100).map((src) => h("li", null, link(src, src, report.finalUrl)))) : null,
    ),
    card(
      "Links",
      h("p", null, `${report.links.internal} internal · ${report.links.external} external · ${report.links.nofollow} nofollow`),
      h("details", null, h("summary", null, `Internal links (${internal.length})`), linkList(internal)),
      h("details", null, h("summary", null, `External links (${external.length})`), linkList(external)),
    ),
  ];
}

// ---------------------------------------------------------------- Schema

function schema(report: Report) {
  const encoded = encodeURIComponent(report.finalUrl);
  const tools = h(
    "p",
    { class: "tools" },
    link(`https://search.google.com/test/rich-results?url=${encoded}`, "Google Rich Results Test"),
    " · ",
    link(`https://validator.schema.org/#url=${encoded}`, "Schema.org validator"),
  );
  if (!report.jsonLd.length) return [card("Structured data", h("p", { class: "muted" }, "No JSON-LD found on this page."), tools)];
  return [
    card("Structured data", h("p", null, plural(report.jsonLd.length, "JSON-LD block")), tools),
    ...report.jsonLd.map((block) => {
      const json = block.valid ? JSON.stringify(block.data, null, 2) : "";
      const copy = h("button", { class: "ghost", type: "button" }, "Copy");
      copy.addEventListener("click", (event) => {
        event.preventDefault(); // the button sits inside <summary>; don't toggle the details
        void navigator.clipboard.writeText(json).then(
          () => (copy.textContent = "Copied"),
          () => (copy.textContent = "Copy failed"),
        );
      });
      return card(
        `Block ${block.index + 1}`,
        h(
          "div",
          { class: "chips" },
          block.valid ? badge("valid JSON", "ok") : badge("invalid JSON", "error"),
          block.source === "js-only" ? badge("added by JS", "js") : null,
          block.types.map((t) => badge(t, "info")),
        ),
        block.error ? h("p", { class: "error-text" }, block.error) : null,
        block.valid ? h("details", null, h("summary", null, "Show JSON ", copy), h("pre", null, json)) : null,
      );
    }),
  ];
}

// ---------------------------------------------------------------- Crawl

function crawl(report: Report) {
  const { robotsTxt, sitemap, llmsTxt } = report.crawl;
  const origin = report.origin;
  const bots = (purpose: "training" | "search") =>
    h(
      "div",
      { class: "chips" },
      robotsTxt.ai.filter((a) => a.purpose === purpose).map((a) => badge(`${a.allowed ? "✓" : "✕"} ${a.bot}`, a.allowed ? "ok" : "error", a.allowed ? "Allowed" : "Blocked")),
    );
  const gb = robotsTxt.googlebot;
  return [
    card(
      "robots.txt",
      h(
        "dl",
        { class: "facts" },
        row("File", robotsTxt.found ? link(`${origin}/robots.txt`, "/robots.txt") : h("span", { class: "missing" }, robotsTxt.status ? `not found (HTTP ${robotsTxt.status})` : "not found"), robotsTxt.found ? badge("found", "ok") : badge("everything allowed", "muted")),
        row(
          "Googlebot",
          gb ? (gb.allowed ? "Allowed to crawl this URL" : "Blocked from this URL") : "Allowed (no robots.txt)",
          gb ? badge(gb.rule ? `${gb.rule.type === "allow" ? "Allow" : "Disallow"}: ${gb.rule.path}` : `group: ${gb.group ?? "none"}`, gb.allowed ? "ok" : "error") : null,
        ),
        row("Sitemaps", robotsTxt.sitemaps.length ? h("div", null, robotsTxt.sitemaps.map((s) => h("div", null, link(s, s)))) : h("span", { class: "muted" }, "none declared")),
      ),
      h("h3", null, "AI crawlers: model training"),
      bots("training"),
      h("h3", null, "AI crawlers: search and answers"),
      bots("search"),
    ),
    card(
      "Sitemap",
      h(
        "dl",
        { class: "facts" },
        row("Location", sitemap.location ? link(sitemap.location, sitemap.location) : undefined),
        row(
          "Status",
          sitemap.kind === "missing" ? h("span", { class: "missing" }, sitemap.status ? `not found (HTTP ${sitemap.status})` : "not found") : sitemap.kind === "invalid" ? h("span", { class: "missing" }, "not a valid sitemap") : sitemap.kind === "index" ? `Sitemap index with ${sitemap.urlCount} sitemaps` : `${sitemap.urlCount} URLs`,
        ),
        sitemap.kind === "urlset" ? row("This page", sitemap.containsPage ? "Listed" : "Not listed", badge(sitemap.containsPage ? "listed" : "not listed", sitemap.containsPage ? "ok" : "warn")) : null,
      ),
    ),
    card(
      "llms.txt",
      llmsTxt.found
        ? h("dl", { class: "facts" }, row("File", link(`${origin}/llms.txt`, "/llms.txt"), badge("found", "ok")), row("Title", llmsTxt.title), row("Links", String(llmsTxt.linkCount)))
        : h("p", { class: "muted" }, "No /llms.txt. It gives AI tools a short, curated map of the site. Satu SEO can generate one with toLlmsTxt()."),
    ),
  ];
}

// ---------------------------------------------------------------- Shell

const VIEWS: Record<Tab, (r: Report) => unknown> = { overview, issues, meta, content, schema, crawl };

function renderReport(root: HTMLElement, report: Report, onRefresh: () => void) {
  clear(root);
  const url = new URL(report.finalUrl);
  const statusTone = report.status === undefined ? "error" : report.status < 300 ? "ok" : report.status < 400 ? "warn" : "error";
  const refresh = h("button", { class: "icon-button", type: "button", title: "Analyze again", "aria-label": "Analyze again" }, "↻");
  refresh.addEventListener("click", onRefresh);

  const nav = h(
    "nav",
    { class: "tabs", role: "tablist" },
    TABS.map((t) => {
      const count = t.id === "issues" ? report.findings.length : t.id === "schema" ? report.jsonLd.length : 0;
      const button = h("button", { type: "button", role: "tab", "aria-selected": String(t.id === activeTab), class: t.id === activeTab ? "active" : undefined }, t.label, count ? h("span", { class: "count" }, String(count)) : null);
      button.addEventListener("click", () => {
        activeTab = t.id;
        renderReport(root, report, onRefresh);
      });
      return button;
    }),
  );

  root.append(
    h(
      "header",
      { class: "top" },
      h("div", { class: "brand" }, h("span", { class: "logo", "aria-hidden": "true" }), "Satu SEO"),
      h("div", { class: "page", title: report.finalUrl }, h("span", { class: "host" }, url.host), h("span", { class: "path" }, url.pathname + url.search)),
      refresh,
    ),
    h(
      "div",
      { class: "status" },
      badge(report.status === undefined ? "No response" : `HTTP ${report.status}`, statusTone),
      report.responseMs !== undefined ? badge(`${report.responseMs} ms`, "muted") : null,
      badge(report.indexability.indexable ? "Indexable" : "Not indexable", report.indexability.indexable ? "ok" : "error"),
      report.counts.errors ? badge(plural(report.counts.errors, "error"), "error") : null,
      report.counts.warnings ? badge(plural(report.counts.warnings, "warning"), "warn") : null,
      report.js.compared && report.js.changedCount ? badge(plural(report.js.changedCount, "JS change"), "js") : null,
    ),
    nav,
    h("main", { class: "view" }, VIEWS[activeTab](report) as Parameters<typeof h>[2]),
  );
}

function renderMessage(root: HTMLElement, title: string, text: string, busy = false) {
  clear(root);
  root.append(
    h("header", { class: "top" }, h("div", { class: "brand" }, h("span", { class: "logo", "aria-hidden": "true" }), "Satu SEO")),
    h("div", { class: "message" }, busy ? h("div", { class: "spinner", "aria-hidden": "true" }) : null, h("h2", null, title), h("p", null, text)),
  );
}

/** Starts the panel: analyzes the active page now and whenever the user switches tabs or a page loads. */
export function start(root: HTMLElement, collector: Collector) {
  let run = 0;
  const refresh = async () => {
    const id = ++run;
    const url = await collector.currentUrl();
    if (id !== run) return;
    if (!url) {
      lastReport = undefined;
      renderMessage(root, "Open a web page", "Satu SEO analyzes http and https pages. Browser pages, the Web Store and local files can't be inspected.");
      return;
    }
    if (!lastReport || lastReport.url !== url) renderMessage(root, "Reading the page…", "Fetching the server HTML, the rendered page, robots.txt, the sitemap and llms.txt.", true);
    try {
      const report = analyze(await collector.collect(url));
      if (id !== run) return;
      lastReport = report;
      renderReport(root, report, () => void refresh());
    } catch (error) {
      if (id !== run) return;
      renderMessage(root, "Something went wrong", (error as Error).message);
    }
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  collector.subscribe(() => {
    clearTimeout(timer);
    timer = setTimeout(() => void refresh(), 250);
  });
  void refresh();
}
