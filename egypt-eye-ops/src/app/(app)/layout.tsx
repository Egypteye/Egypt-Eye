import { cookies } from "next/headers";
import Link from "next/link";
import { Nav } from "@/components/Nav";
import { ThemeToggle } from "@/components/ThemeToggle";
import type { NavItem } from "@/lib/nav";
import { buttonQuietClass } from "@/components/ui";
import { badgeText } from "@/lib/attention";
import { requireStaff } from "@/lib/auth";
import { todayInCairo } from "@/lib/dates";
import { navCounts } from "@/lib/queries";
import { ROLE_LABELS, canEditBookings, canSeeCalendar, canManageTeam, canSeeBookings, canSeeCompleted, canSeeCustomers, canSeeFollowups, canSeeLeads, canSeePhotos, canSeeSuppliers } from "@/lib/roles";
import { searchKindsFor } from "@/lib/search";
import { THEME_COOKIE, buildStamp, parseTheme } from "@/lib/theme";
import { signOut } from "../login/actions";

// Reads the signed-in person on every request, so it can never be built once
// and served to everybody.
export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { supabase, staff } = await requireStaff();
  // A failed count must never stop the page from opening.
  const counts = await navCounts(supabase, {
    today: todayInCairo(),
    followups: canSeeFollowups(staff.role),
    bookings: canSeeBookings(staff.role),
    confirm: canEditBookings(staff.role),
  }).catch(() => ({ followups: 0, today: 0, deposits: 0 }));

  // One list, one order, the same words for everybody; a tab appears only if the
  // person may use it (and the database refuses it to everyone else anyway).
  //   My Desk -> Team -> Customers -> Completed Services -> Leads -> Calendar
  // Follow-ups no longer have a tab: they live on My Desk, on the same lead records.
  const items: NavItem[] = [
    { href: "/home", label: "Home" },
    { href: "/desk", label: "My Desk", badge: badgeText(counts.followups), badgeLabel: `${counts.followups} follow-ups overdue or due today`, match: ["/followups"] },
  ];
  if (canManageTeam(staff.role)) items.push({ href: "/team", label: "Team" });
  if (canSeeCustomers(staff.role)) items.push({ href: "/customers", label: "Customers" });
  if (canSeeCompleted(staff.role)) items.push({ href: "/completed", label: "Completed Services", match: ["/register"] });
  if (canSeeLeads(staff.role)) {
    items.push({ href: "/leads", label: "Leads", badge: badgeText(counts.deposits), badgeLabel: `${counts.deposits} with a deposit but not confirmed`, match: ["/bookings"] });
  }
  if (canSeeCalendar(staff.role)) {
    items.push({
      href: "/calendar",
      label: "Calendar",
      badge: canSeeBookings(staff.role) ? badgeText(counts.today) : null,
      badgeLabel: `${counts.today} confirmed services this week need a time or a person`,
      match: ["/ops"],
    });
  }
  // Still here, a little quieter: nothing useful was removed.
  if (canSeePhotos(staff.role)) items.push({ href: "/photos", label: "Photos", secondary: true });
  if (canSeeSuppliers(staff.role)) items.push({ href: "/suppliers", label: "Suppliers", secondary: true });
  if (canSeeCalendar(staff.role)) items.push({ href: "/tasks", label: "Tasks", secondary: true });

  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value ?? staff.theme);
  const stamp = buildStamp(process.env);

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-20 bg-background/85 backdrop-blur">
        <div className="mx-auto w-full max-w-6xl px-4 pt-3 pb-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 sm:flex-nowrap">
            <Link href="/home" className="rounded-full border border-line bg-sand px-3 py-1.5 text-sm font-bold sm:px-4 tracking-wide text-ink shadow-sm">
              Egypt Eye <span className="hidden font-semibold text-gold-dark sm:inline">Ops</span>
            </Link>
            {searchKindsFor(staff.role).length > 0 ? (
              <form action="/search" role="search" className="order-last w-full sm:order-none sm:ml-2 sm:w-64 sm:flex-none">
                <input
                  name="q"
                  type="search"
                  aria-label="Search"
                  placeholder="Search…"
                  autoComplete="off"
                  maxLength={60}
                  data-testid="global-search"
                  className="min-h-9 w-full rounded-full border border-line bg-sand px-4 text-sm text-ink placeholder:text-faint"
                />
              </form>
            ) : null}
            <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
              <ThemeToggle current={theme} saved={staff.theme} />
              <span className="hidden max-w-40 truncate text-sm font-medium text-ink-soft md:inline">{staff.name ?? staff.email}</span>
              <span className="hidden rounded-full bg-wash px-2.5 py-1 text-xs font-semibold uppercase tracking-wider text-ink-soft sm:inline">{ROLE_LABELS[staff.role]}</span>
              <form action={signOut}>
                <button type="submit" className={`${buttonQuietClass} !min-h-9 !rounded-full !px-3 !text-xs`}>
                  Sign out
                </button>
              </form>
            </div>
          </div>
          <div className="mt-3">
            <Nav items={items} />
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">{children}</main>
      <footer className="mx-auto w-full max-w-6xl px-4 pb-6 text-xs text-faint">
        <span data-testid="build-stamp" title="Which version of the app this page is running">
          {stamp.text}
        </span>
      </footer>
    </div>
  );
}
