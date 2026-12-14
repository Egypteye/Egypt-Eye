import { addDays, dueBucket } from "./dates";
import { NEXT_ACTION_MAX } from "./options";
import type { Lead } from "./types";

// Pure helpers for the follow-up list (no database, no server-only code), so
// scripts/check.mts can test them directly.

export const LEAD_WHEN_OPTIONS = ["all", "overdue", "today", "week", "later", "none", "noaction"] as const;
export type LeadWhen = (typeof LEAD_WHEN_OPTIONS)[number];

export const LEAD_WHEN_LABELS: Record<LeadWhen, string> = {
  all: "Any date",
  overdue: "Overdue",
  today: "Today",
  week: "Next 7 days",
  later: "Later",
  none: "No date set",
  noaction: "No action set",
};

export function isLeadWhen(value: unknown): value is LeadWhen {
  return typeof value === "string" && (LEAD_WHEN_OPTIONS as readonly string[]).includes(value);
}

export type LeadGroups = Record<Exclude<LeadWhen, "all">, Lead[]>;

/** Sorts open records into the five boxes the list shows, keeping each box in the order given. */
export function groupLeads(rows: Lead[], today: string): LeadGroups {
  const weekEnd = addDays(today, 7);
  const groups: LeadGroups = { overdue: [], today: [], week: [], later: [], none: [], noaction: [] };
  for (const lead of rows) {
    // "No action set" cuts across the date boxes: any open record with nothing planned to do.
    if (lead.status === "open" && !lead.next_action?.trim()) groups.noaction.push(lead);
    const bucket = dueBucket(lead.next_followup_on, today);
    if (bucket === "overdue") groups.overdue.push(lead);
    else if (bucket === "today") groups.today.push(lead);
    else if (bucket === "none") groups.none.push(lead);
    else if ((lead.next_followup_on ?? "") <= weekEnd) groups.week.push(lead);
    else groups.later.push(lead);
  }
  return groups;
}

/** Keeps only the records in one box ("all" keeps everything). */
export function filterByWhen(rows: Lead[], when: string, today: string): Lead[] {
  if (!isLeadWhen(when) || when === "all") return rows;
  return groupLeads(rows, today)[when];
}

/**
 * Reads the optional "Next action" box. Empty means "nothing planned" and is
 * fine; the only rule is a sensible length.
 */
export function parseNextAction(raw: unknown): { value: string | null } | { error: string } {
  const value = String(raw ?? "").replace(/\s+/g, " ").trim();
  if (!value) return { value: null };
  if (value.length > NEXT_ACTION_MAX) return { error: `The next action is too long (${NEXT_ACTION_MAX} characters at most).` };
  return { value };
}

// ---------------------------------------------------------------------------
// Lifecycle stage
// ---------------------------------------------------------------------------

/**
 * The stage is COMPUTED from the lead and its booking, never stored, so it can
 * not disagree with the facts. Only two statuses are stored (the lead's and the
 * booking's). An inquiry never becomes "Confirmed" by itself: confirmation is a
 * booking status that someone sets, normally once the deposit has been received.
 */
export const LEAD_STAGES = ["new", "conversation", "itinerary", "quoted", "deposit", "confirmed", "in_service", "completed", "lost", "cancelled"] as const;
export type LeadStage = (typeof LEAD_STAGES)[number];

export const LEAD_STAGE_LABELS: Record<LeadStage, string> = {
  new: "New",
  conversation: "In conversation",
  itinerary: "Itinerary sent",
  quoted: "Quoted",
  deposit: "Deposit entered",
  confirmed: "Confirmed",
  in_service: "In service",
  completed: "Completed",
  lost: "Not going ahead",
  cancelled: "Cancelled",
};

export type StageBooking = {
  status: "inquiry" | "quoted" | "confirmed" | "completed" | "cancelled";
  deposit_cents: number;
  first_date: string | null;
  last_date: string | null;
};

export function leadStage(
  lead: Pick<Lead, "status" | "last_followup_on" | "itinerary_status">,
  booking: StageBooking | null,
  today: string,
): LeadStage {
  if (booking) {
    if (booking.status === "cancelled") return "cancelled";
    if (booking.status === "completed") return "completed";
    if (booking.status === "confirmed") {
      const inService = booking.first_date !== null && booking.first_date <= today && today <= (booking.last_date ?? booking.first_date);
      return inService ? "in_service" : "confirmed";
    }
    // Inquiry or quoted: a recorded deposit is a prompt to confirm, not a confirmation.
    if (booking.deposit_cents > 0) return "deposit";
    return "quoted";
  }
  if (lead.status === "closed") return "lost";
  if (lead.itinerary_status !== "not_sent") return "itinerary";
  if (lead.last_followup_on) return "conversation";
  return "new";
}

/** Follow-up outcomes (what the customer decided), as asked in the follow-up form. */
export const FOLLOWUP_OUTCOMES = ["ready", "again", "waiting", "not_interested", "other"] as const;
export type FollowupOutcome = (typeof FOLLOWUP_OUTCOMES)[number];
export const FOLLOWUP_OUTCOME_LABELS: Record<FollowupOutcome, string> = {
  ready: "Ready to book",
  again: "Follow up again",
  waiting: "Waiting for the customer",
  not_interested: "Not interested",
  other: "Other",
};
export function isFollowupOutcome(value: unknown): value is FollowupOutcome {
  return typeof value === "string" && (FOLLOWUP_OUTCOMES as readonly string[]).includes(value);
}
