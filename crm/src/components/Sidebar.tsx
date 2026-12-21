"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/", label: "Tableau de bord", short: "Accueil", icon: "◧" },
  { href: "/restaurants", label: "Restaurants", short: "Restos", icon: "☰" },
  { href: "/ca", label: "Chiffre d'affaires", short: "CA", icon: "▤" },
  { href: "/rentabilite", label: "Rentabilité", short: "Renta", icon: "€" },
  { href: "/stock", label: "Stock", short: "Stock", icon: "▦" },
];

function isActive(path: string, href: string) {
  if (href === "/") return path === "/";
  if (href === "/restaurants") return path.startsWith("/restaurants") || path.startsWith("/contacts");
  return path.startsWith(href);
}

export default function Sidebar() {
  const path = usePathname();
  return (
    <>
      <aside className="sidebar">
        <Link href="/" className="side-brand">
          <span className="logo">CD</span>
          <span>
            Casa Dessert
            <small>CRM</small>
          </span>
        </Link>
        <nav className="side-nav" aria-label="Menu">
          {ITEMS.map((i) => {
            const on = isActive(path, i.href);
            return (
              <Link key={i.href} href={i.href} className={on ? "on" : undefined} aria-current={on ? "page" : undefined}>
                <span className="ico" aria-hidden>
                  {i.icon}
                </span>
                {i.label}
              </Link>
            );
          })}
        </nav>
        <Link href="/contacts/nouveau" className="btn gold side-cta">
          + Nouveau restaurant
        </Link>
      </aside>

      <header className="mobile-top">
        <Link href="/" className="side-brand">
          <span className="logo">CD</span>
          <span>Casa Dessert</span>
        </Link>
        <Link href="/contacts/nouveau" className="btn gold small">
          + Resto
        </Link>
      </header>

      <nav className="bottom-nav" aria-label="Menu">
        {ITEMS.map((i) => {
          const on = isActive(path, i.href);
          return (
            <Link key={i.href} href={i.href} className={on ? "on" : undefined} aria-current={on ? "page" : undefined}>
              <span className="ico" aria-hidden>
                {i.icon}
              </span>
              {i.short}
            </Link>
          );
        })}
      </nav>
    </>
  );
}
