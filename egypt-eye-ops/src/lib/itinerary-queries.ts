import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isUuid } from "./queries";
import type { DayItem, Supplier } from "./itinerary";

// Every read goes through the signed-in person's own database session; the
// database decides who gets rows (Marketing and the Photo Editor get none).

type Db = SupabaseClient;

const ITEM_COLUMNS =
  "id, day_id, booking_id, sort_order, title, start_time, location, pickup_time, pickup_location, description, instructions, status, guide_id, driver_id, vehicle_id, supplier_id";

/** The whole directory (archived included when asked), by name. */
export async function listSuppliers(db: Db, includeArchived = true): Promise<Supplier[]> {
  let q = db.from("ee_suppliers").select("id, name, kind, phone, notes, active").order("name", { ascending: true });
  if (!includeArchived) q = q.eq("active", true);
  const { data, error } = await q;
  if (error) throw new Error(`Could not load the suppliers: ${error.message}`);
  return (data ?? []) as Supplier[];
}

/** For a small card: a failed read must never stop the page it sits on from opening. */
export async function listSuppliersSafe(db: Db): Promise<Supplier[]> {
  try {
    return await listSuppliers(db, true);
  } catch {
    return [];
  }
}

/** Every activity of one booking (all its days). */
export async function itemsForBooking(db: Db, bookingId: string): Promise<DayItem[]> {
  if (!isUuid(bookingId)) return [];
  const { data, error } = await db.from("ee_day_items").select(ITEM_COLUMNS).eq("booking_id", bookingId);
  if (error) throw new Error(`Could not load the activities: ${error.message}`);
  return (data ?? []) as DayItem[];
}

/** Every activity on a set of days (the Today view). */
export async function itemsForDays(db: Db, dayIds: string[]): Promise<DayItem[]> {
  const ids = dayIds.filter(isUuid);
  if (ids.length === 0) return [];
  const { data, error } = await db.from("ee_day_items").select(ITEM_COLUMNS).in("day_id", ids);
  if (error) throw new Error(`Could not load the activities: ${error.message}`);
  return (data ?? []) as DayItem[];
}

export type Assignment = {
  id: string;
  title: string;
  status: DayItem["status"];
  start_time: string | null;
  service_date: string | null;
  ref: string | null;
  booking_status: string | null;
};

/** What one supplier is booked for, soonest first. Cancelled bookings and activities are left out. */
export async function assignmentsFor(db: Db, supplierId: string): Promise<Assignment[]> {
  if (!isUuid(supplierId)) return [];
  const { data, error } = await db
    .from("ee_day_items")
    .select("id, title, status, start_time, ee_booking_days(service_date), ee_bookings(ref, status)")
    .or(`guide_id.eq.${supplierId},driver_id.eq.${supplierId},vehicle_id.eq.${supplierId},supplier_id.eq.${supplierId}`)
    .neq("status", "cancelled")
    .limit(300);
  if (error) throw new Error(`Could not load what this supplier is booked for: ${error.message}`);
  type Raw = {
    id: string;
    title: string;
    status: DayItem["status"];
    start_time: string | null;
    ee_booking_days: { service_date: string } | { service_date: string }[] | null;
    ee_bookings: { ref: string; status: string } | { ref: string; status: string }[] | null;
  };
  const one = <T,>(v: T | T[] | null): T | null => (Array.isArray(v) ? (v[0] ?? null) : v);
  return ((data ?? []) as unknown as Raw[])
    .map((r) => ({
      id: r.id,
      title: r.title,
      status: r.status,
      start_time: r.start_time,
      service_date: one(r.ee_booking_days)?.service_date ?? null,
      ref: one(r.ee_bookings)?.ref ?? null,
      booking_status: one(r.ee_bookings)?.status ?? null,
    }))
    .filter((a) => a.booking_status !== "cancelled")
    .sort((a, b) => (a.service_date ?? "").localeCompare(b.service_date ?? "") || (a.start_time ?? "").localeCompare(b.start_time ?? ""));
}
