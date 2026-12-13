import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays } from "./dates";
import { BOOKING_STATUSES, OPS_STATUSES, type BookingStatus } from "./options";
import type { Booking, BookingRow, Client, Day, OpsRow } from "./types";

// Every read goes through the signed-in person's own database session, so the
// database applies that person's permissions to all of it.

type Db = SupabaseClient;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: unknown): value is string => typeof value === "string" && UUID.test(value);

// A to-one embed comes back as an object, but is typed as an array when the
// types are not generated. Accept either rather than trust one.
function one<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

/** Removes the characters that have meaning inside a PostgREST filter string. */
function cleanSearch(q: string): string {
  return q.replace(/[,()%*\\"]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
}

const OPS_SELECT =
  "*, ee_bookings!inner(ref, status, guests, total_cents, deposit_cents, balance_cents, notes, ops_notes, service_type, ee_clients(name, phone, special_requests))";

type RawOpsRow = Day & {
  ee_bookings:
    | (OpsRow["booking"] & { ee_clients: OpsRow["client"] | OpsRow["client"][] | null })
    | null;
};

function toOpsRow(raw: RawOpsRow): OpsRow | null {
  const booking = one(raw.ee_bookings);
  if (!booking) return null;
  const { ee_clients, ...bookingFields } = booking;
  const client = one(ee_clients) ?? { name: "(unknown client)", phone: null, special_requests: null };
  const { ee_bookings: _unused, ...day } = raw;
  void _unused;
  return { ...day, booking: bookingFields, client };
}

function sortByTime(rows: OpsRow[]): OpsRow[] {
  // Earliest pickup first; a day with no time yet goes last, where it is
  // noticed rather than buried at the top as midnight.
  return [...rows].sort((a, b) => {
    if (a.service_date !== b.service_date) return a.service_date < b.service_date ? -1 : 1;
    if (a.pickup_time === b.pickup_time) return 0;
    if (!a.pickup_time) return 1;
    if (!b.pickup_time) return -1;
    return a.pickup_time < b.pickup_time ? -1 : 1;
  });
}

// ---------------------------------------------------------------------------
// Clients
// ---------------------------------------------------------------------------

export async function listClients(db: Db, q: string, showArchived = false): Promise<Client[]> {
  let query = db.from("ee_clients").select("*").order("created_at", { ascending: false }).limit(200);
  if (!showArchived) query = query.eq("archived", false);
  const term = cleanSearch(q);
  if (term) query = query.or(`name.ilike.%${term}%,phone.ilike.%${term}%,email.ilike.%${term}%`);
  const { data, error } = await query;
  if (error) throw new Error(`Could not load clients: ${error.message}`);
  return (data ?? []) as Client[];
}

export async function getClient(db: Db, id: string): Promise<Client | null> {
  if (!isUuid(id)) return null;
  const { data, error } = await db.from("ee_clients").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(`Could not load that client: ${error.message}`);
  return (data as Client | null) ?? null;
}

// ---------------------------------------------------------------------------
// Bookings
// ---------------------------------------------------------------------------

type RawBookingRow = Booking & {
  ee_clients: BookingRow["client"] | NonNullable<BookingRow["client"]>[] | null;
  ee_booking_days: { service_date: string }[] | null;
};

function toBookingRow(raw: RawBookingRow): BookingRow {
  const { ee_clients, ee_booking_days, ...booking } = raw;
  const dates = (ee_booking_days ?? []).map((d) => d.service_date).sort();
  return {
    ...booking,
    client: one(ee_clients),
    first_date: dates[0] ?? null,
    last_date: dates[dates.length - 1] ?? null,
    day_count: dates.length,
  };
}

const BOOKING_SELECT = "*, ee_clients(id, name, phone), ee_booking_days(service_date)";

export async function listBookings(db: Db, opts: { status?: string; q?: string }): Promise<BookingRow[]> {
  let query = db.from("ee_bookings").select(BOOKING_SELECT).order("created_at", { ascending: false }).limit(200);
  if (opts.status && (BOOKING_STATUSES as readonly string[]).includes(opts.status)) {
    query = query.eq("status", opts.status);
  }
  const term = cleanSearch(opts.q ?? "");
  if (term) {
    // Search by reference, or by the client's name or phone.
    const { data: clients } = await db
      .from("ee_clients")
      .select("id")
      .or(`name.ilike.%${term}%,phone.ilike.%${term}%`)
      .limit(100);
    const ids = (clients ?? []).map((c: { id: string }) => c.id);
    query = ids.length
      ? query.or(`ref.ilike.%${term}%,client_id.in.(${ids.join(",")})`)
      : query.ilike("ref", `%${term}%`);
  }
  const { data, error } = await query;
  if (error) throw new Error(`Could not load bookings: ${error.message}`);
  return ((data ?? []) as RawBookingRow[]).map(toBookingRow);
}

export async function clientBookings(db: Db, clientId: string): Promise<BookingRow[]> {
  if (!isUuid(clientId)) return [];
  const { data, error } = await db
    .from("ee_bookings")
    .select(BOOKING_SELECT)
    .eq("client_id", clientId)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Could not load that client's bookings: ${error.message}`);
  return ((data ?? []) as RawBookingRow[]).map(toBookingRow);
}

export async function getBookingByRef(
  db: Db,
  ref: string,
): Promise<{ booking: Booking; client: Client; days: Day[] } | null> {
  const { data, error } = await db.from("ee_bookings").select("*, ee_clients(*)").eq("ref", ref).maybeSingle();
  if (error) throw new Error(`Could not load that booking: ${error.message}`);
  if (!data) return null;
  const { ee_clients, ...booking } = data as Booking & { ee_clients: Client | Client[] | null };
  const client = one(ee_clients);
  if (!client) return null;

  const { data: days, error: daysError } = await db
    .from("ee_booking_days")
    .select("*")
    .eq("booking_id", booking.id)
    .order("service_date", { ascending: true });
  if (daysError) throw new Error(`Could not load that booking's days: ${daysError.message}`);
  return { booking: booking as Booking, client, days: (days ?? []) as Day[] };
}

// ---------------------------------------------------------------------------
// Operations
// ---------------------------------------------------------------------------

/** Every service happening on one date, for bookings that are confirmed or completed. */
export async function getOpsDay(db: Db, date: string): Promise<OpsRow[]> {
  const { data, error } = await db
    .from("ee_booking_days")
    .select(OPS_SELECT)
    .eq("service_date", date)
    .in("ee_bookings.status", OPS_STATUSES);
  if (error) throw new Error(`Could not load that day: ${error.message}`);
  return sortByTime(((data ?? []) as unknown as RawOpsRow[]).map(toOpsRow).filter((r): r is OpsRow => r !== null));
}

/** Names already used for assignments, so typing one is a pick from a list. */
export async function nameSuggestions(db: Db): Promise<{ assigned: string[]; driver: string[]; guide: string[] }> {
  const { data } = await db
    .from("ee_booking_days")
    .select("assigned_to, driver, guide")
    .order("service_date", { ascending: false })
    .limit(400);
  const pick = (key: "assigned_to" | "driver" | "guide") => {
    const seen = new Map<string, string>();
    for (const row of (data ?? []) as Pick<Day, "assigned_to" | "driver" | "guide">[]) {
      const value = row[key]?.trim();
      if (value && !seen.has(value.toLowerCase())) seen.set(value.toLowerCase(), value);
    }
    return [...seen.values()].sort((a, b) => a.localeCompare(b));
  };
  return { assigned: pick("assigned_to"), driver: pick("driver"), guide: pick("guide") };
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

export type DashboardData = {
  today: string;
  week: { date: string; count: number }[];
  todayRows: OpsRow[];
  todayGuests: number;
  needsAttention: OpsRow[];
  unconfirmedSoon: OpsRow[];
  statusCounts: Record<BookingStatus, number>;
  balanceDueCents: number;
  recent: BookingRow[];
};

export async function getDashboard(db: Db, today: string): Promise<DashboardData> {
  const weekEnd = addDays(today, 6);

  const [daysResult, statusResult, recentResult] = await Promise.all([
    db
      .from("ee_booking_days")
      .select(OPS_SELECT)
      .gte("service_date", today)
      .lte("service_date", weekEnd),
    db.from("ee_bookings").select("status").limit(5000),
    db.from("ee_bookings").select(BOOKING_SELECT).order("created_at", { ascending: false }).limit(5),
  ]);
  if (daysResult.error) throw new Error(`Could not load the week: ${daysResult.error.message}`);
  if (statusResult.error) throw new Error(`Could not load booking totals: ${statusResult.error.message}`);
  if (recentResult.error) throw new Error(`Could not load recent bookings: ${recentResult.error.message}`);

  const all = sortByTime(
    ((daysResult.data ?? []) as unknown as RawOpsRow[]).map(toOpsRow).filter((r): r is OpsRow => r !== null),
  );
  const live = all.filter((r) => (OPS_STATUSES as string[]).includes(r.booking.status));

  const week: { date: string; count: number }[] = [];
  for (let i = 0; i < 7; i += 1) {
    const date = addDays(today, i);
    week.push({ date, count: live.filter((r) => r.service_date === date).length });
  }

  const todayRows = live.filter((r) => r.service_date === today);

  // A confirmed day that nobody has been assigned to, or with no pickup time,
  // is the thing most likely to be missed — so it is listed, not just counted.
  const needsAttention = live.filter(
    (r) => r.booking.status === "confirmed" && (!r.assigned_to?.trim() || !r.pickup_time),
  );

  // Dated, but not confirmed: it will NOT show on the operations view, so if a
  // deposit has actually arrived this is how it gets noticed.
  const unconfirmedSoon = all.filter((r) => r.booking.status === "inquiry" || r.booking.status === "quoted");

  const statusCounts = Object.fromEntries(BOOKING_STATUSES.map((s) => [s, 0])) as Record<BookingStatus, number>;
  for (const row of (statusResult.data ?? []) as { status: BookingStatus }[]) {
    if (row.status in statusCounts) statusCounts[row.status] += 1;
  }

  // Each booking counted once, however many of its days fall in the week.
  const dueByRef = new Map<string, number>();
  for (const r of live) {
    if (r.booking.status === "confirmed") dueByRef.set(r.booking.ref, r.booking.balance_cents);
  }
  const balanceDueCents = [...dueByRef.values()].reduce((sum, c) => sum + c, 0);

  return {
    today,
    week,
    todayRows,
    todayGuests: todayRows.reduce((n, r) => n + r.booking.guests, 0),
    needsAttention,
    unconfirmedSoon,
    statusCounts,
    balanceDueCents,
    recent: ((recentResult.data ?? []) as RawBookingRow[]).map(toBookingRow),
  };
}
