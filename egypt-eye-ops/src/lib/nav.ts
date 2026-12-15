// The main menu's shape and the rule for which tab is lit. Pure, so it can be checked offline.

export type NavItem = {
  href: string;
  label: string;
  badge?: string | null;
  badgeLabel?: string;
  /** Other places that belong to this tab, so it stays lit there (a booking page is "Leads"). */
  match?: string[];
  /** The quieter second group (Photos, Suppliers, Tasks). */
  secondary?: boolean;
};

const under = (pathname: string, prefix: string): boolean => pathname === prefix || pathname.startsWith(`${prefix}/`);

/** True when the current path is this tab's own page, or one of the pages that belong to it. */
export function isActive(pathname: string, item: Pick<NavItem, "href" | "match">): boolean {
  if (item.href === "/") return pathname === "/";
  return under(pathname, item.href) || (item.match ?? []).some((m) => under(pathname, m));
}
