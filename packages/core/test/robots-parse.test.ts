import { describe, expect, it } from "vitest";
import { isAllowedByRobots, parseRobotsTxt, toRobotsTxt } from "@satu-seo/core";

const TXT = `
# comment
User-Agent: *
Allow: /
Disallow: /api/
Allow: /api/public/portfolio
Disallow: /*.pdf$
Disallow: /search?

User-agent: Googlebot
User-agent: Bingbot
Disallow: /private
Disallow:

User-agent: googlebot-image
Disallow: /

Sitemap: https://a.example/sitemap.xml
`;

const allowed = (path: string, ua?: string) => isAllowedByRobots(TXT, `https://a.example${path}`, ua).allowed;

describe("parseRobotsTxt", () => {
  it("groups consecutive user-agents and collects sitemaps", () => {
    const parsed = parseRobotsTxt(TXT);
    expect(parsed.groups.map((g) => g.userAgents)).toEqual([["*"], ["googlebot", "bingbot"], ["googlebot-image"]]);
    expect(parsed.sitemaps).toEqual(["https://a.example/sitemap.xml"]);
  });
});

describe("isAllowedByRobots", () => {
  it("uses the longest matching rule, with Allow winning ties", () => {
    expect(allowed("/api/users", "SomeBot")).toBe(false);
    expect(allowed("/api/public/portfolio", "SomeBot")).toBe(true);
    expect(isAllowedByRobots("User-agent: *\nDisallow: /a\nAllow: /a", "https://a.example/a").allowed).toBe(true);
  });

  it("supports * and $ wildcards", () => {
    expect(allowed("/files/report.pdf", "SomeBot")).toBe(false);
    expect(allowed("/files/report.pdf?x=1", "SomeBot")).toBe(true);
    expect(allowed("/search?q=kopi", "SomeBot")).toBe(false);
    expect(allowed("/search", "SomeBot")).toBe(true);
  });

  it("picks the most specific user-agent group and ignores the * group then", () => {
    expect(allowed("/api/users", "Googlebot")).toBe(true); // Googlebot group has no /api/ rule
    expect(allowed("/private/x", "Googlebot")).toBe(false);
    expect(allowed("/photo.jpg", "Googlebot-Image")).toBe(false);
    expect(isAllowedByRobots(TXT, "https://a.example/private", "Googlebot").group).toBe("googlebot");
  });

  it("allows everything without a matching group, and always allows /robots.txt", () => {
    expect(isAllowedByRobots("User-agent: OtherBot\nDisallow: /", "https://a.example/x").allowed).toBe(true);
    expect(isAllowedByRobots("User-agent: *\nDisallow: /", "https://a.example/robots.txt").allowed).toBe(true);
  });

  it("treats percent-encoded unreserved characters as equal", () => {
    expect(isAllowedByRobots("User-agent: *\nDisallow: /a-b", "https://a.example/a%2Db").allowed).toBe(false);
  });

  it("round-trips with toRobotsTxt including the AI crawler policy", () => {
    const txt = toRobotsTxt({ rules: [{ userAgent: "*", disallow: "/admin" }], aiCrawlers: { training: "disallow", search: "allow" } });
    expect(isAllowedByRobots(txt, "https://a.example/blog", "GPTBot").allowed).toBe(false);
    expect(isAllowedByRobots(txt, "https://a.example/blog", "OAI-SearchBot").allowed).toBe(true);
    expect(isAllowedByRobots(txt, "https://a.example/admin", "Googlebot").allowed).toBe(false);
  });
});
