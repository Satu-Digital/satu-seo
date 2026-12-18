import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { JsonLd, type PageSeo } from "@satu-seo/next";
import { posts, seo, type Post } from "../../../lib/seo";

export const dynamicParams = false;

export function generateStaticParams() {
  return posts.map((post) => ({ slug: post.slug }));
}

function pageFor(post: Post): PageSeo {
  return {
    path: `/blog/${post.slug}`,
    title: post.title,
    description: post.excerpt,
    article: { publishedTime: post.published, authors: [post.author], section: "Kopi", schemaType: "BlogPosting" },
    breadcrumbs: [
      { name: "Beranda", path: "/" },
      { name: "Blog", path: "/blog" },
      { name: post.title, path: `/blog/${post.slug}` },
    ],
  };
}

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const post = posts.find((p) => p.slug === slug);
  return post ? seo.metadata(pageFor(post)) : {};
}

export default async function PostPage({ params }: Props) {
  const { slug } = await params;
  const post = posts.find((p) => p.slug === slug);
  if (!post) notFound();
  return (
    <article>
      <JsonLd data={seo.jsonLd(pageFor(post))} />
      <h1>{post.title}</h1>
      <p>
        Oleh {post.author} · {post.published}
      </p>
      <p>{post.body}</p>
    </article>
  );
}
