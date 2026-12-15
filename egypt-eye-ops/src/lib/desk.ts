import { addDays, daysBetween } from "./dates";
import { canSeeBookings, type Department, type Role } from "./roles";
import { isLiveRecord, waitHref, type WaitRow } from "./waiting";

// My Desk: the work that is waiting for a person, READ FROM THE REAL RECORDS.
//
// Nothing here is stored. Every item is worked out from a lead, booking, service
// day or photo job each time the page opens, so it disappears the moment the
// record is put right, and it can never be duplicated or left stale.
// Pure functions only (no database, no server-only code) so scripts/check.mts
// can test every rule directly. All the conditions live in this one file.
//
// Every item has the four things the team asked for: an OWNER, a SOURCE record
// (href), a STATUS (bucket) and a NEXT ACTION.

export const PRIORITIES = ["urgent", "high", "normal", "low"] as const;
export type Priority = (typeof PRIORITIES)[number];
export const PRIORITY_LABELS: Record<Priority, string> = { urgent: "Urgent", high: "High", normal: "Normal", low: "Low" };

export const WORK_KINDS = [
  "followup_due",
  "lead_no_followup",
  "lead_needs_quote",
  "booking_no_price",
  "deposit_not_confirmed",
  "booking_no_dates",
  "awaiting_deposit",
  "day_not_ready",
  "needs_itinerary",
  "photos_to_edit",
  "photos_to_review",
  "marked_waiting",
  "photos_with_editor",
] as const;
export type WorkKind = (typeof WORK_KINDS)[number];

export const KIND_LABELS: Record<WorkKind, string> = {
  followup_due: "Follow-ups due",
  lead_no_followup: "Leads with no next follow-up",
  lead_needs_quote: "Leads needing a quote",
  booking_no_price: "Bookings needing a price",
  deposit_not_confirmed: "Deposit recorded, not confirmed",
  booking_no_dates: "Bookings with no dates",
  awaiting_deposit: "Waiting for the customer's deposit",
  day_not_ready: "Service days not ready",
  needs_itinerary: "Bookings needing an itinerary",
  photos_to_edit: "Photos to edit",
  photos_to_review: "Photos ready to review",
  marked_waiting: "Marked as waiting",
  photos_with_editor: "Photos with the editor",
};

/** What the person does next, in a few words. */
export const KIND_ACTIONS: Record<WorkKind, string> = {
  followup_due: "Contact the customer and record the follow-up",
  lead_no_followup: "Set the next follow-up date",
  lead_needs_quote: "Record a quote",
  booking_no_price: "Enter the agreed price",
  deposit_not_confirmed: "Confirm the booking if the deposit has arrived",
  booking_no_dates: "Add the service dates",
  awaiting_deposit: "Wait for the customer, or chase the deposit",
  day_not_ready: "Complete the day's details",
  needs_itinerary: "Prepare the itinerary",
  photos_to_edit: "Edit the photos",
  photos_to_review: "Review and deliver the photos",
  marked_waiting: "Follow up with whoever it is waiting on",
  photos_with_editor: "Wait for the editor, or ask how it is going",
};

export type Bucket = "overdue" | "today" | "upcoming" | "open" | "blocked";
export const BUCKET_LABELS: Record<Bucket, string> = {
  overdue: "Overdue",
  today: "Due today",
  upcoming: "Coming up",
  open: "Open",
  blocked: "Waiting",
};

export type WorkItem = {
  /** kind + record id: one condition on one record is one item, so there is never a duplicate. */
  key: string;
  kind: WorkKind;
  title: string;
  /** What exactly is missing or needed. */
  detail: string;
  /** The source record (and section) that fixes it. */
  href: string;
  /** A person's name, or the team that owns the queue. */
  owner: string;
  /** Assigned to the signed-in person (as opposed to the team queue). */
  mine: boolean;
  /** The date it was due or the service happens (YYYY-MM-DD), if there is one. */
  dueOn: string | null;
  /** When the condition began (YYYY-MM-DD), for the aging indicator. */
  since: string | null;
  priority: Priority;
  bucket: Bucket;
  /** Who or what the item is waiting on (blocked items only). */
  waitingOn?: string;
  /** Whole days it has been waiting, worked out against today. */
  ageDays: number;
};

// ---- Priority, aging, buckets ---------------------------------------------

/** Waited this many days or more: the item is raised one level so old work resurfaces. */
export const AGING_DAYS = 14;
/** Services further away than this are not "work" yet. */
export const SERVICE_HORIZON_DAYS = 14;

export function raise(p: Priority): Priority {
  const i = PRIORITIES.indexOf(p);
  return PRIORITIES[Math.max(0, i - 1)];
}

/** Work that is tied to a service date: the closer the date, the higher the priority. */
export function priorityByServiceDate(daysUntil: number): Priority {
  if (daysUntil <= 1) return "urgent";
  if (daysUntil <= 3) return "high";
  if (daysUntil <= 7) return "normal";
  return "low";
}

/** Work that is overdue against a date: a little late is High, a few days late is Urgent. */
export function priorityByLateness(daysOverdue: number): Priority {
  if (daysOverdue >= 3) return "urgent";
  return "high";
}

/** Days an item has been waiting; never negative, zero when the start is unknown. */
export function ageInDays(since: string | null | undefined, today: string): number {
  if (!since) return 0;
  return Math.max(0, daysBetween(since.slice(0, 10), today));
}

/** The final priority: the base rule, raised one level once the item is old. */
export function withAging(base: Priority, ageDays: number): Priority {
  return ageDays >= AGING_DAYS ? raise(base) : base;
}

export function bucketFor(dueOn: string | null, today: string): Bucket {
  if (!dueOn) return "open";
  if (dueOn < today) return "overdue";
  if (dueOn === today) return "today";
  return "upcoming";
}

/** "3 days" / "1 day" / "today". */
export function ageLabel(days: number): string {
  if (days <= 0) return "today";
  return days === 1 ? "1 day" : `${days} days`;
}

/** Most important first: priority, then overdue before due before coming up, then the longest-waiting. */
const BUCKET_ORDER: Record<Bucket, number> = { overdue: 0, today: 1, open: 2, upcoming: 3, blocked: 4 };
export function sortWork(items: WorkItem[]): WorkItem[] {
  return [...items].sort((a, b) => {
    const p = PRIORITIES.indexOf(a.priority) - PRIORITIES.indexOf(b.priority);
    if (p) return p;
    const bu = BUCKET_ORDER[a.bucket] - BUCKET_ORDER[b.bucket];
    if (bu) return bu;
    if (a.ageDays !== b.ageDays) return b.ageDays - a.ageDays;
    return a.key < b.key ? -1 : 1;
  });
}

// ---- What each role's desk is made of ---------------------------------------

export type DeskScope = { kinds: WorkKind[]; label: string; readOnly: boolean };

const RESERVATIONS_KINDS: WorkKind[] = ["followup_due", "lead_needs_quote", "booking_no_price", "deposit_not_confirmed", "booking_no_dates", "lead_no_followup", "awaiting_deposit", "photos_to_review", "marked_waiting", "photos_with_editor"];
const OPERATIONS_KINDS: WorkKind[] = ["day_not_ready", "needs_itinerary", "photos_to_review", "marked_waiting"];

/**
 * Which kinds of work appear on a person's desk. The database still decides which
 * rows they may read; this only decides what the desk looks for.
 * Marketing has no kinds yet: the content and campaign records do not exist until
 * Phase 9, and nothing is invented in their place.
 */
export function deskScope(role: Role, department: Department | null): DeskScope {
  if (role === "photo_editor") return { kinds: ["photos_to_edit"], label: "Photo editing", readOnly: false };
  if (role === "inspector") return { kinds: [...RESERVATIONS_KINDS, ...OPERATIONS_KINDS.filter((k) => k !== "photos_to_review")], label: "Review (read-only)", readOnly: true };
  if (role === "admin") return { kinds: [...new Set([...RESERVATIONS_KINDS, ...OPERATIONS_KINDS])], label: "All departments", readOnly: false };
  const dept = department === "reservations" || department === "operations" || department === "marketing" ? department : role;
  if (dept === "reservations") return { kinds: RESERVATIONS_KINDS, label: "Reservations", readOnly: false };
  if (dept === "operations") return { kinds: OPERATIONS_KINDS, label: "Operations", readOnly: false };
  return { kinds: [], label: "Marketing", readOnly: false };
}

// ---- The conditions (one function per source record) ------------------------

export type DeskLead = {
  id: string;
  name: string;
  status: string;
  next_followup_on: string | null;
  itinerary_status: string;
  assigned_to: string | null;
  created_at: string;
  last_followup_on: string | null;
  next_action: string | null;
};

export type DeskDay = {
  id: string;
  service_date: string;
  pickup_time: string | null;
  pickup_location: string | null;
  assigned_to: string | null;
  driver: string | null;
  guide: string | null;
  itinerary: string | null;
};

export type DeskBooking = {
  id: string;
  ref: string;
  status: string;
  customer: string;
  /** Only present for roles that may see prices. */
  total_cents: number | null;
  deposit_cents: number | null;
  itinerary_url: string | null;
  created_at: string;
  quoted_at: string | null;
  confirmed_at: string | null;
  days: DeskDay[];
  /** Number of itinerary activities on the booking (all days). */
  activities: number;
};

export type DeskPhoto = {
  job_id: string;
  ref: string;
  first_name: string;
  status: string;
  last_date: string | null;
  completed_at: string | null;
  editing_started_at: string | null;
  overdue: boolean;
};

const blank = (v: string | null | undefined) => !v || !v.trim();

function mk(
  partial: Omit<WorkItem, "ageDays" | "bucket" | "priority"> & { base: Priority; bucketOverride?: Bucket },
  today: string,
): WorkItem {
  const { base, bucketOverride, ...rest } = partial;
  const ageDays = ageInDays(rest.since, today);
  return { ...rest, ageDays, priority: withAging(base, ageDays), bucket: bucketOverride ?? bucketFor(rest.dueOn, today) };
}

/** An open lead's own conditions. `ownerName` resolves a lead's assigned person to a name, when readable. */
export function leadWork(
  leads: DeskLead[],
  quotedLeadIds: ReadonlySet<string>,
  me: string,
  ownerName: (id: string | null) => string,
  today: string,
): WorkItem[] {
  const out: WorkItem[] = [];
  for (const l of leads) {
    if (l.status !== "open") continue;
    const owner = l.assigned_to ? ownerName(l.assigned_to) : "Reservations team";
    const mine = l.assigned_to === me;
    const href = `/followups/${l.id}`;
    if (l.next_followup_on && l.next_followup_on <= today) {
      const late = Math.max(0, daysBetween(l.next_followup_on, today));
      out.push(mk({ key: `followup_due:${l.id}`, kind: "followup_due", title: l.name, detail: l.next_action?.trim() || KIND_ACTIONS.followup_due, href, owner, mine, dueOn: l.next_followup_on, since: l.next_followup_on, base: late === 0 ? "high" : priorityByLateness(late) }, today));
    } else if (!l.next_followup_on) {
      out.push(mk({ key: `lead_no_followup:${l.id}`, kind: "lead_no_followup", title: l.name, detail: "No next follow-up date is set", href, owner, mine, dueOn: null, since: (l.last_followup_on ?? l.created_at).slice(0, 10), base: "low" }, today));
    }
    if ((l.itinerary_status === "sent" || l.itinerary_status === "revised") && !quotedLeadIds.has(l.id)) {
      out.push(mk({ key: `lead_needs_quote:${l.id}`, kind: "lead_needs_quote", title: l.name, detail: "The itinerary was sent but no quote is recorded", href, owner, mine, dueOn: null, since: l.created_at.slice(0, 10), base: "normal" }, today));
    }
  }
  return out;
}

function firstDate(b: DeskBooking): string | null {
  const ds = b.days.map((d) => d.service_date).sort();
  return ds[0] ?? null;
}

/** Booking-level conditions for Reservations. A cancelled or completed booking has no work. */
export function bookingWork(bookings: DeskBooking[], today: string): WorkItem[] {
  const out: WorkItem[] = [];
  for (const b of bookings) {
    if (b.status === "cancelled" || b.status === "completed") continue;
    const first = firstDate(b);
    const until = first ? daysBetween(today, first) : null;
    const href = `/bookings/${b.ref}`;
    const owner = "Reservations team";
    const base = { href, owner, mine: false, title: `${b.customer} · ${b.ref}` };
    if (b.total_cents === 0) {
      out.push(mk({ ...base, key: `booking_no_price:${b.id}`, kind: "booking_no_price", detail: "The agreed price is still zero", dueOn: first, since: b.created_at.slice(0, 10), base: until === null ? "normal" : priorityByServiceDate(until) === "low" ? "normal" : priorityByServiceDate(until) }, today));
    }
    if (b.days.length === 0) {
      out.push(mk({ ...base, key: `booking_no_dates:${b.id}`, kind: "booking_no_dates", detail: "No service dates are set", dueOn: null, since: b.created_at.slice(0, 10), base: "normal" }, today));
    }
    if ((b.status === "inquiry" || b.status === "quoted") && (b.deposit_cents ?? 0) > 0) {
      out.push(mk({ ...base, key: `deposit_not_confirmed:${b.id}`, kind: "deposit_not_confirmed", detail: "A deposit is recorded but the booking is not Confirmed, so Operations cannot see it", dueOn: first, since: (b.quoted_at ?? b.created_at).slice(0, 10), base: until !== null && until <= 3 ? "urgent" : "high" }, today));
    }
    if (b.status === "quoted" && (b.deposit_cents ?? 0) === 0 && b.total_cents !== null) {
      out.push(mk({ ...base, key: `awaiting_deposit:${b.id}`, kind: "awaiting_deposit", detail: "Quote agreed; no deposit recorded yet", dueOn: first, since: (b.quoted_at ?? b.created_at).slice(0, 10), base: "normal", bucketOverride: "blocked", waitingOn: "The customer (deposit)" }, today));
    }
  }
  return out;
}

/** Confirmed bookings whose service is close: what is still missing for the day to run. */
export function operationsWork(bookings: DeskBooking[], today: string): WorkItem[] {
  const out: WorkItem[] = [];
  const horizon = addDays(today, SERVICE_HORIZON_DAYS);
  for (const b of bookings) {
    if (b.status !== "confirmed") continue;
    const owner = "Operations team";
    const href = `/bookings/${b.ref}`;
    const title = `${b.customer} · ${b.ref}`;
    const near = b.days.filter((d) => d.service_date >= today && d.service_date <= horizon).sort((a, c) => (a.service_date < c.service_date ? -1 : 1));
    for (const d of near) {
      const missing: string[] = [];
      if (!d.pickup_time) missing.push("pickup time");
      if (blank(d.pickup_location)) missing.push("pickup place");
      if (blank(d.assigned_to)) missing.push("who runs it");
      if (blank(d.driver)) missing.push("driver");
      if (blank(d.guide)) missing.push("guide");
      if (missing.length) {
        const until = daysBetween(today, d.service_date);
        out.push(mk({ key: `day_not_ready:${d.id}`, kind: "day_not_ready", title, detail: `${d.service_date}: missing ${missing.join(", ")}`, href: `/ops?date=${d.service_date}`, owner, mine: false, dueOn: d.service_date, since: (b.confirmed_at ?? b.created_at).slice(0, 10), base: priorityByServiceDate(until) }, today));
      }
    }
    if (near.length > 0) {
      const hasText = b.days.some((d) => !blank(d.itinerary));
      if (!hasText && b.activities === 0 && blank(b.itinerary_url)) {
        const until = daysBetween(today, near[0].service_date);
        out.push(mk({ key: `needs_itinerary:${b.id}`, kind: "needs_itinerary", title, detail: "No itinerary text, no activities and no itinerary link", href, owner, mine: false, dueOn: near[0].service_date, since: (b.confirmed_at ?? b.created_at).slice(0, 10), base: priorityByServiceDate(until) }, today));
      }
    }
  }
  return out;
}

/** The photo queue as this person's role receives it. */
export function photoWork(rows: DeskPhoto[], mode: "edit" | "review", today: string): WorkItem[] {
  const wanted = mode === "edit" ? ["waiting_for_editing", "editing"] : ["ready_for_review"];
  return rows
    .filter((r) => wanted.includes(r.status))
    .map((r) =>
      mk(
        {
          key: `${mode === "edit" ? "photos_to_edit" : "photos_to_review"}:${r.job_id}`,
          kind: mode === "edit" ? "photos_to_edit" : "photos_to_review",
          title: `${r.first_name} · ${r.ref}`,
          detail: r.status === "editing" ? "Editing in progress" : r.status === "ready_for_review" ? "Editing is finished" : "Waiting to be edited",
          href: `/photos`,
          owner: mode === "edit" ? "Photo editor" : "Photo review",
          mine: false,
          dueOn: r.overdue ? addDays(today, -1) : null,
          since: (r.editing_started_at ?? r.completed_at ?? r.last_date ?? null)?.slice(0, 10) ?? null,
          base: r.overdue ? "high" : "normal",
        },
        today,
      ),
    );
}

/**
 * Photos the Photo Editor has not finished: the booking's team is WAITING on
 * the editor, so they sit under "Waiting on others", never in anyone's overdue work.
 */
export function photosWithEditor(rows: DeskPhoto[], today: string): WorkItem[] {
  return rows
    .filter((r) => r.status === "waiting_for_editing" || r.status === "editing")
    .map((r) =>
      mk(
        {
          key: `photos_with_editor:${r.job_id}`,
          kind: "photos_with_editor",
          title: `${r.first_name} · ${r.ref}`,
          detail: r.status === "editing" ? "The editor is working on it" : "Not started yet",
          href: `/photos`,
          owner: "Photo editor",
          mine: false,
          dueOn: null,
          since: (r.editing_started_at ?? r.completed_at ?? r.last_date ?? null)?.slice(0, 10) ?? null,
          base: r.overdue ? "high" : "normal",
          bucketOverride: "blocked",
          waitingOn: "The photo editor",
        },
        today,
      ),
    );
}

/** One open mark as My Desk needs it (a WaitRow). */
export type DeskMark = Pick<WaitRow, "id" | "record_kind" | "record_id" | "record_label" | "on_label" | "note" | "set_by" | "set_at">;

/**
 * Records somebody has marked as waiting. A mark on a record that is finished (or that
 * this person can no longer read) is not shown, so a completed booking never lingers.
 * `statuses` is keyed `kind:id`; `nameOf` turns a person's id into a name.
 */
export function waitingWork(marks: DeskMark[], statuses: ReadonlyMap<string, string>, me: string, nameOf: (id: string) => string, today: string): WorkItem[] {
  return marks
    .filter((m) => isLiveRecord(m.record_kind, statuses.get(`${m.record_kind}:${m.record_id}`)))
    .map((m) =>
      mk(
        {
          key: `marked_waiting:${m.id}`,
          kind: "marked_waiting",
          title: m.record_label,
          detail: m.note?.trim() || KIND_ACTIONS.marked_waiting,
          href: waitHref(m.record_kind, m.record_id, m.record_label),
          owner: m.set_by === me ? "You" : nameOf(m.set_by),
          mine: m.set_by === me,
          dueOn: null,
          since: m.set_at.slice(0, 10),
          base: "normal",
          bucketOverride: "blocked",
          waitingOn: m.on_label,
        },
        today,
      ),
    );
}

// ---- Summaries -------------------------------------------------------------

export type WorkSummary = { open: number; overdue: number; dueToday: number; waiting: number; aging: number };

export function summarize(items: WorkItem[]): WorkSummary {
  const live = items.filter((i) => i.bucket !== "blocked");
  return {
    open: live.length,
    overdue: live.filter((i) => i.bucket === "overdue").length,
    dueToday: live.filter((i) => i.bucket === "today").length,
    waiting: items.filter((i) => i.bucket === "blocked").length,
    aging: live.filter((i) => i.ageDays >= AGING_DAYS).length,
  };
}

/** Group by kind in the order the kinds are declared, empty groups left out. */
export function groupByKind(items: WorkItem[]): { kind: WorkKind; items: WorkItem[] }[] {
  return WORK_KINDS.map((kind) => ({ kind, items: sortWork(items.filter((i) => i.kind === kind)) })).filter((g) => g.items.length > 0);
}

// ---- Quick actions ---------------------------------------------------------

export type QuickAction = { label: string; href: string };

/** Shortcuts by role. Only places the role can already open; the database still decides what they may do there. */
export function quickActions(role: Role, department: Department | null): QuickAction[] {
  if (role === "photo_editor") return [{ label: "Open the photo queue", href: "/photos" }, { label: "Daily objectives", href: "/desk/objectives" }, { label: "Messages", href: "/messages" }];
  const scope = deskScope(role, department).label;
  const out: QuickAction[] = [];
  if (role === "admin" || scope === "Reservations") out.push({ label: "Add a lead or booking", href: "/followups/new" }, { label: "Open Leads", href: "/leads" });
  if (role === "admin") out.push({ label: "Find a customer", href: "/customers" });
  if (role === "admin" || scope === "Operations") out.push({ label: "Today's services", href: "/ops" }, { label: "Manage suppliers", href: "/suppliers" });
  if (role === "inspector") out.push({ label: "Open Leads", href: "/leads" }, { label: "Completed Services", href: "/completed" });
  if (scope === "Marketing") out.push({ label: "Completed Services", href: "/completed" });
  out.push({ label: "Calendar", href: "/calendar" }, { label: "Tasks", href: "/tasks" }, { label: "Daily objectives", href: "/desk/objectives" });
  if (canSeeBookings(role)) out.push({ label: "Business overview", href: "/" });
  if (role === "admin") out.push({ label: "Assign a task", href: "/desk/assignments" }, { label: "Team workload", href: "/desk/workload" }, { label: "Team", href: "/team" });
  if (role === "inspector") out.push({ label: "Assigned tasks", href: "/desk/assignments" });
  if (role === "admin" || role === "inspector") out.push({ label: "Attendance", href: "/attendance" });
  if (role === "admin" || role === "inspector") out.push({ label: "Lead analytics", href: "/desk/analytics" });
  if (role !== "inspector") out.push({ label: "Messages", href: "/messages" });
  return out.filter((a, i, all) => all.findIndex((b) => b.href === a.href) === i);
}
