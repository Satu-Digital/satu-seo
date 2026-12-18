import { toLlmsTxt } from "@satu-seo/core";
import { posts, seo } from "../../lib/seo";

export const dynamic = "force-static";

export function GET() {
  const url = (path: string) => seo.resolve({ path }).canonical;
  const body = toLlmsTxt({
    title: seo.site.name,
    summary: seo.site.description,
    sections: [
      { title: "Halaman", links: [{ title: "Tentang Kopi Satu", url: url("/about"), description: "Siapa kami dan cara kami bekerja" }] },
      { title: "Artikel", links: posts.map((p) => ({ title: p.title, url: url(`/blog/${p.slug}`), description: p.excerpt })) },
    ],
  });
  return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8" } });
}
