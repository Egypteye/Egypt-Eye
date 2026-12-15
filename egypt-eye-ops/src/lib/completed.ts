import { addDays } from "./dates";
import { monthBounds } from "./register";

// Completed Services: a VIEW of the booking and service-day records, never a store of its own.
// A service day counts as completed when it carries a completion stamp (migration 018), or when
// its booking was already marked completed before per-day completion existed. Nothing is copied.

export type CompletedRow = {
  dayId: string;
  ref: string;
  bookingStatus: string;
  /** Full name for the roles that may see it; first name only for the restricted view. */
  customer: string;
  serviceDate: string;
  serviceType: string | null;
  destination: string | null;
  source: string | null;
  guests: number | null;
  people: string[];
  photoStatus: "pending" | "delivered";
  /** "2026-12-03T…" when the day was individually completed; null for days closed with the whole booking the old way. */
  completedAt: string | null;
  completedBy: string | null;
  /** True when the booking itself is finished (every day done). */
  bookingDone: boolean;
  /** Days of this booking that have not been completed yet (0 when bookingDone). */
  daysLeft: number;
  camels: number;
  horses: number;
  runningHorses: number;
};

export type CompletedFilters = {
  q?: string;
  source?: string;
  service?: string;
  destination?: string;
  person?: string;
  photos?: string;
  /** "partial" = only days of bookings still open; "done" = only bookings fully finished. */
  scope?: string;
};

const has = (hay: string | null | undefined, needle: string): boolean => (hay ?? "").toLowerCase().includes(needle.toLowerCase());

export function filterCompleted(rows: CompletedRow[], f: CompletedFilters): CompletedRow[] {
  const q = (f.q ?? "").trim();
  return rows.filter((r) => {
    if (q && !(has(r.customer, q) || has(r.ref, q) || has(r.serviceType, q) || has(r.destination, q))) return false;
    if (f.source && (r.source ?? "") !== f.source) return false;
    if (f.service && (r.serviceType ?? "") !== f.service) return false;
    if (f.destination && !has(r.destination, f.destination)) return false;
    if (f.person && !r.people.some((p) => p === f.person)) return false;
    if (f.photos && r.photoStatus !== f.photos) return false;
    if (f.scope === "partial" && r.bookingDone) return false;
    if (f.scope === "done" && !r.bookingDone) return false;
    return true;
  });
}

export type CompletedTotals = { services: number; bookings: number; guests: number; camels: number; horses: number; runningHorses: number; photosPending: number; stillOpen: number };

/** Guests and animals are counted once per booking, however many of its days fall in the window. */
export function completedTotals(rows: CompletedRow[]): CompletedTotals {
  const seen = new Set<string>();
  const t: CompletedTotals = { services: rows.length, bookings: 0, guests: 0, camels: 0, horses: 0, runningHorses: 0, photosPending: 0, stillOpen: 0 };
  for (const r of rows) {
    if (seen.has(r.ref)) continue;
    seen.add(r.ref);
    t.bookings += 1;
    t.guests += r.guests ?? 0;
    t.camels += r.camels;
    t.horses += r.horses;
    t.runningHorses += r.runningHorses;
    if (r.photoStatus === "pending") t.photosPending += 1;
    if (!r.bookingDone) t.stillOpen += 1;
  }
  return t;
}

export type CompletedWindow = { from: string | null; to: string | null; label: string; month: string | null; prev: string | null; next: string | null };

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return `${NAMES[m - 1]} ${y}`;
}

function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number);
  const idx = y * 12 + (m - 1) + by;
  return `${String(Math.floor(idx / 12)).padStart(4, "0")}-${String((idx % 12) + 1).padStart(2, "0")}`;
}

/**
 * Which dates to show. Typed dates win, then "all dates", then a month (browse back and forward
 * through history); with nothing chosen it opens on the current month. A backwards range is swapped.
 */
export function resolveCompletedWindow(p: { month?: string; from?: string; to?: string; all?: string }, today: string): CompletedWindow {
  const iso = (v?: string): string | null => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
  const from = iso(p.from);
  const to = iso(p.to);
  if (from || to) {
    const [a, b] = from && to && from > to ? [to, from] : [from, to];
    return { from: a, to: b, label: a && b ? `${a} to ${b}` : a ? `From ${a}` : `Up to ${b}`, month: null, prev: null, next: null };
  }
  if (p.all === "1") return { from: null, to: null, label: "All dates", month: null, prev: null, next: null };
  const month = p.month && MONTH_RE.test(p.month) ? p.month : today.slice(0, 7);
  const bounds = monthBounds(`${month}-01`);
  return { from: bounds.from, to: bounds.to, label: monthLabel(month), month, prev: shiftMonth(month, -1), next: shiftMonth(month, 1) };
}

/** The first day a window would show if it ran to today; used only to keep the window helpers honest in checks. */
export const dayBefore = (d: string): string => addDays(d, -1);
