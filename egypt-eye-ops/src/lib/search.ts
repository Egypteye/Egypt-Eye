// Global search: what each role may search, decided BEFORE anything is queried.
//
// The search runs on the signed-in person's own database session, so the
// database's row rules filter every result as well. This list is a second,
// earlier gate: a role is never even asked about a kind it is not offered, so
// no hit, count or "no results" difference can reveal that a record exists.

import { canManageTeam, canSeeBookings, canSeeCalendar, canSeeCustomers, canSeeFollowups, type Role } from "./roles";

export const SEARCH_KINDS = ["bookings", "leads", "customers", "tasks", "team"] as const;
export type SearchKind = (typeof SEARCH_KINDS)[number];

export const SEARCH_KIND_LABELS: Record<SearchKind, string> = {
  bookings: "Bookings",
  leads: "Leads",
  customers: "Customers",
  tasks: "Tasks",
  team: "Team",
};

/** Which kinds of record this role may search. Empty means no search box at all. */
export function searchKindsFor(role: Role): SearchKind[] {
  const kinds: SearchKind[] = [];
  if (canSeeBookings(role)) kinds.push("bookings");
  if (canSeeFollowups(role)) kinds.push("leads");
  if (canSeeCustomers(role)) kinds.push("customers");
  if (canSeeCalendar(role)) kinds.push("tasks");
  if (canManageTeam(role)) kinds.push("team");
  return kinds;
}

export const MIN_QUERY = 2;
export const MAX_QUERY = 60;

/** What was typed, made safe for a filter string (no commas, brackets, wildcards or quotes). */
export function cleanQuery(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.replace(/[,()%*\\"_:]/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_QUERY);
}

/** Too short to search. */
export function tooShort(q: string): boolean {
  return q.length < MIN_QUERY;
}
