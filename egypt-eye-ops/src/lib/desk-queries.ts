import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  bookingWork,
  deskScope,
  leadWork,
  operationsWork,
  photoWork,
  photosWithEditor,
  waitingWork,
  type DeskBooking,
  type DeskLead,
  type DeskMark,
  type DeskPhoto,
  type WorkItem,
} from "./desk";
import { describeChange, type ChangeRow } from "./history";
import { photoQueue } from "./photo-queries";
import { canEditBookings, canSeeBookings, canSeeFollowups, canSeeQuotes, type Department, type Role } from "./roles";
import { messagePeople } from "./message-queries";
import { listLeadOwners } from "./queries";
import { taskAssignees } from "./task-queries";
import { openMarks } from "./waiting-queries";

// Every read goes through the signed-in person's own database session, so the
// database (row-level security) decides which rows they may see. This file only
// decides what My Desk LOOKS FOR. Nothing is written, and no work item is ever
// stored: each one is worked out from the real record on every visit.

type Db = SupabaseClient;

export type Who = { userId: string; role: Role; department: Department | null };

export type Desk = {
  items: WorkItem[];
  /** Sections that could not be read just now, so the page can say so rather than show a false "all clear". */
  failed: string[];
};

type RawBooking = {
  id: string;
  ref: string;
  status: string;
  itinerary_url: string | null;
  created_at: string;
  quoted_at: string | null;
  confirmed_at: string | null;
  total_cents?: number | null;
  deposit_cents?: number | null;
  ee_clients: { name: string } | { name: string }[] | null;
  ee_booking_days: DeskBooking["days"] | null;
};

export async function loadDesk(db: Db, who: Who, today: string): Promise<Desk> {
  const scope = deskScope(who.role, who.department);
  const kinds = new Set(scope.kinds);
  const items: WorkItem[] = [];
  const failed: string[] = [];

  const wantsLeads = (kinds.has("followup_due") || kinds.has("lead_needs_quote") || kinds.has("lead_no_followup")) && canSeeFollowups(who.role);
  const wantsBookings = (kinds.has("booking_no_price") || kinds.has("booking_no_dates") || kinds.has("deposit_not_confirmed") || kinds.has("awaiting_deposit") || kinds.has("day_not_ready") || kinds.has("needs_itinerary")) && canSeeBookings(who.role);
  const showsMoney = canEditBookings(who.role) || who.role === "inspector";

  const [leadRes, quoteRes, bookingRes, itemRes, photoRes, owners] = await Promise.all([
    wantsLeads
      ? db.from("ee_leads").select("id, name, status, next_followup_on, itinerary_status, assigned_to, created_at, last_followup_on, next_action").eq("status", "open").limit(1000)
      : null,
    wantsLeads && canSeeQuotes(who.role) && kinds.has("lead_needs_quote") ? db.from("ee_quotes").select("lead_id").limit(5000) : null,
    wantsBookings
      ? db
          .from("ee_bookings")
          .select(`id, ref, status, itinerary_url, created_at, quoted_at, confirmed_at${showsMoney ? ", total_cents, deposit_cents" : ""}, ee_clients(name), ee_booking_days(id, service_date, pickup_time, pickup_location, assigned_to, driver, guide, itinerary)`)
          .in("status", ["inquiry", "quoted", "confirmed"])
          .limit(1000)
      : null,
    wantsBookings && (kinds.has("needs_itinerary")) ? db.from("ee_day_items").select("booking_id").limit(10000) : null,
    kinds.has("photos_to_edit") || kinds.has("photos_to_review") || kinds.has("photos_with_editor") ? photoQueue(db).then((rows) => ({ rows: rows as unknown as DeskPhoto[], error: null as string | null })).catch((e: Error) => ({ rows: [] as DeskPhoto[], error: e.message })) : null,
    wantsLeads ? taskAssignees(db, "reservations").catch(() => []) : Promise.resolve([]),
  ]);

  const nameOf = new Map(owners.map((o) => [o.user_id, o.name] as const));
  const ownerName = (id: string | null) => (id ? (id === who.userId ? "You" : nameOf.get(id) ?? "A teammate") : "Reservations team");

  if (leadRes) {
    if (leadRes.error) failed.push("leads");
    else {
      const quoted = new Set(((quoteRes?.data ?? []) as { lead_id: string }[]).map((q) => q.lead_id));
      if (quoteRes?.error) failed.push("quotes");
      const all = leadWork((leadRes.data ?? []) as DeskLead[], quoted, who.userId, ownerName, today);
      // A lead that belongs to a colleague is theirs to work; Admin and the Inspector see every owner.
      const seesAll = who.role === "admin" || who.role === "inspector";
      items.push(...all.filter((i) => kinds.has(i.kind) && (seesAll || i.mine || i.owner === "Reservations team")));
    }
  }

  if (bookingRes) {
    if (bookingRes.error) failed.push("bookings");
    else {
      const activities = new Map<string, number>();
      if (itemRes) {
        if (itemRes.error) failed.push("activities");
        for (const r of (itemRes.data ?? []) as { booking_id: string }[]) activities.set(r.booking_id, (activities.get(r.booking_id) ?? 0) + 1);
      }
      const bookings: DeskBooking[] = ((bookingRes.data ?? []) as unknown as RawBooking[]).map((b) => {
        const c = Array.isArray(b.ee_clients) ? b.ee_clients[0] : b.ee_clients;
        return {
          id: b.id,
          ref: b.ref,
          status: b.status,
          customer: c?.name ?? "(unknown)",
          total_cents: showsMoney ? (b.total_cents ?? 0) : null,
          deposit_cents: showsMoney ? (b.deposit_cents ?? 0) : null,
          itinerary_url: b.itinerary_url,
          created_at: b.created_at,
          quoted_at: b.quoted_at,
          confirmed_at: b.confirmed_at,
          days: b.ee_booking_days ?? [],
          activities: activities.get(b.id) ?? 0,
        };
      });
      // Booking-level money rules need the prices, which only some roles may read.
      if (showsMoney) items.push(...bookingWork(bookings, today).filter((i) => kinds.has(i.kind)));
      items.push(...operationsWork(bookings, today).filter((i) => kinds.has(i.kind)));
    }
  }

  if (photoRes) {
    if (photoRes.error) failed.push("photos");
    else {
      const rows = photoRes.rows;
      if (kinds.has("photos_to_edit")) items.push(...photoWork(rows, "edit", today));
      if (kinds.has("photos_to_review")) items.push(...photoWork(rows, "review", today));
      if (kinds.has("photos_with_editor")) items.push(...photosWithEditor(rows, today));
    }
  }

  // Records somebody marked as waiting. Admin and the Inspector see everyone's marks;
  // everyone else sees the ones they put on themselves. A mark on a finished record is left out.
  if (kinds.has("marked_waiting")) {
    const marks = await openMarks(db);
    if (marks.failed) failed.push("waiting marks");
    else {
      const seesAll = who.role === "admin" || who.role === "inspector";
      const mine = marks.rows.filter((m) => seesAll || m.set_by === who.userId);
      const { statuses, failed: statusFailed } = await recordStatuses(db, mine);
      if (statusFailed) failed.push("waiting marks");
      // Names come from the two team lists this person may read; anyone neither list shows is "A teammate".
      const [msgPeople, leadOwners] = await Promise.all([messagePeople(db), listLeadOwners(db).catch(() => [])]);
      const names = new Map<string, string>([...leadOwners.map((o) => [o.user_id, o.name] as const), ...msgPeople.people.map((p) => [p.user_id, p.name] as const)]);
      items.push(...waitingWork(mine, statuses, who.userId, (id) => names.get(id) ?? "A teammate", today));
    }
  }

  return { items, failed };
}

/** The status of every booking and inquiry that these marks point at, keyed `kind:id`, read with the signed-in person's own rights. */
export async function recordStatuses(db: Db, marks: Pick<DeskMark, "record_kind" | "record_id">[]): Promise<{ statuses: Map<string, string>; failed: boolean }> {
  const bookingIds = marks.filter((m) => m.record_kind === "booking").map((m) => m.record_id);
  const leadIds = marks.filter((m) => m.record_kind === "lead").map((m) => m.record_id);
  const [bk, ld] = await Promise.all([
    bookingIds.length ? db.from("ee_bookings").select("id, status").in("id", bookingIds) : null,
    leadIds.length ? db.from("ee_leads").select("id, status").in("id", leadIds) : null,
  ]);
  const statuses = new Map<string, string>();
  for (const r of (bk?.data ?? []) as { id: string; status: string }[]) statuses.set(`booking:${r.id}`, r.status);
  for (const r of (ld?.data ?? []) as { id: string; status: string }[]) statuses.set(`lead:${r.id}`, r.status);
  return { statuses, failed: !!(bk?.error || ld?.error) };
}

export type MyActivity = { id: string; when: string; text: string; href: string | null };

/** The person's own recent changes, from the existing add-only history (no second activity log). */
export async function myRecentActivity(db: Db, userId: string): Promise<MyActivity[]> {
  const { data, error } = await db
    .from("ee_changes")
    .select("id, created_at, entity, kind, field, old_value, new_value, day_date, ref, lead_id")
    .eq("by_user", userId)
    // The link from a lead to its booking is bookkeeping (it reads as a raw id), not something a person did.
    .or("field.is.null,field.neq.booking_id")
    .order("created_at", { ascending: false })
    .limit(8);
  if (error) return [];
  return ((data ?? []) as (Pick<ChangeRow, "id" | "created_at" | "entity" | "kind" | "field" | "old_value" | "new_value" | "day_date" | "ref" | "lead_id">)[]).map((c) => ({
    id: c.id,
    when: c.created_at,
    text: `${describeChange(c)}${c.ref ? ` · ${c.ref}` : ""}`,
    href: c.entity === "lead" && c.lead_id ? `/followups/${c.lead_id}` : c.ref ? `/bookings/${c.ref}` : null,
  }));
}
