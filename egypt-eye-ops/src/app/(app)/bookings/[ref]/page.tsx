import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChangeList } from "@/components/ChangeList";
import { CostsCard } from "@/components/CostsCard";
import { CreatedBy } from "@/components/CreatedBy";
import { DayForm } from "@/components/DayForm";
import { DayItems } from "@/components/DayItems";
import { DriveLink, PhotoJobForm } from "@/components/PhotoJobForm";
import {
  Card,
  Datalist,
  Field,
  Flash,
  PageHeader,
  ReadOnlyNote,
  SelectField,
  StatusBadge,
  TextArea,
  buttonClass,
  buttonDangerClass,
  buttonQuietClass,
  inputClass,
} from "@/components/ui";
import { DEPOSIT_HINT, depositNotConfirmed } from "@/lib/attention";
import { requireStaff } from "@/lib/auth";
import { WaitingPanel } from "@/components/WaitingPanel";
import { canOpenLinked } from "@/lib/messages";
import { messagePeople } from "@/lib/message-queries";
import { marksFor } from "@/lib/waiting-queries";
import { canMarkWaiting, canSeeWaiting, isLiveRecord } from "@/lib/waiting";
import { latestQuote, quoteGap, type CostLine, type Quote } from "@/lib/costs";
import { costsForBooking, quotesForLead } from "@/lib/cost-queries";
import { formatDate, formatTime, todayInCairo } from "@/lib/dates";
import { formatStamp } from "@/lib/history";
import { PHOTO_JOB_LABELS } from "@/lib/photos";
import { groupByDay } from "@/lib/itinerary";
import { itemsForBooking, listSuppliersSafe } from "@/lib/itinerary-queries";
import { photoJobForBooking } from "@/lib/photo-queries";
import { formatUsd, usdInputValue } from "@/lib/money";
import { ANIMAL_FIELDS, BOOKING_STATUSES, MAX_ANIMALS, PHOTO_LABELS, PHOTO_STATUSES, SOURCE_SUGGESTIONS, STATUS_HINTS, STATUS_LABELS } from "@/lib/options";
import { bookingChanges, getBookingByRef, leadForBooking, nameSuggestions } from "@/lib/queries";
import { canEditBookings, canEditDays, canEditOps, canMakeCustomerItinerary, canMakeOperationsSheet, canManagePhotos, canReadPhotoJobs, canSeeBookings, canSeeCosts, canSeeCustomers, canSeeQuotes } from "@/lib/roles";
import {
  addDayAction,
  removeDayAction,
  setStatusAction,
  completeDayAction,
  updateBookingAction,
  updateRegisterDetailsAction,
  updateOpsNotesAction,
} from "../actions";

export const metadata: Metadata = { title: "Booking" };

export default async function BookingPage({
  params,
  searchParams,
}: {
  params: Promise<{ ref: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { supabase, staff } = await requireStaff();
  if (!canSeeBookings(staff.role)) redirect("/home");
  const { ref } = await params;
  const { ok, error } = await searchParams;

  const found = await getBookingByRef(supabase, ref);
  if (!found) notFound();
  const { booking, client, days } = found;
  const [names, fromLead, changes, photoJob, items, suppliers] = await Promise.all([
    nameSuggestions(supabase),
    // Operations cannot read the follow-up list, so for them this is simply null.
    leadForBooking(supabase, booking.id),
    // The database leaves out the money rows for Operations.
    bookingChanges(supabase, booking.id),
    // A failed read here must not stop the booking page from opening.
    canReadPhotoJobs(staff.role) ? photoJobForBooking(supabase, booking.id).catch(() => null) : Promise.resolve(null),
    // Activities and the supplier directory: a failed read must not stop the page either.
    itemsForBooking(supabase, booking.id).catch(() => []),
    listSuppliersSafe(supabase),
  ]);
  const itemsByDay = groupByDay(items);
  // Costs and quotes: each read is the person's own, so the database already limits the lines to
  // what their role may see. A failed read must not stop the booking page from opening.
  const costLines: CostLine[] = canSeeCosts(staff.role) ? await costsForBooking(supabase, booking.id).catch(() => []) : [];
  const quotes: Quote[] = canSeeQuotes(staff.role) && fromLead ? await quotesForLead(supabase, fromLead.id).catch(() => []) : [];
  const lastQuote = latestQuote(quotes);
  const gap = quoteGap(quotes, booking.total_cents);
  // Who the booking is waiting on: a failed read must not stop the booking page from opening.
  const waitingOn = canSeeWaiting(staff.role, "booking")
    ? await Promise.all([marksFor(supabase, "booking", booking.id), messagePeople(supabase)])
    : null;
  const stamps = (
    [
      ["Created", booking.created_at],
      ["Quoted", booking.quoted_at],
      ["Confirmed", booking.confirmed_at],
      ["Completed", booking.completed_at],
      ["Cancelled", booking.cancelled_at],
    ] as const
  ).filter(([, at]) => at);

  const editBooking = canEditBookings(staff.role);
  const editOps = canEditOps(staff.role);
  const editDays = canEditDays(staff.role);
  const here = `/bookings/${booking.ref}`;
  const cancelled = booking.status === "cancelled";

  return (
    <>
      <PageHeader title={booking.ref} subtitle={`${booking.service_type ?? "Booking"} · ${booking.guests} ${booking.guests === 1 ? "guest" : "guests"}`}>
        <StatusBadge status={booking.status} />
        <Link href="/bookings" className="text-sm font-semibold text-gold-dark underline">
          ← All bookings
        </Link>
        {/* Real downloads, checked again on the server for the role (and, for the customer one, by the database). */}
        {canMakeCustomerItinerary(staff.role) && !cancelled ? (
          <a href={`${here}/pdf/customer`} target="_blank" rel="noopener noreferrer" data-testid="pdf-customer" className="text-sm font-semibold text-gold-dark underline">
            Customer itinerary (PDF)
          </a>
        ) : null}
        {canMakeOperationsSheet(staff.role) ? (
          <a href={`${here}/pdf/internal`} target="_blank" rel="noopener noreferrer" data-testid="pdf-internal" className="text-sm font-semibold text-gold-dark underline">
            Operations sheet (PDF, staff only)
          </a>
        ) : null}
        {canOpenLinked(staff.role, "booking") ? (
          <Link href={`/messages?kind=booking&link=${booking.id}`} data-testid="message-about" className="text-sm font-semibold text-gold-dark underline">
            Message someone about this
          </Link>
        ) : null}
      </PageHeader>
      <Flash error={error} ok={ok} />
      <CreatedBy name={booking.created_by_name} at={booking.created_at} className="-mt-2 mb-4" />

      {canEditBookings(staff.role) && depositNotConfirmed(booking) ? (
        <p role="status" data-testid="deposit-hint" className="mb-4 rounded-lg border border-gold-dark/40 bg-gold/15 px-4 py-3 text-sm text-ink">
          {DEPOSIT_HINT}
        </p>
      ) : null}

      {fromLead ? (
        <p className="mb-4 text-sm text-ink-soft">
          From the follow-up list:{" "}
          <Link className="font-semibold text-gold-dark underline" href={`/followups/${fromLead.id}`}>
            {fromLead.name}
          </Link>
        </p>
      ) : null}

      {cancelled ? (
        <p className="mb-4 rounded-lg border border-terracotta/40 bg-terracotta/10 px-4 py-3 text-sm text-terracotta">
          <strong>Cancelled.</strong> {booking.cancellation_reason}
        </p>
      ) : null}

      {waitingOn && (waitingOn[0].rows.length > 0 || canMarkWaiting(staff.role, "booking")) ? (
        <WaitingPanel
          kind="booking"
          recordId={booking.id}
          returnTo={here}
          rows={waitingOn[0].rows}
          failed={waitingOn[0].failed}
          canWrite={canMarkWaiting(staff.role, "booking") && isLiveRecord("booking", booking.status)}
          finished={!isLiveRecord("booking", booking.status)}
          people={waitingOn[1].people}
          me={{ userId: staff.userId, name: staff.name }}
        />
      ) : null}

      <div className="grid gap-4 lg:grid-cols-5">
        <div className="space-y-4 lg:col-span-3">
          <Card title="Client">
            <p className="text-lg font-semibold text-ink">
              {canSeeCustomers(staff.role) ? (
                <Link href={`/customers/${client.id}`} className="underline decoration-gold-dark/50 hover:decoration-gold-dark">
                  {client.name}
                </Link>
              ) : (
                client.name
              )}
            </p>
            {client.phone ? (
              <p className="text-sm">
                <a href={`tel:${client.phone.replace(/[^\d+]/g, "")}`} className="font-semibold text-gold-dark underline tabular">
                  {client.phone}
                </a>
              </p>
            ) : (
              <p className="text-sm text-ink-soft">No phone saved.</p>
            )}
            {client.email ? <p className="text-sm text-ink-soft">{client.email}</p> : null}
            {client.special_requests ? (
              <p className="mt-3 rounded-lg bg-gold/15 px-3 py-2 text-sm text-ink">
                <strong>Special requests:</strong> {client.special_requests}
              </p>
            ) : null}
            {client.preferences ? (
              <p className="mt-2 text-sm text-ink-soft">
                <strong>Preferences:</strong> {client.preferences}
              </p>
            ) : null}
          </Card>

          <Card title={`Days (${days.length})`}>
            <ul className="space-y-3">
              {days.map((d) => (
                <li key={d.id} className="rounded-lg border border-black/10">
                  <details open={days.length === 1}>
                    <summary className="flex min-h-11 cursor-pointer flex-wrap items-center justify-between gap-2 px-3 py-2">
                      <span className="font-semibold text-ink">
                        {formatDate(d.service_date)}
                        {d.completed_at ? <span className="ml-2 rounded-full bg-nile/10 px-2 py-0.5 text-xs font-semibold text-nile">Completed</span> : null}
                      </span>
                      <span className="text-sm text-ink-soft">
                        {formatTime(d.pickup_time) ?? "Time TBC"} · {d.assigned_to ?? "Unassigned"}
                      </span>
                    </summary>
                    <div className="space-y-3 border-t border-black/5 px-3 py-3">
                      <DayItems bookingRef={booking.ref} dayId={d.id} items={itemsByDay.get(d.id) ?? []} suppliers={suppliers} returnTo={here} canEdit={editOps} />
                      <DayForm bookingRef={booking.ref} day={d} names={names} returnTo={here} canEdit={editOps} canEditDate={editDays} />
                      {!d.completed_at && editOps && booking.status === "confirmed" && d.service_date <= todayInCairo() ? (
                        <form action={completeDayAction.bind(null, d.id, booking.ref)}>
                          <input type="hidden" name="returnTo" value={here} />
                          <button type="submit" className={buttonQuietClass} data-testid="complete-day">
                            Mark this day completed
                          </button>
                        </form>
                      ) : null}
                      {editDays && days.length > 1 && !d.completed_at ? (
                        <form action={removeDayAction.bind(null, booking.ref, d.id)}>
                          <button type="submit" className={buttonDangerClass}>
                            Remove this day
                          </button>
                        </form>
                      ) : null}
                    </div>
                  </details>
                </li>
              ))}
            </ul>
            {editDays ? (
              <form action={addDayAction.bind(null, booking.ref, booking.id)} className="mt-4 flex flex-wrap items-end gap-2 border-t border-black/5 pt-4">
                <Field label="Add another day" name="service_date" type="date" required className="w-44" />
                <Field label="Where" name="location" className="w-52" autoComplete="off" />
                <button type="submit" className={buttonQuietClass}>
                  Add day
                </button>
              </form>
            ) : null}
          </Card>

          <Card title={`History (${changes.length})`}>
            <ChangeList changes={changes} testId="booking-history" />
          </Card>
        </div>

        <div className="space-y-4 lg:col-span-2">
          <Card title="Status">
            <p className="mb-3 text-sm text-ink-soft">{STATUS_HINTS[booking.status]}</p>
            <ul className="mb-3 space-y-0.5 text-xs text-ink-soft" data-testid="status-dates">
              {stamps.map(([label, at]) => (
                <li key={label}>
                  {label}: <span className="tabular">{formatStamp(at)}</span>
                </li>
              ))}
            </ul>
            {staff.role === "operations" ? (
              booking.status === "confirmed" ? (
                <form action={setStatusAction.bind(null, booking.ref)}>
                  <input type="hidden" name="status" value="completed" />
                  <button type="submit" className={buttonClass}>
                    Mark completed
                  </button>
                </form>
              ) : booking.status === "completed" ? (
                <form action={setStatusAction.bind(null, booking.ref)}>
                  <input type="hidden" name="status" value="confirmed" />
                  <button type="submit" className={buttonQuietClass}>
                    Re-open as confirmed
                  </button>
                </form>
              ) : (
                <ReadOnlyNote>Only reservations can change this status.</ReadOnlyNote>
              )
            ) : (
              <form action={setStatusAction.bind(null, booking.ref)} className="space-y-3">
                <label className="block">
                  <span className="block text-xs font-semibold uppercase tracking-wider text-ink-soft">Change status to</span>
                  <select name="status" defaultValue={booking.status} className={inputClass}>
                    {BOOKING_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {STATUS_LABELS[s]}
                      </option>
                    ))}
                  </select>
                </label>
                <Field label="Reason (required to cancel)" name="reason" autoComplete="off" />
                <button type="submit" className={buttonClass}>
                  Update status
                </button>
              </form>
            )}
          </Card>

          <Card title="Money & details">
            <form action={updateBookingAction.bind(null, booking.ref)} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Service" name="service_type" defaultValue={booking.service_type} disabled={!editBooking} autoComplete="off" />
                <Field label="Guests" name="guests" type="number" inputMode="numeric" min={1} step={1} defaultValue={booking.guests} disabled={!editBooking} required />
                <Field label="Total (USD)" name="total" inputMode="decimal" defaultValue={usdInputValue(booking.total_cents)} disabled={!editBooking} />
                <Field label="Deposit (USD)" name="deposit" inputMode="decimal" defaultValue={usdInputValue(booking.deposit_cents)} disabled={!editBooking} />
              </div>
              <p className="text-sm">
                Balance still to collect: <strong className="tabular">{formatUsd(booking.balance_cents)}</strong>
              </p>
              {lastQuote ? (
                <p className="text-sm" data-testid="quote-vs-agreed">
                  Last quoted: <strong className="tabular">{formatUsd(lastQuote.amount_cents)}</strong> (quote {lastQuote.version})
                  {gap !== null && gap !== 0 ? (
                    <span className="text-ink-soft">
                      {" "}
                      · agreed price is {formatUsd(Math.abs(gap))} {gap < 0 ? "below" : "above"} the last quote
                    </span>
                  ) : gap === 0 ? (
                    <span className="text-ink-soft"> · same as the agreed price</span>
                  ) : null}
                </p>
              ) : null}
              <Field label="Itinerary link" name="itinerary_url" type="url" inputMode="url" defaultValue={booking.itinerary_url} disabled={!editBooking} />
              {booking.itinerary_url ? (
                <a href={booking.itinerary_url} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-gold-dark underline">
                  Open the itinerary ↗
                </a>
              ) : null}
              <TextArea label="Booking notes" name="notes" defaultValue={booking.notes} disabled={!editBooking} />
              {editBooking ? (
                <button type="submit" className={buttonClass}>
                  Save details
                </button>
              ) : (
                <ReadOnlyNote>Only reservations and admins can change details and money.</ReadOnlyNote>
              )}
            </form>
          </Card>

          {canSeeCosts(staff.role) ? (
            <CostsCard bookingRef={booking.ref} role={staff.role} lines={costLines} sellingCents={booking.total_cents} suppliers={suppliers} items={items} returnTo={here} />
          ) : null}

          {photoJob ? (
            <Card title="Photo delivery">
              <div data-testid="booking-photo-job" data-status={photoJob.status}>
                <p className="text-sm">
                  <span className="rounded bg-black/5 px-2 py-0.5 text-xs font-semibold text-ink">{PHOTO_JOB_LABELS[photoJob.status]}</span>
                </p>
                <div className="mt-1">
                  <DriveLink href={photoJob.drive_link} />
                </div>
                {canManagePhotos(staff.role) ? (
                  <PhotoJobForm id={photoJob.id} status={photoJob.status} driveLink={photoJob.drive_link} notes={photoJob.notes} isEditor={false} returnTo={here} />
                ) : photoJob.notes ? (
                  <p className="mt-1 whitespace-pre-line text-sm text-ink-soft">{photoJob.notes}</p>
                ) : null}
                <p className="mt-2 text-xs text-ink-soft">
                  {photoJob.editing_started_at ? `Editing started ${formatStamp(photoJob.editing_started_at)}. ` : ""}
                  {photoJob.completed_at ? `Ready for review ${formatStamp(photoJob.completed_at)}. ` : ""}
                  {photoJob.delivered_at ? `Delivered ${formatStamp(photoJob.delivered_at)}.` : ""}
                </p>
              </div>
            </Card>
          ) : null}
          <Card title="Register details">
            <form action={updateRegisterDetailsAction.bind(null, booking.ref)} className="space-y-3">
              <Field
                label="Source"
                name="source"
                list="sources"
                defaultValue={booking.source}
                disabled={!editBooking}
                autoComplete="off"
                maxLength={80}
                hint={booking.source ? undefined : client.source ? `Blank: the register uses the client's source (${client.source}).` : undefined}
              />
              <Datalist id="sources" options={SOURCE_SUGGESTIONS} />
              <SelectField
                label="Photos"
                name="photo_status"
                defaultValue={booking.photo_status}
                disabled={!editOps}
                options={PHOTO_STATUSES.map((p) => ({ value: p, label: PHOTO_LABELS[p] }))}
              />
              <div className="grid grid-cols-3 gap-3">
                {ANIMAL_FIELDS.map((f) => (
                  <Field
                    key={f.key}
                    label={f.label}
                    name={f.key}
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={MAX_ANIMALS}
                    step={1}
                    defaultValue={booking[f.key]}
                    disabled={!editOps}
                  />
                ))}
              </div>
              <p className="text-xs text-ink-soft">Camels, horses and running horses are the ones booked from outside suppliers.</p>
              {editOps ? (
                <button type="submit" className={buttonClass}>
                  Save register details
                </button>
              ) : null}
            </form>
          </Card>

          <Card title="Operations notes">
            <form action={updateOpsNotesAction.bind(null, booking.ref)} className="space-y-3">
              <TextArea label="For the crew" name="ops_notes" defaultValue={booking.ops_notes} disabled={!editOps} rows={4} hint="Seen on the Today view." />
              {editOps ? (
                <button type="submit" className={buttonClass}>
                  Save notes
                </button>
              ) : null}
            </form>
          </Card>
        </div>
      </div>
    </>
  );
}
