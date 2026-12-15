import { redirect } from "next/navigation";
import type { Metadata } from "next";
import Link from "next/link";
import { RecentChangeList } from "@/components/ChangeList";
import { TasksDueCard } from "@/components/TasksDueCard";
import { DayForm } from "@/components/DayForm";
import { DayItems } from "@/components/DayItems";
import { Card, Empty, Flash, PageHeader, StatusBadge, buttonClass, buttonQuietClass } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { addDays, formatDate, formatTime, isIsoDate, todayInCairo } from "@/lib/dates";
import { RECENT_HOURS, worthTellingOperations } from "@/lib/history";
import { formatUsd } from "@/lib/money";
import { getOpsDay, nameSuggestions, recentBookingChanges } from "@/lib/queries";
import { canEditDays, canEditOps, canSeeBookings, taskDepartmentsFor } from "@/lib/roles";
import { PHOTO_JOB_LABELS, overdueRows } from "@/lib/photos";
import { photoQueueSafe } from "@/lib/photo-queries";
import { groupByDay } from "@/lib/itinerary";
import { itemsForDays, listSuppliersSafe } from "@/lib/itinerary-queries";
import { tasksDueSafe } from "@/lib/task-queries";
import { completeDayAction, reopenDayAction } from "../bookings/actions";

export const metadata: Metadata = { title: "Today" };

export default async function OpsPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; ok?: string; error?: string }>;
}) {
  const { supabase, staff } = await requireStaff();
  if (!canSeeBookings(staff.role)) redirect("/home");
  const { date: rawDate, ok, error } = await searchParams;
  const today = todayInCairo();
  const date = isIsoDate(rawDate) ? rawDate : today;
  const [rows, names, recent, dueTasks, photoRows] = await Promise.all([getOpsDay(supabase, date), nameSuggestions(supabase), recentBookingChanges(supabase), tasksDueSafe(supabase, taskDepartmentsFor(staff.role, staff.department), today), photoQueueSafe(supabase)]);
  const latePhotos = overdueRows(photoRows);
  // The activities of today's days, and the supplier directory they pick from.
  const [dayItems, suppliers] = await Promise.all([itemsForDays(supabase, rows.map((r) => r.id)).catch(() => []), listSuppliersSafe(supabase)]);
  const itemsByDay = groupByDay(dayItems);
  // Only what someone else changed on a booking still to be delivered.
  const changes = recent.filter((c) => worthTellingOperations(c, today, staff.name));
  const guests = rows.reduce((n, r) => n + r.booking.guests, 0);
  const here = `/ops?date=${date}`;
  const editOps = canEditOps(staff.role);

  return (
    <>
      <PageHeader
        title={date === today ? "Today" : formatDate(date)}
        subtitle={`${date === today ? `${formatDate(date)} · ` : ""}${rows.length} ${rows.length === 1 ? "service" : "services"} · ${guests} ${guests === 1 ? "guest" : "guests"}`}
      >
        <Link href={`/ops?date=${addDays(date, -1)}`} className={buttonQuietClass} aria-label="Previous day">
          ←
        </Link>
        {date !== today ? (
          <Link href="/ops" className={buttonQuietClass}>
            Today
          </Link>
        ) : null}
        <Link href={`/ops?date=${addDays(date, 1)}`} className={buttonQuietClass} aria-label="Next day">
          →
        </Link>
        <form className="flex gap-2">
          <input type="date" name="date" defaultValue={date} aria-label="Jump to date" className="min-h-11 rounded-lg border border-line-strong bg-sand px-2 text-sm" />
          <button type="submit" className={buttonClass}>
            Go
          </button>
        </form>
      </PageHeader>
      <Flash error={error} ok={ok} />
      <TasksDueCard tasks={dueTasks} today={today} showDepartment={taskDepartmentsFor(staff.role, staff.department).length > 1} />
      {latePhotos.length > 0 ? (
        <Card title={`Photos not delivered (${latePhotos.length})`} className="mb-4">
          <p className="mb-2 text-xs text-ink-soft">The service has passed and the photos are not marked Delivered yet.</p>
          <ul className="space-y-1 text-sm" data-testid="ops-late-photos">
            {latePhotos.slice(0, 10).map((r) => (
              <li key={r.job_id}>
                <Link href={`/bookings/${r.ref}`} className="font-semibold underline">
                  {r.ref}
                </Link>{" "}
                {r.first_name} · {PHOTO_JOB_LABELS[r.status]}
              </li>
            ))}
          </ul>
          <Link href="/photos" className="mt-2 inline-block text-sm font-semibold text-gold-dark underline">
            Open the photo list
          </Link>
        </Card>
      ) : null}
      <p className="mb-4 text-xs text-ink-soft">Shows confirmed bookings only. A booking with no deposit yet stays out of this list until it is marked Confirmed.</p>

      {changes.length > 0 ? (
        <Card title={`Recent changes, last ${RECENT_HOURS} hours (${changes.length})`} className="mb-4">
          <details open={changes.length <= 5}>
            <summary className="mb-2 cursor-pointer text-xs text-ink-soft">Changes by others on confirmed bookings that are still to be delivered</summary>
            <RecentChangeList changes={changes.slice(0, 30)} />
          </details>
        </Card>
      ) : null}

      {rows.length === 0 ? (
        <Empty>Nothing scheduled for this day.</Empty>
      ) : (
        <ul className="space-y-4">
          {rows.map((r) => {
            const time = formatTime(r.pickup_time);
            const needsWork = !r.assigned_to?.trim() || !time;
            return (
              <li key={r.id} className={`rounded-xl border bg-sand shadow-sm ${needsWork && r.booking.status === "confirmed" ? "border-gold-dark" : "border-line"}`}>
                <div className="px-4 py-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className={`text-2xl font-bold tabular ${time ? "text-ink" : "text-gold-dark"}`}>{time ?? "Time TBC"}</p>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={r.booking.status} />
                      <Link href={`/bookings/${r.booking.ref}`} className="text-sm font-bold text-gold-dark underline">
                        {r.booking.ref}
                      </Link>
                    </div>
                  </div>
                  <p className="mt-1 text-lg font-semibold text-ink">
                    {r.client.name}
                    <span className="ml-2 text-sm font-normal text-ink-soft">
                      {r.booking.guests} {r.booking.guests === 1 ? "guest" : "guests"}
                      {r.booking.service_type ? ` · ${r.booking.service_type}` : ""}
                    </span>
                  </p>
                  {r.client.phone ? (
                    <a href={`tel:${r.client.phone.replace(/[^\d+]/g, "")}`} className="inline-flex min-h-11 items-center text-sm font-semibold text-gold-dark underline tabular">
                      {r.client.phone}
                    </a>
                  ) : null}

                  <dl className="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
                    <Row label="Pickup" value={r.pickup_location} />
                    <Row label="Where" value={r.location} />
                    <Row label="Assigned" value={r.assigned_to} missing="Nobody yet" />
                    <Row label="Driver" value={r.driver} />
                    <Row label="Guide" value={r.guide} />
                    {r.booking.balance_cents > 0 ? <Row label="To collect" value={formatUsd(r.booking.balance_cents)} /> : null}
                  </dl>
                  {r.itinerary ? <p className="mt-2 whitespace-pre-line text-sm text-ink">{r.itinerary}</p> : null}
                  {r.notes ? <p className="mt-2 whitespace-pre-line rounded-lg bg-wash px-3 py-2 text-sm">{r.notes}</p> : null}
                  {r.client.special_requests ? (
                    <p className="mt-2 rounded-lg bg-gold/15 px-3 py-2 text-sm">
                      <strong>Special requests:</strong> {r.client.special_requests}
                    </p>
                  ) : null}
                  {r.booking.ops_notes ? (
                    <p className="mt-2 whitespace-pre-line rounded-lg bg-nile/10 px-3 py-2 text-sm">
                      <strong>Crew notes:</strong> {r.booking.ops_notes}
                    </p>
                  ) : null}
                  {r.booking.notes ? <p className="mt-2 whitespace-pre-line text-sm text-ink-soft">{r.booking.notes}</p> : null}
                </div>

                <div className="border-t border-line-soft px-4 py-3">
                  <DayItems bookingRef={r.booking.ref} dayId={r.id} items={itemsByDay.get(r.id) ?? []} suppliers={suppliers} returnTo={here} canEdit={editOps} />
                </div>
                {editOps ? (
                  <details className="border-t border-line-soft">
                    <summary className="flex min-h-11 cursor-pointer items-center px-4 text-sm font-semibold text-gold-dark">Edit this day</summary>
                    <div className="px-4 pb-4">
                      <DayForm bookingRef={r.booking.ref} day={r} names={names} returnTo={here} canEdit canEditDate={canEditDays(staff.role)} />
                    </div>
                  </details>
                ) : null}
                {r.completed_at ? (
                  <div className="border-t border-line-soft px-4 py-3 text-sm" data-testid="day-done">
                    <p className="font-semibold text-nile">
                      Completed {formatDate(todayInCairo(new Date(r.completed_at)))}
                      {r.completed_by_name ? ` by ${r.completed_by_name}` : ""}
                    </p>
                    {staff.role === "admin" ? (
                      <form action={reopenDayAction.bind(null, r.id, r.booking.ref)} className="mt-2 flex flex-wrap items-end gap-2">
                        <input type="hidden" name="returnTo" value={here} />
                        <label className="text-xs font-semibold text-ink-soft">
                          Reason to reopen
                          <input name="reason" required className="mt-1 block min-h-11 rounded-lg border border-line-mid px-3 text-sm" />
                        </label>
                        <button type="submit" className={buttonQuietClass}>
                          Reopen this day
                        </button>
                      </form>
                    ) : null}
                  </div>
                ) : editOps && r.booking.status === "confirmed" && r.service_date <= today ? (
                  <form action={completeDayAction.bind(null, r.id, r.booking.ref)} className="border-t border-line-soft px-4 py-3">
                    <input type="hidden" name="returnTo" value={here} />
                    <button type="submit" className={buttonQuietClass} data-testid="complete-day">
                      Mark this day completed
                    </button>
                  </form>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

function Row({ label, value, missing }: { label: string; value: string | null | undefined; missing?: string }) {
  if (!value && !missing) return null;
  return (
    <div className="flex gap-2">
      <dt className="w-20 shrink-0 text-xs font-semibold uppercase tracking-wider text-ink-soft">{label}</dt>
      <dd className={value ? "text-ink" : "font-semibold text-gold-dark"}>{value ?? missing}</dd>
    </div>
  );
}
