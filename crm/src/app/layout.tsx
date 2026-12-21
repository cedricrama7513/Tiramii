import type { Metadata, Viewport } from "next";
import { Montserrat, Playfair_Display } from "next/font/google";
import Sidebar from "@/components/Sidebar";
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
        <div className="shell">
          <Sidebar />
          <main className="wrap">{children}</main>
        </div>
      </body>
    </html>
  );
}
