// Development harness: runs the real panel UI in a normal browser tab, fed by fixture files
// instead of Chrome APIs. Open http://localhost:5317/?scenario=blog (or broken).
import { start } from "./panel.js";
import type { CollectedPage, Collector, FetchResult } from "./types.js";

const scenario = new URLSearchParams(location.search).get("scenario") ?? "blog";

async function file(name: string, url: string, contentType: string): Promise<FetchResult> {
  const response = await fetch(`fixtures/${scenario}/${name}`);
  const ok = response.ok;
  return {
    url,
    status: ok ? 200 : 404,
    redirected: false,
    finalUrl: url,
    headers: { "content-type": ok ? contentType : "text/html" },
    contentType: ok ? contentType : "text/html",
    text: ok ? await response.text() : "<html><title>Not found</title></html>",
    ms: 42,
  };
}

const devCollector: Collector = {
  async currentUrl() {
    const info = await (await fetch(`fixtures/${scenario}/page.json`)).json();
    return info.url as string;
  },
  async collect(url) {
    const info = await (await fetch(`fixtures/${scenario}/page.json`)).json();
    const origin = new URL(url).origin;
    const raw = await file("raw.html", url, "text/html; charset=utf-8");
    raw.status = info.status ?? 200;
    raw.headers = { ...raw.headers, ...(info.headers ?? {}) };
    raw.ms = info.ms ?? 180;
    const page: CollectedPage = {
      url,
      collectedAt: new Date().toISOString(),
      rendered: { html: await (await fetch(`fixtures/${scenario}/rendered.html`)).text(), words: info.words ?? 0 },
      raw,
      robotsTxt: await file("robots.txt", `${origin}/robots.txt`, "text/plain"),
      sitemap: await file("sitemap.xml", `${origin}/sitemap.xml`, "application/xml"),
      llmsTxt: await file("llms.txt", `${origin}/llms.txt`, "text/plain"),
    };
    return page;
  },
  subscribe() {
    return () => {};
  },
};

start(document.getElementById("app")!, devCollector);
