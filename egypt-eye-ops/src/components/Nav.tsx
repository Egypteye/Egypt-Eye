"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export type NavItem = { href: string; label: string; badge?: string | null; badgeLabel?: string };

// A horizontal strip that scrolls on a narrow phone rather than wrapping into
// several rows. The current section is highlighted.
export function Nav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="-mx-4 overflow-x-auto px-4">
      <ul className="flex min-w-max gap-1 pb-1">
        {items.map((item) => {
          const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-11 items-center rounded-lg px-4 text-sm font-semibold transition ${
                  active ? "bg-cream text-ink" : "text-cream/75 hover:bg-cream/10 hover:text-cream"
                }`}
              >
                {item.label}
                {item.badge ? (
                  <span data-testid="nav-badge" aria-label={item.badgeLabel} title={item.badgeLabel} className="ml-2 inline-flex min-w-5 items-center justify-center rounded-full bg-terracotta px-1.5 text-xs font-bold leading-5 text-white">
                    {item.badge}
                  </span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
