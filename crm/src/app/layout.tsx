import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Montserrat, Playfair_Display } from "next/font/google";
import "./globals.css";

const sans = Montserrat({ variable: "--font-sans", subsets: ["latin"] });
const serif = Playfair_Display({ variable: "--font-serif", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "CRM Casa Dessert",
  description: "Suivi des clients et prospects Casa Dessert",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#f7f5f0" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fr" className={`${sans.variable} ${serif.variable}`}>
      <body>
        <header className="topnav">
          <Link href="/" className="brand">
            <span className="logo">CD</span>
            <span>
              Casa Dessert <small>CRM</small>
            </span>
          </Link>
          <Link href="/contacts/nouveau" className="btn primary">
            + Nouveau contact
          </Link>
        </header>
        <main className="wrap">{children}</main>
      </body>
    </html>
  );
}
