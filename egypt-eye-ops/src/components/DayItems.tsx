import Link from "next/link";
import { Field, TextArea, buttonClass, buttonDangerClass, buttonQuietClass, inputClass } from "@/components/ui";
import {
  ITEM_SLOTS,
  ITEM_STATUSES,
  ITEM_STATUS_LABELS,
  itemSupplierNames,
  sortItems,
  suppliersForSlot,
  timeOrNull,
  type DayItem,
  type Supplier,
} from "@/lib/itinerary";
import { addItemAction, removeItemAction, saveItemAction } from "@/app/(app)/bookings/itinerary-actions";

/**
 * The activities of one service day: a stacked list on a phone, one quick
 * "add" row (a name and an optional time), and a form per activity for the
 * rest. Used on the booking page and on the Today view.
 */
export function DayItems({
  bookingRef,
  dayId,
  items,
  suppliers,
  returnTo,
  canEdit,
}: {
  bookingRef: string;
  dayId: string;
  items: DayItem[];
  suppliers: Supplier[];
  returnTo: string;
  canEdit: boolean;
}) {
  const byId = new Map(suppliers.map((s) => [s.id, s]));
  const sorted = sortItems(items);
  return (
    <section aria-label="Activities" data-testid="day-items" data-day={dayId} className="rounded-lg bg-black/[0.03] p-3">
      <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-soft">Activities ({items.length})</h4>
      {sorted.length === 0 ? <p className="mt-1 text-sm text-ink-soft">No activities yet.</p> : null}
      <ul className="mt-2 space-y-2">
        {sorted.map((item) => {
          const names = itemSupplierNames(item, byId);
          const time = timeOrNull(item.start_time);
          return (
            <li key={item.id} className="rounded-lg border border-black/10 bg-white" data-testid="day-item" data-status={item.status}>
              <details>
                <summary className="flex min-h-11 cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
                  {time ? <span className="tabular text-sm font-semibold text-ink">{time}</span> : null}
                  <span className={`font-semibold text-ink ${item.status === "cancelled" ? "line-through opacity-60" : ""}`}>{item.title}</span>
                  <span className="rounded bg-black/5 px-2 py-0.5 text-xs font-semibold text-ink">{ITEM_STATUS_LABELS[item.status]}</span>
                  {names.length > 0 ? (
                    <span className="w-full text-xs text-ink-soft">
                      {names.map((n) => `${n.label}: ${n.name}${n.archived ? " (archived)" : ""}`).join(" · ")}
                    </span>
                  ) : null}
                </summary>
                <div className="space-y-3 border-t border-black/5 px-3 py-3">
                  {names.some((n) => n.phone) ? (
                    <p className="text-sm text-ink-soft">
                      {names
                        .filter((n) => n.phone)
                        .map((n, i) => (
                          <span key={`${n.label}-${i}`} className="mr-3 inline-block">
                            {n.name}:{" "}
                            <a href={`tel:${n.phone!.replace(/[^\d+]/g, "")}`} className="font-semibold text-gold-dark underline tabular">
                              {n.phone}
                            </a>
                          </span>
                        ))}
                    </p>
                  ) : null}
                  {canEdit ? (
                    <ItemForm bookingRef={bookingRef} item={item} suppliers={suppliers} returnTo={returnTo} />
                  ) : (
                    <ItemReadOnly item={item} />
                  )}
                </div>
              </details>
            </li>
          );
        })}
      </ul>
      {canEdit ? (
        <form action={addItemAction.bind(null, bookingRef, dayId)} className="mt-3 flex flex-wrap items-end gap-2" data-testid="add-item-form">
          <input type="hidden" name="returnTo" value={returnTo} />
          <Field label="Add an activity" name="title" required maxLength={200} placeholder="Pyramids at sunrise" className="min-w-0 flex-1 basis-56" autoComplete="off" />
          <Field label="Time" name="start_time" type="time" className="w-32" />
          <button type="submit" className={buttonQuietClass}>
            Add
          </button>
        </form>
      ) : null}
    </section>
  );
}

function ItemReadOnly({ item }: { item: DayItem }) {
  const rows: [string, string | null][] = [
    ["Where", item.location],
    ["Pickup", [timeOrNull(item.pickup_time), item.pickup_location].filter(Boolean).join(" · ") || null],
    ["Description", item.description],
    ["Special instructions", item.instructions],
  ];
  return (
    <dl className="space-y-1 text-sm">
      {rows
        .filter(([, v]) => v)
        .map(([k, v]) => (
          <div key={k}>
            <dt className="inline text-xs font-semibold uppercase tracking-wider text-ink-soft">{k}: </dt>
            <dd className="inline text-ink">{v}</dd>
          </div>
        ))}
      {rows.every(([, v]) => !v) ? <p className="text-ink-soft">No more details.</p> : null}
    </dl>
  );
}

function ItemForm({ bookingRef, item, suppliers, returnTo }: { bookingRef: string; item: DayItem; suppliers: Supplier[]; returnTo: string }) {
  return (
    <>
      <form action={saveItemAction.bind(null, bookingRef, item.id)} className="space-y-3" data-testid="item-form">
        <input type="hidden" name="returnTo" value={returnTo} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Activity" name="title" defaultValue={item.title} required maxLength={200} className="sm:col-span-2" autoComplete="off" />
          <Field label="Start time" name="start_time" type="time" defaultValue={timeOrNull(item.start_time)} />
          <label className="block">
            <span className="block text-xs font-semibold uppercase tracking-wider text-ink-soft">Status</span>
            <select name="status" defaultValue={item.status} className={inputClass}>
              {ITEM_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {ITEM_STATUS_LABELS[s]}
                </option>
              ))}
            </select>
          </label>
          <Field label="Where" name="location" defaultValue={item.location} maxLength={300} autoComplete="off" />
          <Field label="Pickup time" name="pickup_time" type="time" defaultValue={timeOrNull(item.pickup_time)} />
          <Field label="Pickup location" name="pickup_location" defaultValue={item.pickup_location} maxLength={300} className="sm:col-span-2" autoComplete="off" />
          {ITEM_SLOTS.map((slot) => {
            const current = item[slot.field];
            const options = suppliersForSlot(suppliers, slot.kind, current);
            return (
              <label key={slot.field} className="block">
                <span className="block text-xs font-semibold uppercase tracking-wider text-ink-soft">{slot.label}</span>
                <select name={slot.field} defaultValue={current ?? ""} className={inputClass}>
                  <option value="">Not set</option>
                  {options.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                      {s.active ? "" : " (archived)"}
                    </option>
                  ))}
                </select>
              </label>
            );
          })}
        </div>
        <TextArea label="Description" name="description" defaultValue={item.description} rows={2} />
        <TextArea label="Special instructions" name="instructions" defaultValue={item.instructions} rows={2} />
        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" className={buttonClass}>
            Save activity
          </button>
          {suppliers.length === 0 ? (
            <span className="text-xs text-ink-soft">
              No suppliers yet. <Link href="/suppliers" className="font-semibold text-gold-dark underline">Add them in the directory</Link>.
            </span>
          ) : null}
        </div>
      </form>
      <form action={removeItemAction.bind(null, bookingRef, item.id)}>
        <input type="hidden" name="returnTo" value={returnTo} />
        <button type="submit" className={buttonDangerClass}>
          Remove this activity
        </button>
      </form>
    </>
  );
}
