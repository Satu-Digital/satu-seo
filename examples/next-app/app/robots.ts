import type { MetadataRoute } from "next";
import { toNextRobotsTxt } from "@satu-seo/next";
import { seo } from "../lib/seo";

export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  return toNextRobotsTxt({
    rules: [{ userAgent: "*", disallow: ["/api/"] }],
    sitemaps: [`${seo.site.url}/sitemap.xml`],
    // Show up in AI search and answers, but opt out of model training.
    aiCrawlers: { training: "disallow", search: "allow" },
  });
}
