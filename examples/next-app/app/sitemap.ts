import type { MetadataRoute } from "next";
import { toNextSitemap } from "@satu-seo/next";
import { posts, seo } from "../lib/seo";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const url = (path: string) => seo.resolve({ path }).canonical;
  return toNextSitemap([
    { loc: url("/"), changefreq: "weekly", priority: 1 },
    { loc: url("/blog"), changefreq: "weekly" },
    { loc: url("/about"), changefreq: "monthly" },
    ...posts.map((post) => ({ loc: url(`/blog/${post.slug}`), lastmod: post.published })),
  ]);
}
