import { DAY_OFF, WEEKDAY_NAMES, weekdayOf } from "./assignments";
import { OPS_TIMEZONE, addDays, daysBetween, isIsoDate, todayInCairo } from "./dates";
import type { Role } from "./roles";

// Attendance (My Desk phase D3). Pure rules and arithmetic, no database access,
// so every one of them can be checked offline (scripts/check.mts).
//
// Principles, all deliberate:
//   * A login is not attendance. A person checks in and out on purpose.
//   * Only FINISHED sessions count towards hours. A running session is shown
//     ("checked in at 09:02") but not added up until it is closed.
//   * A check-in left open for 16 hours is "stale": it counts for nothing and
//     only Admin can fix it. The system never guesses a check-out time.
//   * Expected hours are information, never enforced: 7 hours a working day,
//     six working days (42 hours) a week. No holidays or leave are recorded yet,
//     so a public holiday still shows as an expected day.
//   * The day off is a per-person setting (default Friday, DAY_OFF in
//     assignments.ts). The week runs from the day AFTER the person's day off,
//     so a Friday day off means a Saturday-to-Friday week. That needs no second
//     guess about which weekday a week "starts" on.

export const EXPECTED_DAY_MINUTES = 7 * 60;
export const WORKING_DAYS_PER_WEEK = 6;
export const EXPECTED_WEEK_MINUTES = EXPECTED_DAY_MINUTES * WORKING_DAYS_PER_WEEK;
/** Keep in step with ee_attendance_open_limit() in migration 019. */
export const STALE_AFTER_MS = 16 * 60 * 60 * 1000;

/** Who has attendance. Keep in step with ee_attendance_roles() in migration 019. */
const ATTENDANCE_ROLES: readonly Role[] = ["admin", "reservations", "operations", "marketing", "photo_editor"];

export function hasAttendance(role: Role): boolean {
  return ATTENDANCE_ROLES.includes(role);
}
/** Admin and the Inspector see everyone's attendance; the Inspector changes nothing. */
export function canSeeAllAttendance(role: Role): boolean {
  return role === "admin" || role === "inspector";
}
export function canCorrectAttendance(role: Role): boolean {
  return role === "admin";
}

export type AttendanceRow = {
  id: string;
  user_id: string;
  work_date: string;
  checked_in_at: string;
  checked_out_at: string | null;
  source: "self" | "admin";
  voided_at: string | null;
  void_reason: string | null;
};
export const ATTENDANCE_COLUMNS = "id, user_id, work_date, checked_in_at, checked_out_at, source, voided_at, void_reason";

export type AttendanceEdit = {
  id: string;
  attendance_id: string;
  kind: "add" | "correct" | "void";
  old_in: string | null;
  old_out: string | null;
  new_in: string | null;
  new_out: string | null;
  reason: string;
  by_user: string | null;
  at: string;
};
export const EDIT_COLUMNS = "id, attendance_id, kind, old_in, old_out, new_in, new_out, reason, by_user, at";
export const EDIT_LABELS: Record<AttendanceEdit["kind"], string> = { add: "Added by Admin", correct: "Corrected by Admin", void: "Voided by Admin" };

// ---------------------------------------------------------------------------
// Session state
// ---------------------------------------------------------------------------
export type SessionState = "done" | "running" | "stale" | "void";

export function sessionState(r: Pick<AttendanceRow, "checked_in_at" | "checked_out_at" | "voided_at">, nowMs: number): SessionState {
  if (r.voided_at) return "void";
  if (r.checked_out_at) return "done";
  return nowMs - Date.parse(r.checked_in_at) >= STALE_AFTER_MS ? "stale" : "running";
}

/** Whole minutes of a finished, live session; everything else counts for nothing. */
export function countedMinutes(r: AttendanceRow, nowMs: number): number {
  if (sessionState(r, nowMs) !== "done") return 0;
  return Math.max(0, Math.floor((Date.parse(r.checked_out_at as string) - Date.parse(r.checked_in_at)) / 60_000));
}

/** The session a person is in right now, if any (not stale, not void). */
export function runningSession(rows: AttendanceRow[], nowMs: number): AttendanceRow | null {
  const open = rows.filter((r) => sessionState(r, nowMs) === "running").sort((a, b) => b.checked_in_at.localeCompare(a.checked_in_at));
  return open[0] ?? null;
}

export function staleSessions(rows: AttendanceRow[], nowMs: number): AttendanceRow[] {
  return rows.filter((r) => sessionState(r, nowMs) === "stale");
}

// ---------------------------------------------------------------------------
// Days off, weeks and months
// ---------------------------------------------------------------------------
export function dayOffOf(setting: number | null | undefined): number {
  return typeof setting === "number" && setting >= 0 && setting <= 6 ? setting : DAY_OFF;
}

/** The 7-day week containing `date`: it begins the day after the day off. */
export function weekRange(date: string, dayOff: number): { from: string; to: string } {
  const startDow = (dayOff + 1) % 7;
  const back = (weekdayOf(date) - startDow + 7) % 7;
  const from = addDays(date, -back);
  return { from, to: addDays(from, 6) };
}

export function monthRange(date: string): { from: string; to: string } {
  const from = `${date.slice(0, 7)}-01`;
  const [y, m] = date.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from, to: `${date.slice(0, 7)}-${String(last).padStart(2, "0")}` };
}

export function workingDaysIn(from: string, to: string, dayOff: number): number {
  let n = 0;
  const span = daysBetween(from, to);
  for (let i = 0; i <= span; i += 1) if (weekdayOf(addDays(from, i)) !== dayOff) n += 1;
  return n;
}

export type Period = "today" | "week" | "month";
export const PERIODS: readonly Period[] = ["today", "week", "month"];
export const PERIOD_LABELS: Record<Period, string> = { today: "Today", week: "This week", month: "This month" };
export function isPeriod(value: unknown): value is Period {
  return typeof value === "string" && (PERIODS as readonly string[]).includes(value);
}

export function periodRange(period: Period, today: string, dayOff: number): { from: string; to: string } {
  if (period === "today") return { from: today, to: today };
  return period === "week" ? weekRange(today, dayOff) : monthRange(today);
}

export type Totals = {
  workedMinutes: number;
  expectedMinutes: number;
  /** Expected minus worked, never below zero. Display only. */
  remainingMinutes: number;
  /** Worked minus expected, never below zero. Display only. */
  extraMinutes: number;
  sessions: number;
  workingDays: number;
};

/** Totals for one person over a date range (by the date the session began). */
export function totalsFor(rows: AttendanceRow[], from: string, to: string, dayOff: number, nowMs: number): Totals {
  let workedMinutes = 0;
  let sessions = 0;
  for (const r of rows) {
    if (r.work_date < from || r.work_date > to) continue;
    const m = countedMinutes(r, nowMs);
    if (m > 0 || sessionState(r, nowMs) === "done") sessions += 1;
    workedMinutes += m;
  }
  const workingDays = workingDaysIn(from, to, dayOff);
  const expectedMinutes = workingDays * EXPECTED_DAY_MINUTES;
  return {
    workedMinutes,
    expectedMinutes,
    remainingMinutes: Math.max(0, expectedMinutes - workedMinutes),
    extraMinutes: Math.max(0, workedMinutes - expectedMinutes),
    sessions,
    workingDays,
  };
}

// ---------------------------------------------------------------------------
// Formatting (Cairo time)
// ---------------------------------------------------------------------------
/** 425 -> "7h 05m". Under an hour: "45m". Zero: "0m". */
export function formatMinutes(total: number): string {
  const m = Math.max(0, Math.round(total));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return `${r}m`;
  return `${h}h ${String(r).padStart(2, "0")}m`;
}

export function cairoTime(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: OPS_TIMEZONE, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));
}

export function cairoDate(iso: string): string {
  return todayInCairo(new Date(iso));
}

/** "09:02" for display; also the format the correction form uses. */
export function sessionLabel(r: Pick<AttendanceRow, "checked_in_at" | "checked_out_at">): string {
  return `${cairoTime(r.checked_in_at)} to ${r.checked_out_at ? cairoTime(r.checked_out_at) : "still open"}`;
}

export function dayOffLabel(dayOff: number): string {
  return WEEKDAY_NAMES[dayOffOf(dayOff)];
}

// ---------------------------------------------------------------------------
// Cairo local date + time -> the exact instant (for Admin's add / correct form)
// ---------------------------------------------------------------------------
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

function cairoOffsetMinutes(atMs: number): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: OPS_TIMEZONE,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(atMs));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return Math.round((asUtc - Math.floor(atMs / 1000) * 1000) / 60_000);
}

/** "2026-12-14" + "09:30" in Cairo -> ISO instant, or null if either part is not valid. Daylight saving is handled by asking the platform for the offset on that very day. */
export function cairoToIso(date: string, time: string): string | null {
  if (!isIsoDate(date) || !TIME.test(time)) return null;
  const [y, mo, d] = date.split("-").map(Number);
  const [h, mi] = time.split(":").map(Number);
  const wall = Date.UTC(y, mo - 1, d, h, mi);
  // Two passes settle the offset even right next to a clock change.
  let guess = wall - cairoOffsetMinutes(wall) * 60_000;
  guess = wall - cairoOffsetMinutes(guess) * 60_000;
  return new Date(guess).toISOString();
}
