import type { CollectedPage, Collector, FetchResult } from "./types.js";

const TIMEOUT_MS = 15_000;
const MAX_BYTES = 5_000_000;

/** Fetches like a crawler: no cookies, follow redirects, time out, cap the body size. */
export async function crawlerFetch(url: string): Promise<FetchResult> {
  const started = performance.now();
  try {
    const response = await fetch(url, {
      credentials: "omit",
      cache: "no-store",
      redirect: "follow",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const headers: Record<string, string> = {};
    response.headers.forEach((value, key) => (headers[key.toLowerCase()] = value));
    const text = (await response.text()).slice(0, MAX_BYTES);
    return {
      url,
      status: response.status,
      redirected: response.redirected,
      finalUrl: response.url || url,
      headers,
      contentType: headers["content-type"] ?? "",
      text,
      ms: Math.round(performance.now() - started),
    };
  } catch (error) {
    return { url, status: 0, redirected: false, finalUrl: url, headers: {}, contentType: "", text: "", error: (error as Error).message };
  }
}

/** Runs inside the page: the DOM after JavaScript, and a word count of the visible text. */
function readRenderedPage() {
  const doctype = document.doctype ? `<!DOCTYPE ${document.doctype.name}>\n` : "";
  const words = (document.body?.innerText.match(/\S+/g) ?? []).length;
  return { html: doctype + document.documentElement.outerHTML, words };
}

async function activeTab(): Promise<chrome.tabs.Tab | undefined> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

export const chromeCollector: Collector = {
  async currentUrl() {
    const url = (await activeTab())?.url;
    return url && /^https?:\/\//.test(url) ? url : undefined;
  },

  async collect(url) {
    const tab = await activeTab();
    const origin = new URL(url).origin;
    const page: CollectedPage = { url, collectedAt: new Date().toISOString() };

    const rendered = (async () => {
      if (!tab?.id) return;
      try {
        const [injection] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: readRenderedPage });
        if (injection?.result) page.rendered = injection.result;
      } catch (error) {
        page.renderError = (error as Error).message;
      }
    })();

    const [raw, robotsTxt, llmsTxt] = await Promise.all([
      crawlerFetch(url),
      crawlerFetch(`${origin}/robots.txt`),
      crawlerFetch(`${origin}/llms.txt`),
    ]);
    page.raw = raw;
    page.robotsTxt = robotsTxt;
    page.llmsTxt = llmsTxt;

    const declared = robotsTxt.status === 200 ? /^\s*sitemap:\s*(\S+)/im.exec(robotsTxt.text)?.[1] : undefined;
    page.sitemap = await crawlerFetch(declared ?? `${origin}/sitemap.xml`);
    await rendered;
    return page;
  },

  subscribe(onChange) {
    const onActivated = () => onChange();
    const onUpdated = (_id: number, info: chrome.tabs.OnUpdatedInfo, tab: chrome.tabs.Tab) => {
      if (tab.active && info.status === "complete") onChange();
    };
    chrome.tabs.onActivated.addListener(onActivated);
    chrome.tabs.onUpdated.addListener(onUpdated);
    return () => {
      chrome.tabs.onActivated.removeListener(onActivated);
      chrome.tabs.onUpdated.removeListener(onUpdated);
    };
  },
};
