import { createSeo } from "@satu-seo/next";

/** Site-wide SEO settings. Every page imports `seo` from here. */
export const seo = createSeo({
  name: "Kopi Satu",
  url: "https://kopi-satu.example",
  description: "Kedai kopi dan roastery di Bandung. Biji kopi Nusantara, disangrai setiap minggu.",
  locale: "id_ID",
  titleTemplate: "%title% | Kopi Satu",
  defaultTitle: "Kopi Satu: Kedai Kopi dan Roastery di Bandung",
  defaultImage: { url: "/og.png", width: 1200, height: 630, alt: "Kopi Satu" },
  twitter: { site: "@kopisatu" },
  robots: { index: true, follow: true, maxImagePreview: "large" },
  organization: {
    type: "LocalBusiness",
    name: "Kopi Satu",
    logo: "/logo.png",
    telephone: "+62-22-000000",
    address: { streetAddress: "Jl. Contoh No. 1", addressLocality: "Bandung", addressCountry: "ID" },
    openingHours: ["Mo-Su 08:00-22:00"],
  },
});

export interface Post {
  slug: string;
  title: string;
  excerpt: string;
  body: string;
  published: string;
  author: string;
}

export const posts: Post[] = [
  {
    slug: "cara-menyeduh-v60",
    title: "Cara Menyeduh Kopi V60 di Rumah",
    excerpt: "Panduan langkah demi langkah menyeduh kopi V60: rasio, suhu air, ukuran gilingan, dan waktu seduh yang pas.",
    body: "Menyeduh V60 di rumah butuh empat hal: biji segar, gilingan sedang-halus, air 92–96°C, dan rasio sekitar 1:15.",
    published: "2026-11-20",
    author: "Rina",
  },
  {
    slug: "mengenal-kopi-gayo",
    title: "Mengenal Kopi Arabika Gayo dari Aceh",
    excerpt: "Kopi Gayo tumbuh di dataran tinggi Aceh. Kenali profil rasanya, cara prosesnya, dan cara terbaik menikmatinya.",
    body: "Arabika Gayo dikenal dengan body tebal, keasaman rendah, dan aroma rempah yang khas.",
    published: "2026-12-05",
    author: "Budi",
  },
];
