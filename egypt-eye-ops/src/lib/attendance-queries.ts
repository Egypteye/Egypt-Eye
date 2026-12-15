import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { ATTENDANCE_COLUMNS, EDIT_COLUMNS, dayOffOf, type AttendanceEdit, type AttendanceRow } from "./attendance";

// Reads for attendance. Everything goes through the signed-in person's own
// session, so row-level security decides what comes back: a person gets only
// their own sessions; Admin and the Inspector get everyone's. Nothing here
// writes: check-in, check-out and corrections are database functions.

export type AttendancePerson = { user_id: string; name: string; role: string; active: boolean };

/** Sessions of one person that began on or after `from`, plus any still-open one however old (a forgotten check-out must stay visible). */
export async function sessionsFor(db: SupabaseClient, userId: string, from: string): Promise<AttendanceRow[]> {
  const [recent, open] = await Promise.all([
    db.from("ee_attendance").select(ATTENDANCE_COLUMNS).eq("user_id", userId).gte("work_date", from).order("checked_in_at", { ascending: false }).limit(500),
    db.from("ee_attendance").select(ATTENDANCE_COLUMNS).eq("user_id", userId).is("checked_out_at", null).is("voided_at", null).limit(50),
  ]);
  if (recent.error) throw recent.error;
  if (open.error) throw open.error;
  const byId = new Map<string, AttendanceRow>();
  for (const r of [...((recent.data ?? []) as AttendanceRow[]), ...((open.data ?? []) as AttendanceRow[])]) byId.set(r.id, r);
  return [...byId.values()].sort((a, b) => b.checked_in_at.localeCompare(a.checked_in_at));
}

/** The person's day off (their setting, or the default when none is set). */
export async function dayOffFor(db: SupabaseClient, userId: string): Promise<number> {
  const { data, error } = await db.from("ee_attendance_settings").select("day_off").eq("user_id", userId).maybeSingle();
  if (error) throw error;
  return dayOffOf((data as { day_off: number } | null)?.day_off);
}

/** For the My Desk card: today's state, never throws (a failed read is reported, not shown as "not checked in"). */
export async function myAttendance(
  db: SupabaseClient,
  userId: string,
  monthFrom: string,
): Promise<{ rows: AttendanceRow[]; dayOff: number; failed: boolean }> {
  try {
    const [rows, dayOff] = await Promise.all([sessionsFor(db, userId, monthFrom), dayOffFor(db, userId)]);
    return { rows, dayOff, failed: false };
  } catch {
    return { rows: [], dayOff: dayOffOf(null), failed: true };
  }
}

/** Admin and the Inspector: everyone who has attendance, everyone's sessions since `from`, every day-off setting. */
export async function attendanceOverview(
  db: SupabaseClient,
  from: string,
): Promise<{ people: AttendancePerson[]; rows: AttendanceRow[]; dayOffs: Map<string, number> }> {
  const [people, rows, open, settings] = await Promise.all([
    db.rpc("ee_attendance_people"),
    db.from("ee_attendance").select(ATTENDANCE_COLUMNS).gte("work_date", from).order("checked_in_at", { ascending: false }).limit(5000),
    db.from("ee_attendance").select(ATTENDANCE_COLUMNS).is("checked_out_at", null).is("voided_at", null).limit(500),
    db.from("ee_attendance_settings").select("user_id, day_off"),
  ]);
  if (people.error) throw people.error;
  if (rows.error) throw rows.error;
  if (open.error) throw open.error;
  if (settings.error) throw settings.error;
  const byId = new Map<string, AttendanceRow>();
  for (const r of [...((rows.data ?? []) as AttendanceRow[]), ...((open.data ?? []) as AttendanceRow[])]) byId.set(r.id, r);
  return {
    people: (people.data ?? []) as AttendancePerson[],
    rows: [...byId.values()].sort((a, b) => b.checked_in_at.localeCompare(a.checked_in_at)),
    dayOffs: new Map(((settings.data ?? []) as { user_id: string; day_off: number }[]).map((s) => [s.user_id, s.day_off])),
  };
}

/** The correction history for some sessions. */
export async function editsFor(db: SupabaseClient, attendanceIds: string[]): Promise<AttendanceEdit[]> {
  if (attendanceIds.length === 0) return [];
  const { data, error } = await db.from("ee_attendance_edits").select(EDIT_COLUMNS).in("attendance_id", attendanceIds).order("at", { ascending: true });
  if (error) throw error;
  return (data ?? []) as AttendanceEdit[];
}
