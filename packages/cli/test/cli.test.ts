import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { resolveSeo, toHtml, toSitemap } from "@satu-seo/core";
import { fileToUrl, main } from "../src/index.js";

const ORIGIN = "https://satu.example";

function html(path: string, title: string, body: string, origin = ORIGIN) {
  const head = toHtml(
    resolveSeo({
      site: { name: "Satu", url: origin, defaultImage: "/og.png" },
      page: { path, title, description: `${title} — a description long enough to be a useful search snippet.` },
    }),
  );
  return `<!doctype html><html lang="id"><head><meta name="viewport" content="width=device-width">${head}</head><body><h1>${title}</h1>${body}</body></html>`;
}

/** Runs the CLI and captures stdout. */
async function cli(args: string[]): Promise<{ code: number; out: string }> {
  const lines: string[] = [];
  const log = vi.spyOn(console, "log").mockImplementation((...a) => void lines.push(a.join(" ")));
  const err = vi.spyOn(console, "error").mockImplementation(() => {});
  const stderr = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
  try {
    const code = await main(args);
    return { code, out: lines.join("\n") };
  } finally {
    log.mockRestore();
    err.mockRestore();
    stderr.mockRestore();
  }
}

let dir: string;
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "satu-seo-"));
  mkdirSync(join(dir, "about"));
  mkdirSync(join(dir, "_next"));
  writeFileSync(join(dir, "index.html"), html("/", "Satu Digital home page for testing", '<a href="/about/">About</a><a href="/missing">Missing</a>'));
  writeFileSync(join(dir, "about", "index.html"), html("/about", "About the Satu Digital team", '<a href="/">Home</a>'));
  writeFileSync(join(dir, "404.html"), "<html><title>Not found</title></html>");
  writeFileSync(join(dir, "_next", "ignored.html"), "<html></html>");
  writeFileSync(join(dir, "sitemap.xml"), toSitemap([{ loc: `${ORIGIN}/` }, { loc: `${ORIGIN}/about` }, { loc: `${ORIGIN}/old` }]));
});

describe("fileToUrl", () => {
  it("maps build files to URLs", () => {
    expect(fileToUrl("/out", "/out/index.html", ORIGIN)).toBe(`${ORIGIN}/`);
    expect(fileToUrl("/out", "/out/about/index.html", ORIGIN)).toBe(`${ORIGIN}/about/`);
    expect(fileToUrl("/out", "/out/blog/post.html", ORIGIN)).toBe(`${ORIGIN}/blog/post`);
  });
});

describe("satu-seo lint <folder>", () => {
  it("reads pages, skips 404 and _next, finds broken links and bad sitemap entries", async () => {
    const { code, out } = await cli(["lint", dir, "--format", "json"]);
    const result = JSON.parse(out);
    expect(code).toBe(1);
    expect(result.pageCount).toBe(2);
    expect(result.findings.map((f: { ruleId: string; url: string }) => `${f.ruleId} ${f.url}`).sort()).toEqual([
      `broken-internal-link ${ORIGIN}/`,
      `sitemap-indexable ${ORIGIN}/old`,
    ]);
  });

  it("infers the origin from the home page canonical, or uses --base-url", async () => {
    const { out } = await cli(["lint", dir, "--format", "json", "--base-url", "https://preview.example"]);
    expect(JSON.parse(out).findings[0].url).toMatch(/^https:\/\/preview\.example\//);
  });

  it("writes GitHub annotations with the source file", async () => {
    const { out } = await cli(["lint", dir, "--format", "github"]);
    expect(out).toMatch(/^::error file=.*index\.html,title=satu-seo%3A broken-internal-link::https:\/\/satu\.example\/: 1 broken internal link/m);
    expect(out).toContain("satu-seo: 2 error(s), 0 warning(s) in 2 page(s).");
  });

  it("loads a config file that turns rules off", async () => {
    const config = join(dir, "seo.config.mjs");
    writeFileSync(config, 'export default { rules: { "broken-internal-link": "off", "sitemap-indexable": "off" } };');
    const { code, out } = await cli(["lint", dir, "--config", config]);
    expect(code).toBe(0);
    expect(out).toContain("2 page(s) checked, no problems.");
  });

  it("fails on too many warnings", async () => {
    const config = join(dir, "warn.config.json");
    writeFileSync(config, JSON.stringify({ rules: { "broken-internal-link": "warn", "sitemap-indexable": "off" } }));
    expect((await cli(["lint", dir, "--config", config])).code).toBe(0);
    expect((await cli(["lint", dir, "--config", config, "--max-warnings", "0"])).code).toBe(1);
  });

  it("returns 2 for usage errors", async () => {
    expect((await cli(["lint"])).code).toBe(2);
    expect((await cli(["lint", "not-a-folder-or-url"])).code).toBe(2);
    expect((await cli(["frobnicate"])).code).toBe(2);
  });
});

describe("satu-seo lint <url> --crawl", () => {
  let server: Server;
  let origin: string;

  beforeAll(async () => {
    server = createServer((req, res) => {
      const pages: Record<string, string> = {
        "/": html("/", "Home page of the local test server", '<a href="/a">A</a><a href="/gone">Gone</a>', origin),
        "/a": html("/a", "Page A of the local test server", '<a href="/">Home</a>', origin).replace(
          "</head>",
          '<meta name="robots" content="noindex"></head>',
        ),
      };
      const body = pages[req.url ?? ""];
      res.writeHead(body ? 200 : 404, { "content-type": "text/html" }).end(body ?? "<html><title>404</title></html>");
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((r) => server.close(() => r())));

  it("follows internal links and reports noindex and 404s", async () => {
    const { code, out } = await cli(["lint", `${origin}/`, "--crawl", "--format", "json"]);
    const result = JSON.parse(out);
    expect(code).toBe(1);
    expect(result.pageCount).toBe(3);
    const rules = result.findings.map((f: { ruleId: string; url: string }) => `${f.ruleId} ${f.url.replace(origin, "")}`).sort();
    expect(rules).toEqual(["broken-internal-link /", "noindex-in-production /a", "page-status /gone"]);
  });
});
