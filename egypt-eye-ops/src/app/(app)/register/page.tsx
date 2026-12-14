import { redirect } from "next/navigation";
import type { Metadata } from "next";
import Link from "next/link";
import { Empty, Flash, LinkButton, PageHeader, StatusBadge, buttonClass, buttonQuietClass, inputClass } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { formatDate, todayInCairo } from "@/lib/dates";
import { BOOKING_STATUSES, PHOTO_LABELS, PHOTO_STATUSES, STATUS_LABELS } from "@/lib/options";
import { listRegister, registerOptions } from "@/lib/queries";
import { REGISTER_RANGES, REGISTER_RANGE_LABELS, dateSpan, registerTotals, resolveWindow } from "@/lib/register";
import { canEditBookings, canEditOps, canSeeBookings } from "@/lib/roles";
import type { RegisterRow } from "@/lib/types";
import { setPhotoStatusAction } from "./actions";

export const metadata: Metadata = { title: "Register" };

type Params = {
  from?: string;
  to?: string;
  range?: string;
  source?: string;
  service?: string;
  assigned?: string;
  status?: string;
  photos?: string;
  q?: string;
  ok?: string;
  error?: string;
};

const FILTER_KEYS = ["from", "to", "range", "source", "service", "assigned", "status", "photos", "q"] as const;

function PhotoBadge({ status }: { status: RegisterRow["photo_status"] }) {
  return (
    <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${status === "delivered" ? "bg-nile/15 text-nile" : "bg-gold/20 text-gold-dark"}`}>
      {PHOTO_LABELS[status]}
    </span>
  );
}

/** One tap to flip the photo status, keeping the filters the person had. */
function PhotoToggle({ row, returnTo, canEdit }: { row: RegisterRow; returnTo: string; canEdit: boolean }) {
  if (!canEdit || row.status === "cancelled") return null;
  const next = row.photo_status === "delivered" ? "pending" : "delivered";
  return (
    <form action={setPhotoStatusAction.bind(null, row.ref)}>
      <input type="hidden" name="returnTo" value={returnTo} />
      <input type="hidden" name="photo_status" value={next} />
      <button type="submit" className="min-h-9 rounded-lg px-2 text-xs font-semibold text-gold-dark underline">
        {next === "delivered" ? "Mark delivered" : "Mark pending"}
      </button>
    </form>
  );
}

export default async function RegisterPage({ searchParams }: { searchParams: Promise<Params> }) {
  const { supabase, staff } = await requireStaff();
  if (!canSeeBookings(staff.role)) redirect("/customers");
  const params = await searchParams;
  const today = todayInCairo();
  const window = resolveWindow(params, today);

  const filters = {
    source: params.source?.trim() || undefined,
    service: params.service?.trim() || undefined,
    assigned: params.assigned?.trim() || undefined,
    status: params.status?.trim() || "active",
    photos: params.photos?.trim() || undefined,
    q: params.q?.trim() || undefined,
  };

  const [{ rows, truncated }, options] = await Promise.all([
    listRegister(supabase, { from: window.from, to: window.to, ...filters }),
    registerOptions(supabase),
  ]);
  const totals = registerTotals(rows);

  // The address of this exact view, so a button press brings the person back to it.
  const keep = new URLSearchParams();
  for (const key of FILTER_KEYS) {
    const value = params[key];
    if (value) keep.set(key, value);
  }
  const returnTo = keep.size ? `/register?${keep.toString()}` : "/register";

  const canAdd = canEditBookings(staff.role);
  const canMark = canEditOps(staff.role);
  const rangeLabel =
    window.range === "custom"
      ? window.from && window.to
        ? window.from === window.to
          ? formatDate(window.from)
          : `${formatDate(window.from)} → ${formatDate(window.to)}`
        : window.from
          ? `From ${formatDate(window.from)}`
          : `Up to ${formatDate(window.to as string)}`
      : REGISTER_RANGE_LABELS[window.range];
  const filtered = Boolean(filters.source || filters.service || filters.assigned || filters.photos || filters.q || filters.status !== "active");

  const tiles: { label: string; value: number }[] = [
    { label: "Bookings", value: totals.bookings },
    { label: "Guests", value: totals.guests },
    { label: "Camels", value: totals.camels },
    { label: "Horses", value: totals.horses },
    { label: "Running horses", value: totals.running_horses },
    { label: "Photos pending", value: totals.photosPending },
  ];

  return (
    <>
      <PageHeader title="Register" subtitle={`${rangeLabel} · every booking in one place`}>
        {canAdd ? <LinkButton href="/bookings/new">Add booking</LinkButton> : null}
      </PageHeader>
      <Flash error={params.error} ok={params.ok} />

      <nav className="mb-3 flex flex-wrap gap-2" aria-label="Quick dates">
        {REGISTER_RANGES.map((r) => (
          <Link
            key={r}
            href={`/register?range=${r}`}
            aria-current={window.range === r ? "true" : undefined}
            className={window.range === r ? buttonClass : buttonQuietClass}
          >
            {REGISTER_RANGE_LABELS[r]}
          </Link>
        ))}
      </nav>

      <form className="mb-4 grid gap-2 rounded-xl border border-black/10 bg-white p-3 sm:grid-cols-2 lg:grid-cols-4" role="search">
        <label className="block">
          <span className="block text-xs font-semibold uppercase tracking-wider text-ink-soft">From</span>
          <input type="date" name="from" defaultValue={window.range === "custom" ? (window.from ?? "") : ""} className={inputClass} />
        </label>
        <label className="block">
          <span className="block text-xs font-semibold uppercase tracking-wider text-ink-soft">To</span>
          <input type="date" name="to" defaultValue={window.range === "custom" ? (window.to ?? "") : ""} className={inputClass} />
        </label>
        <label className="block">
          <span className="block text-xs font-semibold uppercase tracking-wider text-ink-soft">Source</span>
          <select name="source" defaultValue={filters.source ?? ""} className={inputClass}>
            <option value="">All sources</option>
            {options.sources.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="block text-xs font-semibold uppercase tracking-wider text-ink-soft">Service</span>
          <select name="service" defaultValue={filters.service ?? ""} className={inputClass}>
            <option value="">All services</option>
            {options.services.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="block text-xs font-semibold uppercase tracking-wider text-ink-soft">Photographer</span>
          <select name="assigned" defaultValue={filters.assigned ?? ""} className={inputClass}>
            <option value="">Everyone</option>
            {options.people.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="block text-xs font-semibold uppercase tracking-wider text-ink-soft">Status</span>
          <select name="status" defaultValue={filters.status} className={inputClass}>
            <option value="active">Active (not cancelled)</option>
            <option value="all">All, cancelled too</option>
            {BOOKING_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]} only
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="block text-xs font-semibold uppercase tracking-wider text-ink-soft">Photos</span>
          <select name="photos" defaultValue={filters.photos ?? ""} className={inputClass}>
            <option value="">Any</option>
            {PHOTO_STATUSES.map((p) => (
              <option key={p} value={p}>
                {PHOTO_LABELS[p]}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="block text-xs font-semibold uppercase tracking-wider text-ink-soft">Customer or booking</span>
          <input name="q" defaultValue={filters.q ?? ""} placeholder="Name or EE-0001" className={inputClass} autoComplete="off" />
        </label>
        <div className="flex flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-4">
          <button type="submit" className={buttonClass}>
            Show
          </button>
          <Link href="/register" className={buttonQuietClass}>
            Clear
          </Link>
          <span className="text-xs text-ink-soft">For one day, put the same date in From and To.</span>
        </div>
      </form>

      <dl className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-xl border border-black/10 bg-white px-3 py-2">
            <dt className="text-xs font-semibold uppercase tracking-wider text-ink-soft">{t.label}</dt>
            <dd className="tabular text-xl font-bold text-ink">{t.value}</dd>
          </div>
        ))}
      </dl>
      {totals.cancelled > 0 ? <p className="mb-3 text-xs text-ink-soft">{totals.cancelled} cancelled, listed below but not counted above.</p> : null}
      {truncated ? (
        <p className="mb-3 rounded-lg bg-gold/15 px-3 py-2 text-sm text-ink">Showing the first 500 matches. Narrow the dates or search to see the rest.</p>
      ) : null}

      {rows.length === 0 ? (
        <Empty>{filtered || window.range !== "all" ? "No booking matches these filters. Try “All dates” or Clear." : "No bookings yet."}</Empty>
      ) : (
        <>
          {/* Phones and narrow screens: one card per booking. */}
          <ul className="grid gap-2 md:hidden" aria-label="Bookings">
            {rows.map((r) => (
              <li key={r.id} className={`rounded-xl border border-black/10 bg-white px-4 py-3 shadow-sm ${r.status === "cancelled" ? "opacity-70" : ""}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link href={`/bookings/${r.ref}`} className="font-bold text-gold-dark underline">
                    {r.ref}
                  </Link>
                  <StatusBadge status={r.status} />
                </div>
                <p className="font-semibold text-ink">{r.customer_name}</p>
                <p className="text-sm text-ink-soft">{dateSpan(r.first_date, r.last_date, formatDate)}</p>
                <p className="text-sm text-ink-soft">
                  {[r.service_type, r.source, `${r.guests} ${r.guests === 1 ? "guest" : "guests"}`].filter(Boolean).join(" · ")}
                </p>
                <p className="text-sm text-ink-soft">Photographer: {r.assigned ?? "not assigned"}</p>
                <p className="tabular text-sm text-ink-soft">
                  Camels {r.camels} · Horses {r.horses} · Running {r.running_horses}
                </p>
                <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                  <PhotoBadge status={r.photo_status} />
                  <PhotoToggle row={r} returnTo={returnTo} canEdit={canMark} />
                </div>
              </li>
            ))}
          </ul>

          {/* Wider screens: the table. */}
          <div className="hidden overflow-x-auto rounded-xl border border-black/10 bg-white md:block">
            <table className="w-full text-left text-sm">
              <thead className="bg-black/5 text-xs uppercase tracking-wider text-ink-soft">
                <tr>
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2">Customer</th>
                  <th className="px-3 py-2">Source</th>
                  <th className="px-3 py-2">Service</th>
                  <th className="px-3 py-2">Photographer</th>
                  <th className="px-3 py-2 text-right">Guests</th>
                  <th className="px-3 py-2 text-right">Camels</th>
                  <th className="px-3 py-2 text-right">Horses</th>
                  <th className="px-3 py-2 text-right">Running</th>
                  <th className="px-3 py-2">Photos</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className={`border-t border-black/5 align-top ${r.status === "cancelled" ? "opacity-70" : ""}`}>
                    <td className="whitespace-nowrap px-3 py-2">{dateSpan(r.first_date, r.last_date, formatDate)}</td>
                    <td className="px-3 py-2">
                      <p className="font-semibold text-ink">{r.customer_name}</p>
                      <p className="flex flex-wrap items-center gap-2">
                        <Link href={`/bookings/${r.ref}`} className="text-xs font-bold text-gold-dark underline">
                          {r.ref}
                        </Link>
                        {r.status !== "confirmed" ? <StatusBadge status={r.status} /> : null}
                      </p>
                    </td>
                    <td className="px-3 py-2">{r.source ?? "—"}</td>
                    <td className="px-3 py-2">{r.service_type ?? "—"}</td>
                    <td className="px-3 py-2">{r.assigned ?? "—"}</td>
                    <td className="tabular px-3 py-2 text-right">{r.guests}</td>
                    <td className="tabular px-3 py-2 text-right">{r.camels}</td>
                    <td className="tabular px-3 py-2 text-right">{r.horses}</td>
                    <td className="tabular px-3 py-2 text-right">{r.running_horses}</td>
                    <td className="px-3 py-2">
                      <div className="flex flex-col items-start gap-1">
                        <PhotoBadge status={r.photo_status} />
                        <PhotoToggle row={r} returnTo={returnTo} canEdit={canMark} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
