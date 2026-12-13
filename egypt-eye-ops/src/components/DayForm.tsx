import { Datalist, Field, TextArea, buttonClass } from "@/components/ui";
import { formatTime } from "@/lib/dates";
import { LOCATION_SUGGESTIONS } from "@/lib/options";
import type { Day } from "@/lib/types";
import { updateDayAction } from "@/app/(app)/bookings/actions";

type Names = { assigned: string[]; driver: string[]; guide: string[] };

/**
 * The editable details of one service day. Used on the booking page and on the
 * Today view, so the crew edits it where they are looking at it.
 */
export function DayForm({
  bookingRef,
  day,
  names,
  returnTo,
  canEdit,
  canEditDate,
}: {
  bookingRef: string;
  day: Day;
  names: Names;
  returnTo: string;
  canEdit: boolean;
  canEditDate: boolean;
}) {
  const id = day.id.slice(0, 8);
  return (
    <form action={updateDayAction.bind(null, bookingRef, day.id)} className="space-y-3">
      <input type="hidden" name="returnTo" value={returnTo} />
      <div className="grid gap-3 sm:grid-cols-2">
        {canEditDate ? <Field label="Date" name="service_date" type="date" defaultValue={day.service_date} required /> : null}
        <Field label="Pickup time" name="pickup_time" type="time" defaultValue={formatTime(day.pickup_time)} disabled={!canEdit} />
        <Field label="Pickup location" name="pickup_location" defaultValue={day.pickup_location} disabled={!canEdit} placeholder="Hotel, address or airport" autoComplete="off" />
        <Field label="Where" name="location" list={`loc-${id}`} defaultValue={day.location} disabled={!canEdit} autoComplete="off" />
        <Datalist id={`loc-${id}`} options={LOCATION_SUGGESTIONS} />
        <Field label="Assigned to" name="assigned_to" list={`as-${id}`} defaultValue={day.assigned_to} disabled={!canEdit} autoComplete="off" />
        <Datalist id={`as-${id}`} options={names.assigned} />
        <Field label="Driver" name="driver" list={`dr-${id}`} defaultValue={day.driver} disabled={!canEdit} autoComplete="off" />
        <Datalist id={`dr-${id}`} options={names.driver} />
        <Field label="Guide" name="guide" list={`gu-${id}`} defaultValue={day.guide} disabled={!canEdit} autoComplete="off" />
        <Datalist id={`gu-${id}`} options={names.guide} />
      </div>
      <TextArea label="Itinerary for the day" name="itinerary" defaultValue={day.itinerary} disabled={!canEdit} rows={3} />
      <TextArea label="Notes for the day" name="notes" defaultValue={day.notes} disabled={!canEdit} rows={2} />
      {canEdit ? (
        <button type="submit" className={buttonClass}>
          Save day
        </button>
      ) : null}
    </form>
  );
}
