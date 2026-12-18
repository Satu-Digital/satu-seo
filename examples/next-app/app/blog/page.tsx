import Link from "next/link";
import { JsonLd } from "@satu-seo/next";
import { posts, seo } from "../../lib/seo";

const page = {
  path: "/blog",
  title: "Blog Kopi: Panduan Seduh dan Cerita Biji Kopi",
  description: "Artikel tentang cara menyeduh kopi di rumah, mengenal biji kopi Nusantara, dan cerita dari roastery Kopi Satu.",
  breadcrumbs: [
    { name: "Beranda", path: "/" },
    { name: "Blog", path: "/blog" },
  ],
};

export const metadata = seo.metadata(page);

export default function Blog() {
  return (
    <main>
      <JsonLd data={seo.jsonLd(page)} />
      <h1>Blog Kopi Satu</h1>
      <ul>
        {posts.map((post) => (
          <li key={post.slug}>
            <Link href={`/blog/${post.slug}`}>{post.title}</Link>
            <p>{post.excerpt}</p>
          </li>
        ))}
      </ul>
    </main>
  );
}
