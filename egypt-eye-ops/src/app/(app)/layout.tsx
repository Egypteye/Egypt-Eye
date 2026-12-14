import { Nav, type NavItem } from "@/components/Nav";
import { buttonQuietClass } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { ROLE_LABELS, canManageFollowups, canManageTeam, canSeeBookings } from "@/lib/roles";
import { signOut } from "../login/actions";

// Reads the signed-in person on every request, so it can never be built once
// and served to everybody.
export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { staff } = await requireStaff();

  // Marketing works with customers only: no bookings, prices or daily operations.
  const items: NavItem[] = [{ href: "/home", label: "Home" }];
  if (canSeeBookings(staff.role)) items.push({ href: "/", label: "Dashboard" });
  if (canManageFollowups(staff.role)) items.push({ href: "/followups", label: "Follow-ups" });
  if (canSeeBookings(staff.role)) items.push({ href: "/ops", label: "Today" }, { href: "/bookings", label: "Bookings" }, { href: "/register", label: "Register" });
  items.push({ href: "/customers", label: "Customers" });
  if (canManageTeam(staff.role)) items.push({ href: "/team", label: "Team" });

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
