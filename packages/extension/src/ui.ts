type Child = Node | string | number | null | undefined | false | Child[];
type Props = Record<string, string | number | boolean | ((event: Event) => void) | undefined> & { class?: string };

/**
 * Creates an element. Children are added as text nodes or elements, never parsed as HTML,
 * so values taken from analyzed pages cannot inject markup into the extension.
 */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props | null = null, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === undefined || value === false) continue;
    if (typeof value === "function") el.addEventListener(key.replace(/^on/, "").toLowerCase(), value);
    else if (key === "class") el.className = String(value);
    else el.setAttribute(key, value === true ? "" : String(value));
  }
  append(el, children);
  return el;
}

function append(el: Node, children: Child[]) {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    if (Array.isArray(child)) append(el, child);
    else el.appendChild(typeof child === "object" ? child : document.createTextNode(String(child)));
  }
}

/** Only http(s) URLs from analyzed pages may become links or images. */
export function safeUrl(value: string | undefined, base?: string): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value, base);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

/** A link that opens in a new tab, or plain text when the URL is not http(s). */
export function link(href: string | undefined, text: Child, base?: string): HTMLElement {
  const url = safeUrl(href, base);
  return url ? h("a", { href: url, target: "_blank", rel: "noopener noreferrer" }, text) : h("span", null, text);
}

let canvas: CanvasRenderingContext2D | null | undefined;

/** Text width in pixels, for Google-like truncation. Falls back to an estimate where canvas is unavailable. */
export function textWidth(text: string, font: string): number {
  if (canvas === undefined) canvas = document.createElement("canvas").getContext("2d");
  if (!canvas) return text.length * 9;
  canvas.font = font;
  return canvas.measureText(text).width;
}

/** Cuts text to fit `maxPx`, adding an ellipsis, roughly as Google does for titles. */
export function truncateToWidth(text: string, maxPx: number, font: string): { text: string; truncated: boolean } {
  if (textWidth(text, font) <= maxPx) return { text, truncated: false };
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (textWidth(`${text.slice(0, mid)} ...`, font) <= maxPx) lo = mid;
    else hi = mid - 1;
  }
  const cut = text.slice(0, lo).replace(/\s+\S*$/, "") || text.slice(0, lo);
  return { text: `${cut.trimEnd()} ...`, truncated: true };
}

export function clear(el: Element) {
  while (el.firstChild) el.removeChild(el.firstChild);
}
