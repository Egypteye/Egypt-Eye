// Dates in this app are plain 'YYYY-MM-DD' strings, exactly as the database
// stores a `date`. They are never turned into a Date and back for arithmetic,
// because that silently involves the server's timezone: new Date("2026-10-21")
// is midnight UTC and formats back as the 20th anywhere west of London. A day
// sheet that is off by one is a driver sent on the wrong morning.

export const OPS_TIMEZONE = "Africa/Cairo";
export const MAX_BOOKING_DAYS = 60;

const ISO = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !ISO.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const probe = new Date(Date.UTC(y, m - 1, d));
  // Rejects 2026-02-30 and friends: only a real date survives the round trip.
  return probe.getUTCFullYear() === y && probe.getUTCMonth() === m - 1 && probe.getUTCDate() === d;
}

/**
 * Today in Cairo, not today on the server. Vercel runs in UTC, so between
 * midnight and 2-3am Cairo time the server's own date is still "yesterday".
 * en-CA is used because its short date format is already YYYY-MM-DD.
 */
export function todayInCairo(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: OPS_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  const [fy, fm, fd] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000);
}

function utcDate(date: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/** "Mon, 19 Oct 2026" — day first, month spelled out, never ambiguous. */
export function formatDate(date: string): string {
  if (!isIsoDate(date)) return date;
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(utcDate(date));
}

export function weekdayShort(date: string): string {
  return new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" }).format(utcDate(date));
}

export function dayOfMonth(date: string): number {
  return Number(date.slice(8, 10));
}

/** Postgres returns 'HH:MM:SS'; a pickup time only ever needs 'HH:MM'. */
export function formatTime(time: string | null | undefined): string | null {
  if (!time) return null;
  const match = /^(\d{2}):(\d{2})/.exec(time);
  return match ? `${match[1]}:${match[2]}` : time;
}

// ---------------------------------------------------------------------------
// Follow-up reminders
// ---------------------------------------------------------------------------

export type DueBucket = "overdue" | "today" | "upcoming" | "none";

/** Where a follow-up date sits relative to today. No date at all is its own bucket. */
export function dueBucket(next: string | null | undefined, today: string): DueBucket {
  if (!next || !isIsoDate(next)) return "none";
  if (next < today) return "overdue";
  if (next === today) return "today";
  return "upcoming";
}

/** "Today", "Tomorrow", "In 5 days", "3 days overdue", "No date set". */
export function dueLabel(next: string | null | undefined, today: string): string {
  const bucket = dueBucket(next, today);
  if (bucket === "none" || !next) return "No date set";
  const n = daysBetween(today, next);
  if (bucket === "today") return "Today";
  if (bucket === "overdue") return `${-n} ${-n === 1 ? "day" : "days"} overdue`;
  return n === 1 ? "Tomorrow" : `In ${n} days`;
}

/** The quick choices for "next follow-up", as days from today. */
export const NEXT_PRESET_DAYS = [1, 2, 3, 7, 14, 30] as const;

/**
 * Works out the next follow-up date from the two form controls: a quick choice
 * ("In 3 days") or "Pick a date". Today and later only: a reminder in the past
 * would be overdue the moment it was saved.
 */
export function resolveNextDate(
  preset: string,
  dateInput: string,
  today: string,
): { date: string } | { error: string } {
  if (preset === "date") {
    if (!isIsoDate(dateInput)) return { error: "Pick the date for the next follow-up." };
    if (dateInput < today) return { error: "The next follow-up can't be in the past." };
    return { date: dateInput };
  }
  const days = Number(preset);
  if ((NEXT_PRESET_DAYS as readonly number[]).includes(days)) return { date: addDays(today, days) };
  return { error: "Choose when to follow up next." };
}

/** An error message for a first/last day pair, or null if it is fine. */
export function checkDateRange(start: string, end: string): string | null {
  if (!isIsoDate(start)) return "Enter a valid first day.";
  if (!isIsoDate(end)) return "Enter a valid last day.";
  const span = daysBetween(start, end);
  if (span < 0) return "The last day cannot be before the first day.";
  if (span + 1 > MAX_BOOKING_DAYS) return `That is ${span + 1} days. Check the dates.`;
  return null;
}
