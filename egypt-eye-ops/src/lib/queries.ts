import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays, dueBucket } from "./dates";
import { BOOKING_STATUSES, LEAD_PLATFORMS, OPS_STATUSES, SERVICE_TYPE_SUGGESTIONS, SOURCE_SUGGESTIONS, isPhotoStatus, type BookingStatus } from "./options";
import { filterCustomers, type CustomerFilters } from "./customers";
import type { StageBooking } from "./leads";
import { recentSince, type ChangeRow, type RecentChange } from "./history";
import type { ExportTrip } from "./export";
import type { Booking, BookingRow, Client, CustomerChange, CustomerMatch, CustomerNote, CustomerRow, CustomerTrip, Day, Lead, LeadHistoryEntry, OpsRow, RegisterRow } from "./types";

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

/**
 * Customers a person can attach a booking to. Reads the customer table itself, so
 * the database decides what this person may see: Admin everyone; Reservations only
 * customers who already have a lead or booking. (The full customer list is Admin only.)
 */
export async function listClients(db: Db, q: string, showArchived = false): Promise<Client[]> {
  let query = db.from("ee_clients").select("*").is("merged_into", null).order("updated_at", { ascending: false }).limit(200);
  if (!showArchived) query = query.eq("archived", false);
  const term = cleanSearch(q);
  if (term) query = query.or(`name.ilike.%${term}%,phone.ilike.%${term}%,email.ilike.%${term}%,instagram.ilike.%${term}%`);
  const { data, error } = await query;
  if (error) throw new Error(`Could not load customers: ${error.message}`);
  return (data ?? []) as Client[];
}

/** The contact card for a customer the new-inquiry form was pointed at (Admin and Reservations; contact details only). */
export async function getCustomerCard(db: Db, id: string): Promise<Pick<Client, "id" | "name" | "phone" | "whatsapp" | "email" | "instagram" | "country" | "archived"> | null> {
  if (!isUuid(id)) return null;
  const { data, error } = await db.rpc("ee_customer_card", { p_id: id });
  if (error) throw new Error(`Could not load that customer: ${error.message}`);
  const row = Array.isArray(data) ? data[0] : data;
  return (row ?? null) as Pick<Client, "id" | "name" | "phone" | "whatsapp" | "email" | "instagram" | "country" | "archived"> | null;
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
// Follow-up list (admin and reservations only: for anyone else the database
// returns nothing at all)
// ---------------------------------------------------------------------------

export const LEAD_SHOW_OPTIONS = ["open", "booked", "closed", "all"] as const;

export type LeadFilters = { q?: string; platform?: string; show?: string; owner?: string };

/** The date filter is applied afterwards (see leads.ts) so the page can also show counts for every date. */
export async function listLeads(db: Db, f: LeadFilters): Promise<Lead[]> {
  const show = (LEAD_SHOW_OPTIONS as readonly string[]).includes(f.show ?? "") ? (f.show as string) : "open";
  let query = db.from("ee_leads").select("*").limit(500);
  if (show !== "all") query = query.eq("status", show);
  if (f.platform && (LEAD_PLATFORMS as readonly string[]).includes(f.platform)) query = query.eq("platform", f.platform);
  // A view filter only: the database lets every Reservations employee read every lead (coverage, duplicate detection).
  if (f.owner === "none") query = query.is("assigned_to", null);
  else if (f.owner && isUuid(f.owner)) query = query.eq("assigned_to", f.owner);
  const term = cleanSearch(f.q ?? "");
  if (term) query = query.or(`name.ilike.%${term}%,phone.ilike.%${term}%,email.ilike.%${term}%`);
  query =
    show === "open"
      ? query.order("next_followup_on", { ascending: true, nullsFirst: false }).order("created_at", { ascending: false })
      : query.order("updated_at", { ascending: false });
  const { data, error } = await query;
  if (error) throw new Error(`Could not load the follow-up list: ${error.message}`);
  return (data ?? []) as Lead[];
}

export type LeadOwner = { user_id: string; name: string; active: boolean };

/** People who can own a lead (admin and Reservations). Only people who work with leads can call this. */
export async function listLeadOwners(db: Db): Promise<LeadOwner[]> {
  const { data, error } = await db.rpc("ee_lead_owners");
  if (error) throw new Error(`Could not load the team: ${error.message}`);
  return (data ?? []) as LeadOwner[];
}

export async function getLead(db: Db, id: string): Promise<Lead | null> {
  if (!isUuid(id)) return null;
  const { data, error } = await db.from("ee_leads").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(`Could not load that follow-up record: ${error.message}`);
  return (data as Lead | null) ?? null;
}

/** Newest first; entries for the same day keep the order they were made in. */
export async function leadHistory(db: Db, leadId: string): Promise<LeadHistoryEntry[]> {
  if (!isUuid(leadId)) return [];
  const { data, error } = await db
    .from("ee_lead_followups")
    .select("*")
    .eq("lead_id", leadId)
    .order("done_on", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Could not load the follow-up history: ${error.message}`);
  return (data ?? []) as LeadHistoryEntry[];
}

const CHANGE_COLUMNS = "id, created_at, entity, booking_id, lead_id, ref, day_date, kind, field, old_value, new_value, by_name, by_role";

/** Add-only history of one booking and its days, newest first. The database hides the money rows from Operations. */
export async function bookingChanges(db: Db, bookingId: string): Promise<ChangeRow[]> {
  if (!isUuid(bookingId)) return [];
  const { data, error } = await db
    .from("ee_changes")
    .select(CHANGE_COLUMNS)
    .eq("booking_id", bookingId)
    .order("created_at", { ascending: false })
    .limit(300);
  if (error) throw new Error(`Could not load the booking history: ${error.message}`);
  return (data ?? []) as ChangeRow[];
}

/** Add-only history of changes to one lead (details, status, owner), newest first. */
export async function leadChanges(db: Db, leadId: string): Promise<ChangeRow[]> {
  if (!isUuid(leadId)) return [];
  const { data, error } = await db
    .from("ee_changes")
    .select(CHANGE_COLUMNS)
    .eq("lead_id", leadId)
    .order("created_at", { ascending: false })
    .limit(300);
  if (error) throw new Error(`Could not load the change history: ${error.message}`);
  return (data ?? []) as ChangeRow[];
}

/** Changes to bookings and their days in the last 48 hours, for the Operations panel. */
export async function recentBookingChanges(db: Db, now: Date = new Date()): Promise<RecentChange[]> {
  const { data, error } = await db
    .from("ee_recent_changes")
    .select("id, created_at, entity, booking_id, ref, day_date, kind, field, old_value, new_value, by_name, by_role, booking_status, customer_name, first_date, last_date")
    .gte("created_at", recentSince(now))
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw new Error(`Could not load recent changes: ${error.message}`);
  return ((data ?? []) as Omit<RecentChange, "lead_id">[]).map((r) => ({ ...r, lead_id: null }));
}

/**
 * Existing client profiles that look like the same person (same email, same
 * phone number, or the same name), so a customer who already has a profile is
 * linked to it rather than entered a second time.
 */
export async function leadClientMatches(db: Db, lead: Lead): Promise<CustomerMatch[]> {
  return findCustomerMatches(db, { phone: lead.phone, email: lead.email, instagram: lead.instagram });
}

export type LeadLink = Pick<Lead, "id" | "name" | "status">;

export async function leadsForClient(db: Db, clientId: string): Promise<LeadLink[]> {
  if (!isUuid(clientId)) return [];
  const { data } = await db.from("ee_leads").select("id, name, status").eq("client_id", clientId);
  return (data ?? []) as LeadLink[];
}

export type CustomerInquiry = Pick<Lead, "id" | "name" | "status" | "platform" | "interested_in" | "travel_timing" | "pax" | "next_followup_on" | "next_action" | "request_date" | "closed_reason" | "created_at">;

/** A customer's inquiries and follow-ups. Only reservations and admins can read the list, so for others this is empty. */
export async function customerInquiries(db: Db, customerId: string): Promise<CustomerInquiry[]> {
  if (!isUuid(customerId)) return [];
  const { data } = await db
    .from("ee_leads")
    .select("id, name, status, platform, interested_in, travel_timing, pax, next_followup_on, next_action, request_date, closed_reason, created_at")
    .eq("client_id", customerId)
    .order("created_at", { ascending: false });
  return (data ?? []) as CustomerInquiry[];
}

export async function leadForBooking(db: Db, bookingId: string): Promise<LeadLink | null> {
  if (!isUuid(bookingId)) return null;
  const { data } = await db.from("ee_leads").select("id, name, status").eq("booking_id", bookingId).maybeSingle();
  return (data as LeadLink | null) ?? null;
}

/** The reference, status, deposit and service dates of a booking, by id, for linking from a follow-up record. */
export async function getBookingSummary(db: Db, bookingId: string): Promise<(StageBooking & { ref: string }) | null> {
  if (!isUuid(bookingId)) return null;
  const { data } = await db.from("ee_bookings").select("ref, status, deposit_cents, ee_booking_days(service_date)").eq("id", bookingId).maybeSingle();
  if (!data) return null;
  const row = data as unknown as { ref: string; status: BookingStatus; deposit_cents: number; ee_booking_days: { service_date: string }[] | null };
  const dates = (row.ee_booking_days ?? []).map((d) => d.service_date).sort();
  return { ref: row.ref, status: row.status, deposit_cents: row.deposit_cents, first_date: dates[0] ?? null, last_date: dates[dates.length - 1] ?? null };
}

export type FollowupSummary ={ overdue: number; today: number; next7: number; top: Lead[] };

/** The three numbers and the most urgent few, for the dashboard. */
export async function followupSummary(db: Db, today: string): Promise<FollowupSummary> {
  const { data, error } = await db
    .from("ee_leads")
    .select("*")
    .eq("status", "open")
    .not("next_followup_on", "is", null)
    .lte("next_followup_on", addDays(today, 7))
    .order("next_followup_on", { ascending: true })
    .limit(500);
  if (error) throw new Error(`Could not load follow-ups: ${error.message}`);
  const rows = (data ?? []) as Lead[];
  const overdue = rows.filter((l) => dueBucket(l.next_followup_on, today) === "overdue");
  const due = rows.filter((l) => dueBucket(l.next_followup_on, today) === "today");
  return {
    overdue: overdue.length,
    today: due.length,
    next7: rows.length - overdue.length - due.length,
    top: [...overdue, ...due].slice(0, 6),
  };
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
  /** Deposit recorded but still Inquiry or Quoted, dated or not. */
  depositNotConfirmed: BookingRow[];
  statusCounts: Record<BookingStatus, number>;
  balanceDueCents: number;
  recent: BookingRow[];
};

export async function getDashboard(db: Db, today: string): Promise<DashboardData> {
  const weekEnd = addDays(today, 6);

  const [daysResult, statusResult, recentResult, depositResult] = await Promise.all([
    db
      .from("ee_booking_days")
      .select(OPS_SELECT)
      .gte("service_date", today)
      .lte("service_date", weekEnd),
    db.from("ee_bookings").select("status").limit(5000),
    db.from("ee_bookings").select(BOOKING_SELECT).order("created_at", { ascending: false }).limit(5),
    db.from("ee_bookings").select(BOOKING_SELECT).in("status", ["inquiry", "quoted"]).gt("deposit_cents", 0).order("created_at", { ascending: false }).limit(20),
  ]);
  if (depositResult.error) throw new Error(`Could not load bookings waiting for confirmation: ${depositResult.error.message}`);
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
    depositNotConfirmed: ((depositResult.data ?? []) as RawBookingRow[]).map(toBookingRow),
    statusCounts,
    balanceDueCents,
    recent: ((recentResult.data ?? []) as RawBookingRow[]).map(toBookingRow),
  };
}

// ---------------------------------------------------------------------------
// Central Booking Register (a read-only view over the real bookings)
// ---------------------------------------------------------------------------

export const REGISTER_LIMIT = 500;

export type RegisterFilters = {
  from: string | null;
  to: string | null;
  source?: string;
  service?: string;
  assigned?: string;
  /** "active" (everything except cancelled), "all", or one booking status. */
  status?: string;
  photos?: string;
  q?: string;
};

export async function listRegister(db: Db, f: RegisterFilters): Promise<{ rows: RegisterRow[]; truncated: boolean }> {
  let query = db
    .from("ee_register")
    .select("*")
    .order("first_date", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: true })
    .limit(REGISTER_LIMIT + 1);

  // A booking is shown if any of its days falls inside the dates.
  if (f.from) query = query.gte("last_date", f.from);
  if (f.to) query = query.lte("first_date", f.to);
  if (f.source) query = query.eq("source", f.source);
  if (f.service) query = query.eq("service_type", f.service);
  const who = cleanSearch(f.assigned ?? "");
  if (who) query = query.ilike("assigned", `%${who}%`);
  if (f.status === "all") {
    // everything, cancelled included
  } else if (f.status && (BOOKING_STATUSES as readonly string[]).includes(f.status)) {
    query = query.eq("status", f.status);
  } else {
    query = query.neq("status", "cancelled");
  }
  if (isPhotoStatus(f.photos)) query = query.eq("photo_status", f.photos);
  const term = cleanSearch(f.q ?? "");
  if (term) query = query.or(`ref.ilike.%${term}%,customer_name.ilike.%${term}%`);

  const { data, error } = await query;
  if (error) throw new Error(`Could not load the register: ${error.message}`);
  const all = (data ?? []) as RegisterRow[];
  return { rows: all.slice(0, REGISTER_LIMIT), truncated: all.length > REGISTER_LIMIT };
}

/** The choices for the register's filter boxes: the usual ones plus anything already in use. */
export async function registerOptions(db: Db): Promise<{ sources: string[]; services: string[]; people: string[] }> {
  const { data } = await db.from("ee_register").select("source, service_type, assigned").limit(2000);
  const merge = (base: readonly string[], found: (string | null | undefined)[]) => {
    const seen = new Map<string, string>();
    for (const v of [...base, ...found]) {
      const t = v?.trim();
      if (t && !seen.has(t.toLowerCase())) seen.set(t.toLowerCase(), t);
    }
    return [...seen.values()].sort((a, b) => a.localeCompare(b));
  };
  const rows = (data ?? []) as Pick<RegisterRow, "source" | "service_type" | "assigned">[];
  const people = rows.flatMap((r) => (r.assigned ?? "").split(",").map((n) => n.trim()));
  return {
    sources: merge(SOURCE_SUGGESTIONS, rows.map((r) => r.source)),
    services: merge(SERVICE_TYPE_SUGGESTIONS, rows.map((r) => r.service_type)),
    people: merge([], people),
  };
}

// ---------------------------------------------------------------------------
// Customers: the one permanent profile of each person
// ---------------------------------------------------------------------------

export const CUSTOMER_LIMIT = 3000;

/**
 * The list of customers, with each one's stage. The matching is done here
 * (customers.ts) rather than by the database so that a phone number typed any
 * way, or an @handle, finds the right person. A small business has a few
 * thousand customers at most, so the list is read once and filtered.
 */
export async function listCustomers(db: Db, f: CustomerFilters): Promise<{ rows: CustomerRow[]; truncated: boolean }> {
  const { data, error } = await db
    .from("ee_customers_v")
    .select("*")
    .order("updated_at", { ascending: false })
    .limit(CUSTOMER_LIMIT);
  if (error) throw new Error(`Could not load customers: ${error.message}`);
  const all = (data ?? []) as CustomerRow[];
  return { rows: filterCustomers(all, f), truncated: all.length >= CUSTOMER_LIMIT };
}

/** Every customer the filters allow, for the filter menus (not trimmed by the filters themselves). */
export async function allCustomers(db: Db): Promise<CustomerRow[]> {
  const { data, error } = await db.from("ee_customers_v").select("*").order("updated_at", { ascending: false }).limit(CUSTOMER_LIMIT);
  if (error) throw new Error(`Could not load customers: ${error.message}`);
  return (data ?? []) as CustomerRow[];
}

export async function getCustomer(db: Db, id: string): Promise<CustomerRow | null> {
  if (!isUuid(id)) return null;
  const { data, error } = await db.from("ee_customers_v").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(`Could not load that customer: ${error.message}`);
  return (data as CustomerRow | null) ?? null;
}

/** Trips without prices: what Marketing and On-Ground are allowed to see. */
export async function customerTrips(db: Db, customerId: string): Promise<CustomerTrip[]> {
  if (!isUuid(customerId)) return [];
  const { data, error } = await db.rpc("ee_customer_bookings", { p_customer: customerId });
  if (error) throw new Error(`Could not load that customer's trips: ${error.message}`);
  return (data ?? []) as CustomerTrip[];
}

export async function customerNotes(db: Db, customerId: string): Promise<CustomerNote[]> {
  if (!isUuid(customerId)) return [];
  const { data, error } = await db
    .from("ee_customer_notes")
    .select("id, customer_id, category, body, by_name, by_role, created_at")
    .eq("customer_id", customerId)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw new Error(`Could not load the notes: ${error.message}`);
  return (data ?? []) as CustomerNote[];
}

export async function customerChanges(db: Db, customerId: string): Promise<CustomerChange[]> {
  if (!isUuid(customerId)) return [];
  const { data, error } = await db
    .from("ee_customer_changes")
    .select("id, customer_id, kind, field, old_value, new_value, by_name, by_role, created_at")
    .eq("customer_id", customerId)
    .order("created_at", { ascending: false })
    .limit(300);
  if (error) throw new Error(`Could not load the history: ${error.message}`);
  return (data ?? []) as CustomerChange[];
}

/** Profiles that were folded into this one. */
export async function mergedProfiles(db: Db, customerId: string): Promise<{ id: string; name: string }[]> {
  if (!isUuid(customerId)) return [];
  const { data } = await db.from("ee_clients").select("id, name").eq("merged_into", customerId);
  return (data ?? []) as { id: string; name: string }[];
}

/**
 * Who might this already be? Looks only at phone, WhatsApp, email and social
 * handles, never at a name: two different people can share a name, and one person
 * is often written down two ways.
 */
export async function findCustomerMatches(
  db: Db,
  q: { phone?: string | null; whatsapp?: string | null; email?: string | null; instagram?: string | null; other?: string | null },
  exclude?: string,
): Promise<CustomerMatch[]> {
  const { data, error } = await db.rpc("ee_find_customer_matches", {
    p_phone: q.phone ?? null,
    p_whatsapp: q.whatsapp ?? null,
    p_email: q.email ?? null,
    p_instagram: q.instagram ?? null,
    p_other: q.other ?? null,
    p_exclude: exclude && isUuid(exclude) ? exclude : null,
  });
  if (error) throw new Error(`Could not check for duplicates: ${error.message}`);
  return (data ?? []) as CustomerMatch[];
}

/** Prices for the customer download and the profile's finance line. Management and reservations only (the database decides). */
export async function customerTripsWithMoney(db: Db, customerIds?: string[]): Promise<ExportTrip[]> {
  let query = db
    .from("ee_bookings")
    .select("client_id, ref, status, service_type, guests, total_cents, deposit_cents, balance_cents, photo_status, source, created_at, ee_booking_days(service_date)")
    .order("created_at", { ascending: false })
    .limit(20000);
  if (customerIds) query = query.in("client_id", customerIds);
  const { data, error } = await query;
  if (error) throw new Error(`Could not load the bookings: ${error.message}`);
  type Raw = Omit<ExportTrip, "customer_id" | "first_date" | "last_date"> & { client_id: string; ee_booking_days: { service_date: string }[] | null };
  return ((data ?? []) as unknown as Raw[]).map((r) => {
    const dates = (r.ee_booking_days ?? []).map((d) => d.service_date).sort();
    const { client_id, ee_booking_days: _days, ...rest } = r;
    void _days;
    return { ...rest, customer_id: client_id, first_date: dates[0] ?? null, last_date: dates[dates.length - 1] ?? null };
  });
}

// ---------------------------------------------------------------------------
// Menu badges: the same rules as the dashboard, so the numbers cannot disagree.
// Each count is one small read through the signed-in person's own session, so
// the database only ever counts what that person may see.
// ---------------------------------------------------------------------------

export type NavCounts = {
  /** Open follow-ups that are overdue or due today (admin and reservations). */
  followups: number;
  /** Confirmed services in the next 7 days with no pickup time or nobody assigned. */
  today: number;
  /** Bookings with a deposit recorded that are still Inquiry or Quoted (admin and reservations). */
  deposits: number;
};

export async function navCounts(db: Db, opts: { today: string; followups: boolean; bookings: boolean; confirm: boolean }): Promise<NavCounts> {
  const counts: NavCounts = { followups: 0, today: 0, deposits: 0 };
  const jobs: PromiseLike<void>[] = [];
  if (opts.followups) {
    jobs.push(
      db
        .from("ee_leads")
        .select("id", { count: "exact", head: true })
        .eq("status", "open")
        .not("next_followup_on", "is", null)
        .lte("next_followup_on", opts.today)
        .then(({ count }) => {
          counts.followups = count ?? 0;
        }),
    );
  }
  if (opts.bookings) {
    jobs.push(
      db
        .from("ee_booking_days")
        .select("id, pickup_time, assigned_to, ee_bookings!inner(status)")
        .gte("service_date", opts.today)
        .lte("service_date", addDays(opts.today, 6))
        .eq("ee_bookings.status", "confirmed")
        .limit(500)
        .then(({ data }) => {
          counts.today = ((data ?? []) as { pickup_time: string | null; assigned_to: string | null }[]).filter((r) => !r.assigned_to?.trim() || !r.pickup_time).length;
        }),
    );
  }
  if (opts.confirm) {
    jobs.push(
      db
        .from("ee_bookings")
        .select("id", { count: "exact", head: true })
        .in("status", ["inquiry", "quoted"])
        .gt("deposit_cents", 0)
        .then(({ count }) => {
          counts.deposits = count ?? 0;
        }),
    );
  }
  await Promise.all(jobs);
  return counts;
}
