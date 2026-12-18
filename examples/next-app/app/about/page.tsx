import { JsonLd } from "@satu-seo/next";
import { seo } from "../../lib/seo";

const page = {
  path: "/about",
  title: "Tentang Kopi Satu dan Tim Roastery Kami",
  description: "Kenali Kopi Satu: kedai kopi dan roastery kecil di Bandung yang bekerja langsung dengan petani kopi Nusantara.",
  breadcrumbs: [
    { name: "Beranda", path: "/" },
    { name: "Tentang", path: "/about" },
  ],
};

export const metadata = seo.metadata(page);

export default function About() {
  return (
    <main>
      <JsonLd data={seo.jsonLd(page)} />
      <h1>Tentang Kopi Satu</h1>
      <p>Kami kedai kopi dan roastery kecil di Bandung.</p>
    </main>
  );
}
