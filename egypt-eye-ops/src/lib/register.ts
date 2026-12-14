// Pure helpers for the Central Booking Register: which dates a quick choice
// means, how an animal count is read, and the totals shown above the table.
// No database or framework in here, so scripts/check.mts can test it directly.

import { addDays, isIsoDate } from "./dates";
import { MAX_ANIMALS } from "./options";
import type { RegisterRow } from "./types";

export const REGISTER_RANGES = ["today", "next7", "month", "all"] as const;
export type RegisterRange = (typeof REGISTER_RANGES)[number];

export const REGISTER_RANGE_LABELS: Record<RegisterRange, string> = {
  today: "Today",
  next7: "Next 7 days",
  month: "This month",
  all: "All dates",
};

export function isRegisterRange(value: unknown): value is RegisterRange {
  return typeof value === "string" && (REGISTER_RANGES as readonly string[]).includes(value);
}

/** First and last day of the month that `today` is in. */
export function monthBounds(today: string): { from: string; to: string } {
  const [y, m] = today.split("-").map(Number);
  const first = `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-01`;
  const nextFirst = m === 12 ? `${String(y + 1).padStart(4, "0")}-01-01` : `${String(y).padStart(4, "0")}-${String(m + 1).padStart(2, "0")}-01`;
  return { from: first, to: addDays(nextFirst, -1) };
}

export type DateWindow = { from: string | null; to: string | null };

export function rangeDates(range: RegisterRange, today: string): DateWindow {
  switch (range) {
    case "today":
      return { from: today, to: today };
    case "next7":
      return { from: today, to: addDays(today, 6) };
    case "month":
      return monthBounds(today);
    default:
      return { from: null, to: null };
  }
}

/**
 * What dates to show. Typed dates win; otherwise a quick choice; with nothing
 * chosen at all the register opens on this month. A from-date later than the
 * to-date is swapped rather than silently showing nothing.
 */
export function resolveWindow(params: { from?: string; to?: string; range?: string }, today: string): DateWindow & { range: RegisterRange | "custom" } {
  const from = isIsoDate(params.from) ? params.from : null;
  const to = isIsoDate(params.to) ? params.to : null;
  if (from || to) {
    return from && to && from > to ? { from: to, to: from, range: "custom" } : { from, to, range: "custom" };
  }
  const range = isRegisterRange(params.range) ? params.range : "month";
  return { ...rangeDates(range, today), range };
}

/**
 * An animal count typed into a form: blank means none, otherwise a whole
 * number from 0 to 999. Returns null when it is not valid.
 */
export function parseAnimalCount(raw: unknown): number | null {
  const text = String(raw ?? "").trim();
  if (text === "") return 0;
  if (!/^\d{1,3}$/.test(text)) return null;
  const n = Number(text);
  return n <= MAX_ANIMALS ? n : null;
}

export type RegisterTotals = {
  bookings: number;
  guests: number;
  camels: number;
  horses: number;
  running_horses: number;
  photosPending: number;
  cancelled: number;
};

/** Cancelled bookings are listed but never counted: they are not happening. */
export function registerTotals(rows: readonly Pick<RegisterRow, "status" | "guests" | "camels" | "horses" | "running_horses" | "photo_status">[]): RegisterTotals {
  const t: RegisterTotals = { bookings: 0, guests: 0, camels: 0, horses: 0, running_horses: 0, photosPending: 0, cancelled: 0 };
  for (const r of rows) {
    if (r.status === "cancelled") {
      t.cancelled += 1;
      continue;
    }
    t.bookings += 1;
    t.guests += r.guests;
    t.camels += r.camels;
    t.horses += r.horses;
    t.running_horses += r.running_horses;
    if (r.photo_status === "pending") t.photosPending += 1;
  }
  return t;
}

/** "Fri, 4 Dec 2026" or a span "Thu, 3 Dec 2026 → Sat, 5 Dec 2026", given a formatter. */
export function dateSpan(first: string | null, last: string | null, format: (d: string) => string): string {
  if (!first) return "No date";
  if (!last || last === first) return format(first);
  return `${format(first)} → ${format(last)}`;
}
