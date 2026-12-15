"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { isActive, type NavItem } from "@/lib/nav";

// A compact pill strip (the reference's rounded navigation). On a narrow phone it
// scrolls sideways instead of wrapping into rows. The current section is the
// dark pill.
export function Nav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="-mx-4 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <ul className="flex min-w-max items-center gap-0.5 rounded-full border border-line bg-sand p-1 shadow-card md:w-fit">
        {items.map((item) => {
          const active = isActive(pathname, item);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-10 items-center rounded-full px-4 text-sm font-semibold transition ${
                  active ? "bg-brand text-on-brand" : item.secondary ? "text-faint hover:bg-wash hover:text-ink" : "text-ink-soft hover:bg-wash hover:text-ink"
                }`}
              >
                {item.label}
                {item.badge ? (
                  <span data-testid="nav-badge" aria-label={item.badgeLabel} title={item.badgeLabel} className="ml-2 inline-flex min-w-5 items-center justify-center rounded-full bg-alert px-1.5 text-xs font-bold leading-5 text-white">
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
