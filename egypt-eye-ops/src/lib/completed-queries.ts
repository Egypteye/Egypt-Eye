import type { SupabaseClient } from "@supabase/supabase-js";
import type { CompletedRow } from "./completed";

type Db = SupabaseClient;
const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null);

type RawDay = {
  id: string;
  service_date: string;
  location: string | null;
  assigned_to: string | null;
  guide: string | null;
  driver: string | null;
  completed_at: string | null;
  completed_by_name: string | null;
  ee_bookings:
    | { ref: string; status: string; service_type: string | null; guests: number; source: string | null; photo_status: "pending" | "delivered"; camels: number; horses: number; running_horses: number; ee_clients: { name: string | null } | { name: string | null }[] | null; ee_booking_days: { id: string; completed_at: string | null }[] | null }
    | null;
};

const DAY_SELECT =
  "id, service_date, location, assigned_to, guide, driver, completed_at, completed_by_name, ee_bookings!inner(ref, status, service_type, guests, source, photo_status, camels, horses, running_horses, ee_clients(name), ee_booking_days(id, completed_at))";

function toRow(d: RawDay): CompletedRow | null {
  const b = d.ee_bookings;
  if (!b) return null;
  const siblings = b.ee_booking_days ?? [];
  const bookingDone = b.status === "completed";
  return {
    dayId: d.id,
    ref: b.ref,
    bookingStatus: b.status,
    customer: one(b.ee_clients)?.name ?? "(unknown)",
    serviceDate: d.service_date,
    serviceType: b.service_type,
    destination: d.location,
    source: b.source,
    guests: b.guests,
    people: [d.assigned_to, d.guide, d.driver].map((p) => p?.trim() ?? "").filter(Boolean),
    photoStatus: b.photo_status,
    completedAt: d.completed_at,
    completedBy: d.completed_by_name,
    bookingDone,
    daysLeft: bookingDone ? 0 : siblings.filter((s) => !s.completed_at).length,
    camels: b.camels,
    horses: b.horses,
    runningHorses: b.running_horses,
  };
}

/**
 * Every completed service day in the window, read with the person's own rights (Admin,
 * Reservations, Operations, Inspector). Two reads, merged by day: days that carry their own completion
 * stamp, and days of bookings that were completed the old way (before per-day completion).
 */
export async function loadCompleted(db: Db, from: string | null, to: string | null): Promise<{ rows: CompletedRow[]; failed: boolean; truncated: boolean }> {
  let stampedQuery = db.from("ee_booking_days").select(DAY_SELECT).not("completed_at", "is", null);
  let legacyQuery = db.from("ee_booking_days").select(DAY_SELECT).eq("ee_bookings.status", "completed");
  if (from) {
    stampedQuery = stampedQuery.gte("service_date", from);
    legacyQuery = legacyQuery.gte("service_date", from);
  }
  if (to) {
    stampedQuery = stampedQuery.lte("service_date", to);
    legacyQuery = legacyQuery.lte("service_date", to);
  }
  const [stamped, legacy] = await Promise.all([
    stampedQuery.order("service_date", { ascending: false }).limit(1000),
    legacyQuery.order("service_date", { ascending: false }).limit(1000),
  ]);
  const failed = Boolean(stamped.error || legacy.error);
  const byId = new Map<string, CompletedRow>();
  for (const d of [...((stamped.data ?? []) as unknown as RawDay[]), ...((legacy.data ?? []) as unknown as RawDay[])]) {
    const row = toRow(d);
    if (row) byId.set(row.dayId, row);
  }
  const rows = [...byId.values()].sort((a, b) => b.serviceDate.localeCompare(a.serviceDate) || a.ref.localeCompare(b.ref));
  return { rows, failed, truncated: (stamped.data?.length ?? 0) >= 1000 || (legacy.data?.length ?? 0) >= 1000 };
}

/** Marketing and the Photo Editor: finished work with a first name, never prices, notes or contact details. */
export async function loadCompletedRestricted(db: Db, from: string | null, to: string | null): Promise<{ rows: CompletedRow[]; failed: boolean }> {
  const { data, error } = await db.rpc("ee_completed_services", { p_from: from, p_to: to });
  if (error) return { rows: [], failed: true };
  const rows = ((data ?? []) as { day_id: string; ref: string; first_name: string | null; service_date: string; service_type: string | null; location: string | null; photo_status: "pending" | "delivered"; booking_done: boolean }[]).map<CompletedRow>((r) => ({
    dayId: r.day_id,
    ref: r.ref,
    bookingStatus: r.booking_done ? "completed" : "confirmed",
    customer: r.first_name ?? "",
    serviceDate: r.service_date,
    serviceType: r.service_type,
    destination: r.location,
    source: null,
    guests: null,
    people: [],
    photoStatus: r.photo_status,
    completedAt: null,
    completedBy: null,
    bookingDone: r.booking_done,
    daysLeft: 0,
    camels: 0,
    horses: 0,
    runningHorses: 0,
  }));
  return { rows, failed: false };
}
