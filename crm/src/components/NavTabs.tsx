"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/", label: "Restaurants" },
  { href: "/ca", label: "CA" },
  { href: "/rentabilite", label: "Rentabilité" },
  { href: "/stock", label: "Stock" },
];

export default function NavTabs() {
  const path = usePathname();
  return (
    <nav className="tabs" aria-label="Sections">
      {TABS.map((t) => {
        const active = t.href === "/" ? path === "/" || path.startsWith("/contacts") : path.startsWith(t.href);
        return (
          <Link key={t.href} href={t.href} className={active ? "on" : undefined} aria-current={active ? "page" : undefined}>
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
