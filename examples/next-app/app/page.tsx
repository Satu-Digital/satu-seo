import Link from "next/link";
import { JsonLd } from "@satu-seo/next";
import { posts, seo } from "../lib/seo";

// The home page has no title of its own, so it uses the site's default title.
const page = { path: "/", description: "Kopi Satu: kedai kopi dan roastery di Bandung. Biji kopi Nusantara segar, disangrai setiap minggu." };

export const metadata = seo.metadata(page);

export default function Home() {
  return (
    <main>
      <JsonLd data={seo.jsonLd(page)} />
      <h1>Kopi Satu, kedai kopi dan roastery di Bandung</h1>
      <p>Biji kopi Nusantara, disangrai setiap minggu.</p>
      <h2>Artikel terbaru</h2>
      <ul>
        {posts.map((post) => (
          <li key={post.slug}>
            <Link href={`/blog/${post.slug}`}>{post.title}</Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
