/** The result of fetching one URL the way a crawler would: no cookies, following redirects. */
export interface FetchResult {
  url: string;
  status: number;
  redirected: boolean;
  finalUrl: string;
  /** Lowercased response headers. */
  headers: Record<string, string>;
  contentType: string;
  text: string;
  /** Time to the full response, in milliseconds. */
  ms?: number;
  /** Set when the request failed entirely (network error, timeout). `status` is then 0. */
  error?: string;
}

/** Everything gathered about the page in the active tab. Pure data, so analysis can be tested without a browser. */
export interface CollectedPage {
  url: string;
  /** The DOM after JavaScript ran, as the user sees it. */
  rendered?: { html: string; words: number };
  renderError?: string;
  /** The HTML the server sends, as a crawler gets it before running JavaScript. */
  raw?: FetchResult;
  robotsTxt?: FetchResult;
  /** The sitemap that was checked: the first `Sitemap:` in robots.txt, else `/sitemap.xml`. */
  sitemap?: FetchResult;
  llmsTxt?: FetchResult;
  collectedAt: string;
}

export interface Collector {
  /** The URL of the page to analyze, or `undefined` when the active tab is not a web page. */
  currentUrl(): Promise<string | undefined>;
  collect(url: string): Promise<CollectedPage>;
  /** Calls `onChange` when the user switches tabs or a page finishes loading. Returns an unsubscribe function. */
  subscribe(onChange: () => void): () => void;
}
