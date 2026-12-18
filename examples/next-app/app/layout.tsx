import type { ReactNode } from "react";
import Link from "next/link";

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id">
      <body style={{ fontFamily: "system-ui, sans-serif", maxWidth: 720, margin: "2rem auto", padding: "0 1rem" }}>
        <nav style={{ display: "flex", gap: "1rem", marginBottom: "2rem" }}>
          <Link href="/">Beranda</Link>
          <Link href="/blog">Blog</Link>
          <Link href="/about">Tentang</Link>
        </nav>
        {children}
      </body>
    </html>
  );
}
