import { Nav } from "@/components/Nav";
import type { NavItem } from "@/lib/nav";
import { buttonQuietClass } from "@/components/ui";
import { badgeText } from "@/lib/attention";
import { requireStaff } from "@/lib/auth";
import { todayInCairo } from "@/lib/dates";
import { navCounts } from "@/lib/queries";
import { ROLE_LABELS, canEditBookings, canSeeCalendar, canManageTeam, canSeeBookings, canSeeCompleted, canSeeCustomers, canSeeFollowups, canSeeLeads, canSeePhotos, canSeeSuppliers } from "@/lib/roles";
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

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-black/10 bg-ink">
        <div className="mx-auto w-full max-w-6xl px-4 pt-3 pb-2">
          <div className="flex items-center gap-3">
            <p className="text-sm font-bold uppercase tracking-[0.2em] text-gold-light">Egypt Eye · Ops</p>
            <div className="ml-auto flex items-center gap-2">
              <span className="hidden text-xs text-cream/70 sm:inline">{staff.name ?? staff.email}</span>
              <span className="rounded bg-cream/10 px-2 py-0.5 text-xs font-semibold uppercase tracking-wider text-cream/80">
                {ROLE_LABELS[staff.role]}
              </span>
              <form action={signOut}>
                <button type="submit" className={`${buttonQuietClass} !min-h-9 !bg-white/10 !px-3 !text-xs !text-cream hover:!bg-white/20`}>
                  Sign out
                </button>
              </form>
            </div>
          </div>
          <div className="mt-2">
            <Nav items={items} />
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl px-4 py-6">{children}</main>
    </div>
  );
}
