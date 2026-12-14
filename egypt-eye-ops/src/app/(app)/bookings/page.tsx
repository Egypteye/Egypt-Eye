import { redirect } from "next/navigation";
import type { Metadata } from "next";
import Link from "next/link";
import { Empty, Flash, LinkButton, PageHeader, StatusBadge, buttonClass, inputClass } from "@/components/ui";
import { DEPOSIT_HINT_SHORT, depositNotConfirmed } from "@/lib/attention";
import { requireStaff } from "@/lib/auth";
import { formatDate } from "@/lib/dates";
import { formatUsd } from "@/lib/money";
import { BOOKING_STATUSES, STATUS_LABELS } from "@/lib/options";
import { listBookings } from "@/lib/queries";
import { canEditBookings, canSeeBookings } from "@/lib/roles";

export const metadata: Metadata = { title: "Bookings" };

export default async function BookingsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; ok?: string; error?: string }>;
}) {
  const { supabase, staff } = await requireStaff();
  if (!canSeeBookings(staff.role)) redirect("/customers");
  const { q = "", status = "", ok, error } = await searchParams;
  const bookings = await listBookings(supabase, { q, status });
  const canEdit = canEditBookings(staff.role);

  return (
    <>
      <PageHeader title="Bookings" subtitle={`${bookings.length} shown, newest first`}>
        {canEditBookings(staff.role) ? <LinkButton href="/bookings/new">New booking</LinkButton> : null}
      </PageHeader>
      <Flash error={error} ok={ok} />

      <form className="mb-4 grid gap-2 sm:grid-cols-[1fr_12rem_auto]" role="search">
        <input name="q" defaultValue={q} placeholder="Search reference, client name or phone" aria-label="Search bookings" className={`${inputClass} !mt-0`} autoComplete="off" />
        <select name="status" defaultValue={status} aria-label="Filter by status" className={`${inputClass} !mt-0`}>
          <option value="">All statuses</option>
          {BOOKING_STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABELS[s]}
            </option>
          ))}
        </select>
        <button type="submit" className={buttonClass}>
          Search
        </button>
      </form>

      {bookings.length === 0 ? (
        <Empty>{q || status ? "No booking matches that." : "No bookings yet."}</Empty>
      ) : (
        <ul className="grid gap-2">
          {bookings.map((b) => (
            <li key={b.id}>
              <Link href={`/bookings/${b.ref}`} className="block rounded-xl border border-black/10 bg-white px-4 py-3 shadow-sm transition hover:border-gold-dark">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-bold text-gold-dark">{b.ref}</p>
                  <span className="flex items-center gap-2">
                    {canEdit && depositNotConfirmed(b) ? (
                      <span data-testid="deposit-tag" className="rounded-full bg-gold/25 px-2.5 py-0.5 text-xs font-bold text-gold-dark">
                        {DEPOSIT_HINT_SHORT}
                      </span>
                    ) : null}
                    <StatusBadge status={b.status} />
                  </span>
                </div>
                <p className="font-semibold text-ink">{b.client?.name ?? "(unknown client)"}</p>
                <p className="text-sm text-ink-soft">
                  {[b.service_type, `${b.guests} ${b.guests === 1 ? "guest" : "guests"}`].filter(Boolean).join(" · ")}
                </p>
                <p className="text-xs text-ink-soft">
                  {b.first_date ? formatDate(b.first_date) : "No dates"}
                  {b.last_date && b.last_date !== b.first_date ? ` → ${formatDate(b.last_date)}` : ""} · {formatUsd(b.total_cents)}
                  {b.balance_cents > 0 && b.status !== "cancelled" ? ` · ${formatUsd(b.balance_cents)} due` : ""}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
