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
