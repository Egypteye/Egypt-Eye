import type { Metadata } from "next";
import Link from "next/link";
import { Empty, Flash, PageHeader, buttonClass, buttonQuietClass, inputClass } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { completedTotals, filterCompleted, resolveCompletedWindow, type CompletedRow } from "@/lib/completed";
import { loadCompleted, loadCompletedRestricted } from "@/lib/completed-queries";
import { formatDate, todayInCairo } from "@/lib/dates";
import { PHOTO_LABELS, PHOTO_STATUSES } from "@/lib/options";
import { canEditOps, completedIsRestricted } from "@/lib/roles";
import { setPhotoStatusAction } from "../register/actions";

export const metadata: Metadata = { title: "Completed Services" };

type Params = { month?: string; from?: string; to?: string; all?: string; q?: string; source?: string; service?: string; dest?: string; person?: string; photos?: string; scope?: string; ok?: string; error?: string };
const KEEP = ["month", "from", "to", "all", "q", "source", "service", "dest", "person", "photos", "scope"] as const;

function distinct(rows: CompletedRow[], pick: (r: CompletedRow) => string[]): string[] {
  return [...new Set(rows.flatMap(pick).filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

export default async function CompletedPage({ searchParams }: { searchParams: Promise<Params> }) {
  const { supabase, staff } = await requireStaff();
  const sp = await searchParams;
  const today = todayInCairo();
  const win = resolveCompletedWindow(sp, today);
  const restricted = completedIsRestricted(staff.role);

  const loaded = restricted ? await loadCompletedRestricted(supabase, win.from, win.to) : await loadCompleted(supabase, win.from, win.to);
  const failed = loaded.failed;
  const truncated = "truncated" in loaded ? loaded.truncated : false;
  const all = loaded.rows;
  const rows = filterCompleted(all, { q: sp.q, source: sp.source, service: sp.service, destination: sp.dest, person: sp.person, photos: sp.photos, scope: sp.scope });
  const totals = completedTotals(rows);
  const filtered = Boolean(sp.q || sp.source || sp.service || sp.dest || sp.person || sp.photos || sp.scope);

  const keep = new URLSearchParams();
  for (const k of KEEP) if (sp[k]) keep.set(k, sp[k] as string);
  const returnTo = keep.size ? `/completed?${keep.toString()}` : "/completed";
  const monthLink = (m: string): string => {
    const p = new URLSearchParams(keep);
    p.delete("from");
    p.delete("to");
    p.delete("all");
    p.set("month", m);
    return `/completed?${p.toString()}`;
  };
  const canMark = canEditOps(staff.role);

  const tiles: { label: string; value: number }[] = restricted
    ? [{ label: "Services", value: totals.services }, { label: "Bookings", value: totals.bookings }, { label: "Photos pending", value: totals.photosPending }]
    : [
        { label: "Services done", value: totals.services },
        { label: "Bookings", value: totals.bookings },
        { label: "Guests", value: totals.guests },
        { label: "Camels", value: totals.camels },
        { label: "Horses", value: totals.horses },
        { label: "Photos pending", value: totals.photosPending },
      ];

  return (
    <>
      <PageHeader title="Completed Services" subtitle={`${win.label} · work that has been done. Nothing planned or waiting for its date is listed here.`} />
      <Flash error={sp.error} ok={sp.ok} />
      {failed ? (
        <p data-testid="completed-failed" className="mb-3 rounded-lg border border-terracotta/40 bg-terracotta/10 px-3 py-2 text-sm text-terracotta">
          Some records could not be loaded just now. This list may be incomplete. Reload to try again.
        </p>
      ) : null}
      {restricted ? <p className="mb-3 text-xs text-ink-soft">Your view shows first names, dates, services and photo delivery only.</p> : null}

      <nav className="mb-3 flex flex-wrap items-center gap-2" aria-label="Dates">
        {win.month && win.prev && win.next ? (
          <>
            <Link href={monthLink(win.prev)} className={buttonQuietClass} data-testid="completed-prev">
              ← Earlier
            </Link>
            <span data-testid="completed-month" className="px-2 text-sm font-bold text-ink">
              {win.label}
            </span>
            <Link href={monthLink(win.next)} className={buttonQuietClass} data-testid="completed-next">
              Later →
            </Link>
            <Link href={monthLink(today.slice(0, 7))} className={buttonQuietClass}>
              This month
            </Link>
          </>
        ) : (
          <Link href="/completed" className={buttonQuietClass}>
            Back to this month
          </Link>
        )}
        <Link href={`/completed?all=1`} className={win.label === "All dates" ? buttonClass : buttonQuietClass}>
          All dates
        </Link>
      </nav>

      <form className="mb-4 space-y-2 rounded-xl border border-black/10 bg-white p-3" role="search">
        {win.month ? <input type="hidden" name="month" value={win.month} /> : null}
        {sp.all === "1" ? <input type="hidden" name="all" value="1" /> : null}
        <div className="flex gap-2">
          <input name="q" defaultValue={sp.q ?? ""} placeholder={restricted ? "Search first name, reference or service" : "Search customer, reference, service or place"} aria-label="Search completed services" className={`${inputClass} !mt-0`} autoComplete="off" />
          <button type="submit" className={buttonClass}>
            Filter
          </button>
          {filtered || sp.from || sp.to ? (
            <Link href={win.month ? `/completed?month=${win.month}` : "/completed"} className={buttonQuietClass}>
              Clear
            </Link>
          ) : null}
        </div>
        <details open={Boolean(sp.source || sp.service || sp.dest || sp.person || sp.photos || sp.scope || sp.from || sp.to)}>
          <summary className="cursor-pointer text-sm font-semibold text-gold-dark">More filters</summary>
          <div className="mt-2 grid gap-2 sm:grid-cols-3 lg:grid-cols-4">
            <label className="text-xs font-semibold text-ink-soft">
              From
              <input type="date" name="from" defaultValue={sp.from ?? ""} className={`${inputClass} !mt-1`} />
            </label>
            <label className="text-xs font-semibold text-ink-soft">
              To
              <input type="date" name="to" defaultValue={sp.to ?? ""} className={`${inputClass} !mt-1`} />
            </label>
            <select name="service" defaultValue={sp.service ?? ""} aria-label="Service type" className={`${inputClass} !mt-0 self-end`}>
              <option value="">Any service</option>
              {distinct(all, (r) => (r.serviceType ? [r.serviceType] : [])).map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <input name="dest" defaultValue={sp.dest ?? ""} placeholder="Destination" aria-label="Destination" className={`${inputClass} !mt-0 self-end`} autoComplete="off" />
            {restricted ? null : (
              <>
                <select name="source" defaultValue={sp.source ?? ""} aria-label="Source" className={`${inputClass} !mt-0`}>
                  <option value="">Any source</option>
                  {distinct(all, (r) => (r.source ? [r.source] : [])).map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                <select name="person" defaultValue={sp.person ?? ""} aria-label="Guide, driver or photographer" className={`${inputClass} !mt-0`}>
                  <option value="">Anyone assigned</option>
                  {distinct(all, (r) => r.people).map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </>
            )}
            <select name="photos" defaultValue={sp.photos ?? ""} aria-label="Photo delivery" className={`${inputClass} !mt-0`}>
              <option value="">Any photo status</option>
              {PHOTO_STATUSES.map((p) => (
                <option key={p} value={p}>
                  {PHOTO_LABELS[p]}
                </option>
              ))}
            </select>
            <select name="scope" defaultValue={sp.scope ?? ""} aria-label="Whole booking" className={`${inputClass} !mt-0`}>
              <option value="">All completed days</option>
              <option value="done">Bookings fully finished</option>
              <option value="partial">Days of bookings still open</option>
            </select>
          </div>
        </details>
      </form>

      <dl className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6" data-testid="completed-totals">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-xl border border-black/10 bg-white px-3 py-2">
            <dt className="text-xs font-semibold uppercase tracking-wider text-ink-soft">{t.label}</dt>
            <dd className="tabular text-xl font-bold text-ink">{t.value}</dd>
          </div>
        ))}
      </dl>
      {truncated ? <p className="mb-3 rounded-lg bg-gold/15 px-3 py-2 text-sm text-ink">Showing the most recent 1000 days. Narrow the dates to see the rest.</p> : null}

      {rows.length === 0 ? (
        <Empty>{filtered || win.label !== "All dates" ? "No completed service matches. Try another month, All dates, or Clear." : "Nothing has been completed yet."}</Empty>
      ) : (
        <ul data-testid="completed-list" className="grid gap-2 lg:grid-cols-2">
          {rows.map((r) => (
            <li key={r.dayId} data-testid="completed-row" data-ref={r.ref} className="rounded-xl border border-black/10 bg-white px-4 py-3 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="min-w-0 truncate font-semibold text-ink">
                  {r.customer}
                  {restricted ? <span className="ml-2 text-xs font-bold text-gold-dark">{r.ref}</span> : (
                    <Link href={`/bookings/${r.ref}`} className="ml-2 text-xs font-bold text-gold-dark underline">
                      {r.ref}
                    </Link>
                  )}
                </p>
                <span className="text-sm font-semibold text-ink">{formatDate(r.serviceDate)}</span>
              </div>
              <p className="text-sm text-ink-soft">{[r.serviceType, r.destination, r.guests ? `${r.guests} ${r.guests === 1 ? "guest" : "guests"}` : null, r.source].filter(Boolean).join(" · ") || "No details"}</p>
              {r.people.length > 0 ? <p className="text-xs text-ink-soft">With {r.people.join(", ")}</p> : null}
              <p className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                <span className={`inline-block rounded-full px-2.5 py-0.5 font-bold ${r.photoStatus === "delivered" ? "bg-nile/15 text-nile" : "bg-gold/20 text-gold-dark"}`}>Photos {PHOTO_LABELS[r.photoStatus].toLowerCase()}</span>
                {r.daysLeft > 0 ? (
                  <span data-testid="days-left" className="rounded-full bg-black/5 px-2.5 py-0.5 font-semibold text-ink-soft">
                    {r.daysLeft} more {r.daysLeft === 1 ? "day" : "days"} to go on this booking
                  </span>
                ) : null}
                {r.bookingStatus === "cancelled" ? <span className="rounded-full bg-terracotta/15 px-2.5 py-0.5 font-semibold text-terracotta">Booking later cancelled</span> : null}
                {!restricted ? (
                  <span className="text-ink-soft">{r.completedAt ? `Completed ${formatDate(r.completedAt.slice(0, 10))}${r.completedBy ? ` by ${r.completedBy}` : ""}` : "Closed with the whole booking"}</span>
                ) : null}
                {canMark && !restricted ? (
                  <form action={setPhotoStatusAction.bind(null, r.ref)} className="ml-auto">
                    <input type="hidden" name="returnTo" value={returnTo} />
                    <input type="hidden" name="photo_status" value={r.photoStatus === "delivered" ? "pending" : "delivered"} />
                    <button type="submit" className="min-h-9 rounded-lg px-2 text-xs font-semibold text-gold-dark underline">
                      {r.photoStatus === "delivered" ? "Mark photos pending" : "Mark photos delivered"}
                    </button>
                  </form>
                ) : null}
              </p>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
