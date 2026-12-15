import { addDays, daysBetween } from "./dates";

// Tasks that ADMIN assigns to a person, once or on a Daily / Weekly / Monthly
// schedule (My Desk phase D2). Pure helpers, no database, so scripts/check.mts
// can test them.
//
// An occurrence ("the Tuesday one", "the 31st") is COMPUTED from the schedule.
// It is never stored as a row, so a recurring task cannot be duplicated. The
// only stored fact is a completion: one row per occurrence date. The same
// schedule rules also exist in the database (ee_assignment_occurs, migration
// 016); supabase/tests/016_assignments_test.sql and scripts/check.mts test the
// same table of dates, so the two cannot drift apart unnoticed.

/**
 * The weekly day off. 0 = Sunday ... 6 = Saturday, as in Postgres.
 * NOT CONFIRMED by the business yet (the brief gives 7 h x 6 days, not which
 * day is off). Friday is the working assumption and it lives here and in
 * ee_default_day_off() in the database, nowhere else. The attendance phase
 * replaces it with a per-person setting.
 */
export const DAY_OFF = 5;

export const RECURRENCES = ["none", "daily", "weekly", "monthly"] as const;
export type Recurrence = (typeof RECURRENCES)[number];
export const RECURRENCE_LABELS: Record<Recurrence, string> = {
  none: "One time",
  daily: "Daily",
  weekly: "Weekly",
  monthly: "Monthly",
};

export const ASSIGNMENT_PRIORITIES = ["urgent", "high", "normal", "low"] as const;
export type AssignmentPriority = (typeof ASSIGNMENT_PRIORITIES)[number];
export const ASSIGNMENT_PRIORITY_LABELS: Record<AssignmentPriority, string> = {
  urgent: "Urgent",
  high: "High",
  normal: "Normal",
  low: "Low",
};
const PRIORITY_RANK: Record<AssignmentPriority, number> = { urgent: 0, high: 1, normal: 2, low: 3 };

export const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

export function isRecurrence(value: unknown): value is Recurrence {
  return typeof value === "string" && (RECURRENCES as readonly string[]).includes(value);
}
export function isAssignmentPriority(value: unknown): value is AssignmentPriority {
  return typeof value === "string" && (ASSIGNMENT_PRIORITIES as readonly string[]).includes(value);
}

export type Assignment = {
  id: string;
  title: string;
  description: string | null;
  assigned_to: string | null;
  start_on: string;
  due_on: string | null;
  ends_on: string | null;
  priority: AssignmentPriority;
  recurrence: Recurrence;
  weekday: number | null;
  month_day: number | null;
  status: "active" | "cancelled";
  created_at: string;
  cancelled_at: string | null;
};

export const ASSIGNMENT_COLUMNS =
  "id, title, description, assigned_to, start_on, due_on, ends_on, priority, recurrence, weekday, month_day, status, created_at, cancelled_at";

export type Completion = {
  id: string;
  assignment_id: string;
  occurrence_on: string;
  note: string | null;
  done_by: string | null;
  done_at: string;
  voided_at: string | null;
};

export const COMPLETION_COLUMNS = "id, assignment_id, occurrence_on, note, done_by, done_at, voided_at";

// ---- Calendar helpers (UTC arithmetic on plain date strings) ---------------

/** 0 = Sunday ... 6 = Saturday for a 'YYYY-MM-DD' date. */
export function weekdayOf(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** The date itself, or the next day if it is the day off. */
export function workingDayOnOrAfter(date: string): string {
  return weekdayOf(date) === DAY_OFF ? addDays(date, 1) : date;
}

/** The scheduled date of a monthly task in a given month (short months use their last day; a day off moves forward). */
function monthlyDate(year: number, month: number, monthDay: number): string {
  const day = Math.min(monthDay, daysInMonth(year, month));
  return workingDayOnOrAfter(`${year}-${pad(month)}-${pad(day)}`);
}

/** Does this assignment's schedule fall on this date? Mirrors ee_assignment_occurs() in the database. */
export function occursOn(
  a: Pick<Assignment, "recurrence" | "weekday" | "month_day" | "start_on" | "due_on" | "ends_on">,
  day: string,
): boolean {
  if (day < a.start_on) return false;
  if (a.recurrence === "none") return day === (a.due_on ?? a.start_on);
  if (a.ends_on && day > a.ends_on) return false;
  if (a.recurrence === "daily") return weekdayOf(day) !== DAY_OFF;
  if (a.recurrence === "weekly") return a.weekday !== null && a.weekday !== DAY_OFF && weekdayOf(day) === a.weekday;
  if (a.recurrence === "monthly") {
    if (a.month_day === null) return false;
    const [y, m] = day.split("-").map(Number);
    if (monthlyDate(y, m, a.month_day) === day) return true;
    // A day off at the very end of the previous month moves the date into this one.
    const py = m === 1 ? y - 1 : y;
    const pm = m === 1 ? 12 : m - 1;
    return monthlyDate(py, pm, a.month_day) === day;
  }
  return false;
}

/** Every occurrence date from `from` to `to` (inclusive). Bounded: at most 400 days are examined. */
export function occurrencesBetween(a: Assignment, from: string, to: string): string[] {
  const out: string[] = [];
  const span = Math.min(daysBetween(from, to), 400);
  for (let i = 0; i <= span; i++) {
    const day = addDays(from, i);
    if (occursOn(a, day)) out.push(day);
  }
  return out;
}

/** "Every day", "Every Sunday", "On the 31st of each month", "Once, due 10 Dec". */
export function scheduleLabel(a: Pick<Assignment, "recurrence" | "weekday" | "month_day" | "due_on" | "start_on">): string {
  if (a.recurrence === "daily") return "Every working day";
  if (a.recurrence === "weekly") return `Every ${a.weekday !== null ? WEEKDAY_NAMES[a.weekday] : "week"}`;
  if (a.recurrence === "monthly") return `On day ${a.month_day ?? "?"} of each month`;
  return "One time";
}

// ---- What a person has to do ----------------------------------------------

export type AssignedState = "overdue" | "today" | "upcoming";

export type AssignedItem = {
  /** assignment id + occurrence date: unique, so one occurrence can never be listed twice. */
  key: string;
  assignment: Assignment;
  occurrenceOn: string;
  state: AssignedState;
  done: boolean;
  /** Days late (0 when not late). */
  lateDays: number;
};

/** How far back a missed occurrence of a recurring task still shows on the person's own desk. */
export const LOOKBACK_DAYS = 7;

function itemFor(a: Assignment, day: string, today: string, done: boolean): AssignedItem {
  const state: AssignedState = day < today ? "overdue" : day === today ? "today" : "upcoming";
  return { key: `${a.id}:${day}`, assignment: a, occurrenceOn: day, state, done, lateDays: day < today ? daysBetween(day, today) : 0 };
}

/**
 * The occurrences that matter on a person's desk today: for a recurring task,
 * today and any missed day in the last few days; for a one-off, its single day
 * (open until done, however late). Cancelled tasks and tasks that have not
 * started yet are not listed. Done ones are kept (marked) for the same window,
 * so the person sees what they finished.
 */
export function deskAssignments(assignments: Assignment[], completions: Completion[], today: string): AssignedItem[] {
  const doneKeys = new Set(completions.filter((c) => c.voided_at === null).map((c) => `${c.assignment_id}:${c.occurrence_on}`));
  const items: AssignedItem[] = [];
  for (const a of assignments) {
    if (a.status !== "active" || a.start_on > today) continue;
    if (a.recurrence === "none") {
      const day = a.due_on ?? a.start_on;
      const done = doneKeys.has(`${a.id}:${day}`);
      // A finished one-off disappears after the window; an unfinished one never does.
      if (done && daysBetween(day, today) > LOOKBACK_DAYS) continue;
      items.push(itemFor(a, day, today, done));
      continue;
    }
    const from = a.start_on > addDays(today, -LOOKBACK_DAYS) ? a.start_on : addDays(today, -LOOKBACK_DAYS);
    for (const day of occurrencesBetween(a, from, today)) {
      items.push(itemFor(a, day, today, doneKeys.has(`${a.id}:${day}`)));
    }
  }
  return sortAssigned(items);
}

/** Open work first (late, then today, then later), most important first; finished work last. */
export function sortAssigned(items: AssignedItem[]): AssignedItem[] {
  const rank = (i: AssignedItem) => (i.done ? 9 : i.state === "overdue" ? 0 : i.state === "today" ? 1 : 2);
  return [...items].sort(
    (x, y) =>
      rank(x) - rank(y) ||
      PRIORITY_RANK[x.assignment.priority] - PRIORITY_RANK[y.assignment.priority] ||
      x.occurrenceOn.localeCompare(y.occurrenceOn) ||
      x.assignment.title.localeCompare(y.assignment.title),
  );
}

export function openAssigned(items: AssignedItem[]): AssignedItem[] {
  return items.filter((i) => !i.done);
}

export function countAssigned(items: AssignedItem[]): { overdue: number; today: number; open: number; done: number } {
  const open = openAssigned(items);
  return {
    overdue: open.filter((i) => i.state === "overdue").length,
    today: open.filter((i) => i.state === "today").length,
    open: open.length,
    done: items.length - open.length,
  };
}

/** Sub-sections of the "My tasks" card. Empty sections are left out. */
export function groupByRecurrence(items: AssignedItem[]): { recurrence: Recurrence; label: string; items: AssignedItem[] }[] {
  const order: Recurrence[] = ["daily", "weekly", "monthly", "none"];
  return order
    .map((recurrence) => ({
      recurrence,
      label: recurrence === "none" ? "One-time" : RECURRENCE_LABELS[recurrence],
      items: items.filter((i) => i.assignment.recurrence === recurrence),
    }))
    .filter((g) => g.items.length > 0);
}

// ---- What Admin sees --------------------------------------------------------

export type CompletionSummary = {
  /** Occurrences that have fallen due in the window. */
  due: number;
  done: number;
  /** Due before today and not done. */
  missed: number;
  /** Due today and not done yet. */
  openToday: number;
  /** Past occurrences and their state, newest first (for the history strip). */
  recent: { day: string; done: boolean }[];
};

/**
 * Admin's view of one assignment over the last `windowDays` days (default 30,
 * never earlier than the start date). A completion row that was voided does
 * not count, so a voided tick shows as missed again.
 */
export function summarizeAssignment(a: Assignment, completions: Completion[], today: string, windowDays = 30): CompletionSummary {
  const doneKeys = new Set(
    completions.filter((c) => c.assignment_id === a.id && c.voided_at === null).map((c) => c.occurrence_on),
  );
  const earliest = addDays(today, -windowDays);
  const from = a.start_on > earliest ? a.start_on : earliest;
  const days = a.start_on > today ? [] : a.recurrence === "none" ? [a.due_on ?? a.start_on] : occurrencesBetween(a, from, today);
  const summary: CompletionSummary = { due: 0, done: 0, missed: 0, openToday: 0, recent: [] };
  for (const day of days) {
    if (day > today) continue; // a future one-off has not fallen due
    const done = doneKeys.has(day);
    summary.due += 1;
    if (done) summary.done += 1;
    else if (day < today) summary.missed += 1;
    else summary.openToday += 1;
    summary.recent.push({ day, done });
  }
  summary.recent.sort((x, y) => y.day.localeCompare(x.day));
  return summary;
}
