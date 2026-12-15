import { addDays, isIsoDate } from "./dates";

// Pure calendar helpers: no database and no server-only code, so
// scripts/check.mts can test them directly. Dates are 'YYYY-MM-DD' strings,
// never JavaScript Dates, for the reasons given in dates.ts.
//
// The calendar is a UNION of things that already live on their own records
// (follow-up dates, confirmed service days, tasks, company events, customer
// birthdays). Nothing is copied into a "calendar table", so a date can never be
// out of step with the record it came from.

export type CalendarKind = "followup" | "task" | "service" | "event" | "birthday";

export const KIND_LABELS: Record<CalendarKind, string> = {
  followup: "Follow-up",
  task: "Task",
  service: "Service",
  event: "Event",
  birthday: "Birthday",
};

export type CalendarItem = {
  id: string;
  date: string;
  /** 'HH:MM', or null for an all-day item. */
  time: string | null;
  kind: CalendarKind;
  title: string;
  detail: string | null;
  /** Where clicking the item goes (the record it comes from). */
  href: string | null;
  /** A finished task, shown struck through. */
  done: boolean;
  /** Services only: where in its life this day is. */
  state?: ServiceState;
  /** Services only: what is still missing before the day (empty when complete). */
  gaps?: string[];
  /** Services only, used by the filters. */
  facts?: ServiceFacts;
};

/** Where a service day is in its life. 'overdue' = the date has passed and nobody recorded it as completed. */
export type ServiceState = "upcoming" | "today" | "overdue" | "done";

export const SERVICE_STATE_LABELS: Record<ServiceState, string> = {
  upcoming: "Upcoming",
  today: "Today",
  overdue: "Not recorded as completed",
  done: "Completed",
};

export type ServiceFacts = {
  status: "confirmed" | "completed";
  destination: string | null;
  serviceType: string | null;
  guide: string | null;
  driver: string | null;
  guests: number;
};

export const CALENDAR_VIEWS = ["month", "week", "day", "agenda"] as const;
export type CalendarView = (typeof CALENDAR_VIEWS)[number];

export function parseView(value: unknown): CalendarView {
  return typeof value === "string" && (CALENDAR_VIEWS as readonly string[]).includes(value) ? (value as CalendarView) : "month";
}

/**
 * The first day of the calendar week: 0 = Sunday, 1 = Monday, 6 = Saturday.
 * Still to be confirmed with the business, so it lives in exactly one place.
 */
export const WEEK_STARTS_ON = 1;

/** How many days the agenda list covers. */
export const AGENDA_DAYS = 31;

function weekday(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function startOfWeek(date: string, weekStart: number = WEEK_STARTS_ON): string {
  const back = (weekday(date) - weekStart + 7) % 7;
  return addDays(date, -back);
}

export function weekDates(date: string, weekStart: number = WEEK_STARTS_ON): string[] {
  const first = startOfWeek(date, weekStart);
  return Array.from({ length: 7 }, (_, i) => addDays(first, i));
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function firstOfMonth(date: string): string {
  return `${date.slice(0, 8)}01`;
}

export function lastOfMonth(date: string): string {
  const y = Number(date.slice(0, 4));
  const m = Number(date.slice(5, 7));
  return `${date.slice(0, 8)}${String(daysInMonth(y, m)).padStart(2, "0")}`;
}

/** The same day in the next (or previous) month, clamped to that month's length. */
export function shiftMonth(date: string, months: number): string {
  const y = Number(date.slice(0, 4));
  const m = Number(date.slice(5, 7)) - 1 + months;
  const year = y + Math.floor(m / 12);
  const month = ((m % 12) + 12) % 12;
  const day = Math.min(Number(date.slice(8, 10)), daysInMonth(year, month + 1));
  return `${String(year).padStart(4, "0")}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export type MonthGrid = { weeks: string[][]; month: string; first: string; last: string };

/** The weeks that cover a month, padded with the neighbouring months' days. */
export function monthGrid(date: string, weekStart: number = WEEK_STARTS_ON): MonthGrid {
  const first = firstOfMonth(date);
  const last = lastOfMonth(date);
  const start = startOfWeek(first, weekStart);
  const end = weekDates(last, weekStart)[6];
  const weeks: string[][] = [];
  for (let d = start; d <= end; d = addDays(d, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(d, i)));
  }
  return { weeks, month: date.slice(0, 7), first, last };
}

/** The first and last date a view needs data for. */
export function viewRange(view: CalendarView, date: string): { from: string; to: string } {
  if (view === "day") return { from: date, to: date };
  if (view === "week") {
    const w = weekDates(date);
    return { from: w[0], to: w[6] };
  }
  if (view === "agenda") return { from: date, to: addDays(date, AGENDA_DAYS - 1) };
  const g = monthGrid(date);
  return { from: g.weeks[0][0], to: g.weeks[g.weeks.length - 1][6] };
}

/** The date to move to for "previous" (-1) or "next" (1). */
export function shiftView(view: CalendarView, date: string, direction: -1 | 1): string {
  if (view === "day") return addDays(date, direction);
  if (view === "week") return addDays(date, 7 * direction);
  if (view === "agenda") return addDays(date, AGENDA_DAYS * direction);
  return shiftMonth(firstOfMonth(date), direction);
}

/** A readable heading for what is being shown, e.g. "December 2026". */
export function viewTitle(view: CalendarView, date: string): string {
  const fmt = (d: string, opts: Intl.DateTimeFormatOptions) => {
    const [y, m, day] = d.split("-").map(Number);
    return new Intl.DateTimeFormat("en-GB", { ...opts, timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, day)));
  };
  if (view === "month") return fmt(date, { month: "long", year: "numeric" });
  if (view === "day") return fmt(date, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const { from, to } = viewRange(view, date);
  return `${fmt(from, { day: "numeric", month: "short" })} to ${fmt(to, { day: "numeric", month: "short", year: "numeric" })}`;
}

const KIND_ORDER: Record<CalendarKind, number> = { service: 0, followup: 1, task: 2, event: 3, birthday: 4 };

/** Items for one date: timed ones first by time, then the all-day ones by kind. */
export function sortItems(items: CalendarItem[]): CalendarItem[] {
  return [...items].sort((a, b) => {
    if (a.time && b.time) return a.time.localeCompare(b.time) || a.title.localeCompare(b.title);
    if (a.time) return -1;
    if (b.time) return 1;
    return KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.title.localeCompare(b.title);
  });
}

export function groupByDate(items: CalendarItem[]): Map<string, CalendarItem[]> {
  const map = new Map<string, CalendarItem[]>();
  for (const item of items) {
    const list = map.get(item.date);
    if (list) list.push(item);
    else map.set(item.date, [item]);
  }
  for (const [date, list] of map) map.set(date, sortItems(list));
  return map;
}

/** Keeps the items that fall inside [from, to], dropping anything with a malformed date. */
export function withinRange(items: CalendarItem[], from: string, to: string): CalendarItem[] {
  return items.filter((i) => isIsoDate(i.date) && i.date >= from && i.date <= to);
}

export type BirthdayRow = { id: string; name: string; birth_date: string | null };

/**
 * Customer birthdays that fall in [from, to]. Computed here on every view; no
 * event rows exist, so there is nothing to duplicate each year. A 29 February
 * birthday is shown on 28 February in a year that has no 29th. The age is shown
 * only when the stored year is plausible.
 */
export function birthdaysBetween(rows: BirthdayRow[], from: string, to: string, linkToCustomer = true): CalendarItem[] {
  if (!isIsoDate(from) || !isIsoDate(to) || to < from) return [];
  const out: CalendarItem[] = [];
  const y0 = Number(from.slice(0, 4));
  const y1 = Number(to.slice(0, 4));
  for (const r of rows) {
    if (!r.birth_date || !isIsoDate(r.birth_date)) continue;
    const birthYear = Number(r.birth_date.slice(0, 4));
    const monthDay = r.birth_date.slice(5);
    for (let y = y0; y <= y1; y += 1) {
      const date = monthDay === "02-29" && !isLeapYear(y) ? `${String(y).padStart(4, "0")}-02-28` : `${String(y).padStart(4, "0")}-${monthDay}`;
      if (date < from || date > to) continue;
      const age = y - birthYear;
      out.push({
        id: `birthday-${r.id}-${date}`,
        date,
        time: null,
        kind: "birthday",
        title: `${r.name}'s birthday`,
        detail: birthYear >= 1900 && age > 0 && age < 120 ? `Turns ${age}` : null,
        href: linkToCustomer ? `/customers/${r.id}` : null,
        done: false,
      });
    }
  }
  return out;
}
