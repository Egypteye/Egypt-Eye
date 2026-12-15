import { addDays, daysBetween } from "./dates";
import { LEAD_STAGE_LABELS, leadStage, type LeadStage, type StageBooking } from "./leads";
import type { Lead } from "./types";

// The Leads page: one list of everything still being worked on, from the first
// message to the day of service. Pure functions (no database), so they can be
// checked offline. Nothing here is stored: every row is worked out from the lead
// and booking records that already exist, so the page can never disagree with them.

/** What a person can see in each tab. Completed work is not here: it lives in Completed Services. */
export const PIPELINE_VIEWS = ["progress", "confirmed"] as const;
export type PipelineView = (typeof PIPELINE_VIEWS)[number];

export const PIPELINE_VIEW_LABELS: Record<PipelineView, string> = {
  progress: "In Progress",
  confirmed: "Confirmed & Upcoming",
};

export const PIPELINE_VIEW_HELP: Record<PipelineView, string> = {
  progress: "Inquiries and quotes still being worked on. Nothing here is confirmed: no booking is confirmed until the deposit is received and someone marks it Confirmed.",
  confirmed: "Bookings that are confirmed and waiting for their date. They stay here until the service is done, then move to Completed Services.",
};

export function isPipelineView(value: unknown): value is PipelineView {
  return typeof value === "string" && (PIPELINE_VIEWS as readonly string[]).includes(value);
}

const PROGRESS_STAGES: readonly LeadStage[] = ["new", "conversation", "itinerary", "quoted", "deposit"];
const CONFIRMED_STAGES: readonly LeadStage[] = ["confirmed", "in_service"];
const CLOSED_STAGES: readonly LeadStage[] = ["lost", "cancelled"];

/** Which tab a stage belongs to. Completed work and closed records belong to neither. */
export function viewOfStage(stage: LeadStage): PipelineView | null {
  if (PROGRESS_STAGES.includes(stage)) return "progress";
  if (CONFIRMED_STAGES.includes(stage)) return "confirmed";
  return null;
}

export function isClosedStage(stage: LeadStage): boolean {
  return CLOSED_STAGES.includes(stage);
}

export type PipelineDay = {
  service_date: string;
  pickup_time: string | null;
  location: string | null;
  guide: string | null;
  driver: string | null;
  assigned_to: string | null;
};

/** The parts of a booking this page needs. Money is deliberately not here: the list shows "deposit recorded", not amounts. */
export type PipelineBooking = {
  id: string;
  ref: string;
  status: StageBooking["status"];
  client_name: string | null;
  client_phone: string | null;
  service_type: string | null;
  guests: number;
  source: string | null;
  deposit_cents: number;
  created_at: string;
  days: PipelineDay[];
};

export type PipelineRow = {
  key: string;
  /** "lead" = an inquiry with no booking yet; "booking" = a booking (with or without an inquiry record behind it). */
  kind: "lead" | "booking";
  leadId: string | null;
  ref: string | null;
  href: string;
  name: string;
  phone: string | null;
  stage: LeadStage;
  stageLabel: string;
  view: PipelineView | null;
  closed: boolean;
  source: string | null;
  service: string | null;
  destination: string | null;
  firstDate: string | null;
  lastDate: string | null;
  guests: number | null;
  ownerId: string | null;
  nextFollowupOn: string | null;
  nextAction: string | null;
  depositRecorded: boolean;
  /** Plain-language gaps, e.g. "No pickup time". Empty when nothing is missing. */
  missing: string[];
  /** Whose move it is: Reservations while it is being sold, Operations while confirmed work still has gaps. */
  waitingOn: "reservations" | "operations" | null;
  overdue: boolean;
  /** For sorting: when it was created. */
  createdAt: string;
};

const blank = (v: string | null | undefined): boolean => !v || !v.trim();

/** Gaps in a confirmed booking's days that Operations has to fill before the day. Cancelled days are never passed in. */
export function serviceGaps(days: PipelineDay[], today: string): string[] {
  const upcoming = days.filter((d) => d.service_date >= today);
  const gaps: string[] = [];
  if (upcoming.length === 0) return gaps;
  if (upcoming.some((d) => blank(d.pickup_time))) gaps.push("No pickup time");
  if (upcoming.some((d) => blank(d.guide))) gaps.push("No guide");
  if (upcoming.some((d) => blank(d.driver))) gaps.push("No driver");
  if (upcoming.some((d) => blank(d.location))) gaps.push("No location");
  return gaps;
}

/** Gaps in an inquiry that Reservations should fill. Only the things that block quoting or booking. */
export function inquiryGaps(lead: Pick<Lead, "phone" | "email" | "pax" | "interested_in" | "travel_timing" | "travel_date" | "next_followup_on" | "next_action" | "instagram">): string[] {
  const gaps: string[] = [];
  if (blank(lead.phone) && blank(lead.email) && blank(lead.instagram)) gaps.push("No contact details");
  if (!lead.pax) gaps.push("No guest count");
  if (blank(lead.interested_in)) gaps.push("No service chosen");
  if (blank(lead.travel_timing) && blank(lead.travel_date)) gaps.push("No travel date");
  if (blank(lead.next_followup_on)) gaps.push("No next follow-up");
  return gaps;
}

function stageBookingOf(b: PipelineBooking): StageBooking {
  const dates = b.days.map((d) => d.service_date).sort();
  return { status: b.status, deposit_cents: b.deposit_cents, first_date: dates[0] ?? null, last_date: dates[dates.length - 1] ?? null };
}

function destinationOf(days: PipelineDay[]): string | null {
  const seen: string[] = [];
  for (const d of [...days].sort((a, b) => a.service_date.localeCompare(b.service_date))) {
    const loc = d.location?.trim();
    if (loc && !seen.includes(loc)) seen.push(loc);
  }
  return seen.length ? seen.join(" · ") : null;
}

/**
 * One row per piece of work. A lead that already has a booking is shown ONCE, as the booking,
 * with the lead's owner and follow-up carried over; a lead with no booking is a lead row;
 * a booking made without an inquiry record is a booking row. Completed bookings are left out.
 */
export function buildPipeline(leads: Lead[], bookings: PipelineBooking[], today: string): PipelineRow[] {
  const bookingById = new Map(bookings.map((b) => [b.id, b]));
  const leadByBooking = new Map<string, Lead>();
  for (const l of leads) if (l.booking_id && bookingById.has(l.booking_id)) leadByBooking.set(l.booking_id, l);
  const rows: PipelineRow[] = [];

  for (const b of bookings) {
    if (b.status === "completed") continue;
    const lead = leadByBooking.get(b.id) ?? null;
    const sb = stageBookingOf(b);
    const stage = leadStage(lead ?? { status: "booked", last_followup_on: null, itinerary_status: "not_sent" }, sb, today);
    const view = viewOfStage(stage);
    const gaps = view === "confirmed" ? [...serviceGaps(b.days, today), ...(b.deposit_cents <= 0 ? ["No deposit recorded"] : [])] : lead ? inquiryGaps(lead) : [];
    const opsGaps = view === "confirmed" ? serviceGaps(b.days, today).length > 0 : false;
    const soon = sb.first_date !== null && sb.first_date >= today && daysBetween(today, sb.first_date) <= 2;
    rows.push({
      key: `booking:${b.id}`,
      kind: "booking",
      leadId: lead?.id ?? null,
      ref: b.ref,
      href: `/bookings/${b.ref}`,
      name: b.client_name ?? lead?.name ?? b.ref,
      phone: b.client_phone ?? lead?.phone ?? null,
      stage,
      stageLabel: LEAD_STAGE_LABELS[stage],
      view,
      closed: isClosedStage(stage),
      source: b.source ?? lead?.platform ?? null,
      service: b.service_type ?? lead?.interested_in ?? null,
      destination: destinationOf(b.days) ?? lead?.destinations ?? null,
      firstDate: sb.first_date,
      lastDate: sb.last_date,
      guests: b.guests,
      ownerId: lead?.assigned_to ?? null,
      nextFollowupOn: view === "progress" ? lead?.next_followup_on ?? null : null,
      nextAction: view === "progress" ? lead?.next_action ?? null : null,
      depositRecorded: b.deposit_cents > 0,
      missing: gaps,
      waitingOn: view === "progress" ? "reservations" : view === "confirmed" && opsGaps ? "operations" : null,
      overdue: view === "progress" ? Boolean(lead && lead.status === "open" && lead.next_followup_on && lead.next_followup_on < today) : opsGaps && soon,
      createdAt: b.created_at,
    });
  }

  for (const l of leads) {
    if (l.booking_id && bookingById.has(l.booking_id)) continue; // already shown as its booking
    // A lead marked booked whose booking we cannot read is not shown as an open inquiry.
    if (l.booking_id) continue;
    const stage = leadStage(l, null, today);
    const view = viewOfStage(stage);
    rows.push({
      key: `lead:${l.id}`,
      kind: "lead",
      leadId: l.id,
      ref: null,
      href: `/followups/${l.id}`,
      name: l.name,
      phone: l.phone,
      stage,
      stageLabel: LEAD_STAGE_LABELS[stage],
      view,
      closed: isClosedStage(stage),
      source: l.platform,
      service: l.interested_in,
      destination: l.destinations,
      firstDate: l.travel_date,
      lastDate: l.travel_date,
      guests: l.pax,
      ownerId: l.assigned_to,
      nextFollowupOn: l.status === "open" ? l.next_followup_on : null,
      nextAction: l.status === "open" ? l.next_action : null,
      depositRecorded: false,
      missing: l.status === "open" ? inquiryGaps(l) : [],
      waitingOn: l.status === "open" ? "reservations" : null,
      overdue: l.status === "open" && Boolean(l.next_followup_on && l.next_followup_on < today),
      createdAt: l.created_at,
    });
  }
  return rows;
}

export type PipelineFilters = {
  view: PipelineView;
  /** Also list records that were closed or cancelled (they are in neither tab by default). */
  closed?: boolean;
  q?: string;
  owner?: string; // user id, "none", or "" for everyone
  source?: string;
  service?: string;
  destination?: string;
  stage?: string;
  waitingOn?: string;
  from?: string;
  to?: string;
  missing?: boolean;
  overdue?: boolean;
};

const has = (hay: string | null | undefined, needle: string): boolean => (hay ?? "").toLowerCase().includes(needle.toLowerCase());

export function filterPipeline(rows: PipelineRow[], f: PipelineFilters): PipelineRow[] {
  const q = (f.q ?? "").trim();
  return rows.filter((r) => {
    if (f.closed) {
      if (!r.closed) return false;
    } else if (r.view !== f.view) return false;
    if (q && !(has(r.name, q) || has(r.ref, q) || has(r.phone, q) || has(r.service, q) || has(r.destination, q))) return false;
    if (f.owner === "none" ? r.ownerId !== null : f.owner ? r.ownerId !== f.owner : false) return false;
    if (f.source && (r.source ?? "") !== f.source) return false;
    if (f.service && !has(r.service, f.service)) return false;
    if (f.destination && !has(r.destination, f.destination)) return false;
    if (f.stage && r.stage !== f.stage) return false;
    if (f.waitingOn && r.waitingOn !== f.waitingOn) return false;
    // A date range matches when the work overlaps it. A row with no date never matches a range.
    if (f.from || f.to) {
      if (!r.firstDate) return false;
      const end = r.lastDate ?? r.firstDate;
      if (f.from && end < f.from) return false;
      if (f.to && r.firstDate > f.to) return false;
    }
    if (f.missing && r.missing.length === 0) return false;
    if (f.overdue && !r.overdue) return false;
    return true;
  });
}

/** Soonest-needed first: late work, then by date. */
export function sortPipeline(rows: PipelineRow[], view: PipelineView, today: string): PipelineRow[] {
  const by = (r: PipelineRow): string => {
    if (view === "confirmed") return r.firstDate && r.lastDate && r.firstDate <= today && today <= r.lastDate ? "0" : `1${r.firstDate ?? "9999-99-99"}`;
    return `${r.overdue ? "0" : "1"}${r.nextFollowupOn ?? "9999-99-99"}`;
  };
  return [...rows].sort((a, b) => by(a).localeCompare(by(b)) || b.createdAt.localeCompare(a.createdAt));
}

export function countByView(rows: PipelineRow[]): Record<PipelineView, number> & { closed: number } {
  const out = { progress: 0, confirmed: 0, closed: 0 };
  for (const r of rows) {
    if (r.view) out[r.view] += 1;
    else if (r.closed) out.closed += 1;
  }
  return out;
}

export function distinctOf(rows: PipelineRow[], pick: (r: PipelineRow) => string | null): string[] {
  return [...new Set(rows.map(pick).filter((v): v is string => Boolean(v && v.trim())))].sort((a, b) => a.localeCompare(b));
}

/** Convenience for the page: the end of the "next 7 days" window and similar. */
export const weekAhead = (today: string): string => addDays(today, 7);
