"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/auth";
import { canCorrectAttendance, cairoToIso, hasAttendance } from "@/lib/attendance";
import { friendlyError } from "@/lib/errors";
import { done, fail, safeReturnTo } from "@/lib/flash";
import { isUuid } from "@/lib/queries";

// Attendance (My Desk D3). The database enforces every rule (migration 019:
// who may check in, one open session, 16-hour limit, Admin-only corrections,
// reasons required, no overlaps). These checks only give a clear message first.
// Nothing is ever deleted: a wrong session is voided with a reason and stays.

function text(form: FormData, key: string): string {
  return String(form.get(key) ?? "").trim();
}

function refresh() {
  revalidatePath("/attendance");
  revalidatePath("/desk");
}

/** A person starts their own session. */
export async function checkInAction(form: FormData) {
  const { supabase, staff } = await requireStaff();
  const back = safeReturnTo(form.get("return_to"), "/attendance");
  if (!hasAttendance(staff.role)) fail(back, "Attendance is for Admin, Reservations, Operations, Marketing and Photo Editor.");
  const { error } = await supabase.rpc("ee_check_in");
  if (error) fail(back, friendlyError(error));
  refresh();
  done(back, "Checked in.");
}

/** A person ends their own session. */
export async function checkOutAction(form: FormData) {
  const { supabase, staff } = await requireStaff();
  const back = safeReturnTo(form.get("return_to"), "/attendance");
  if (!hasAttendance(staff.role)) fail(back, "Attendance is for Admin, Reservations, Operations, Marketing and Photo Editor.");
  const { error } = await supabase.rpc("ee_check_out");
  if (error) fail(back, friendlyError(error));
  refresh();
  done(back, "Checked out.");
}

function times(form: FormData, back: string): { inIso: string; outIso: string } {
  const inDate = text(form, "in_date");
  const inTime = text(form, "in_time");
  const outDate = text(form, "out_date") || inDate;
  const outTime = text(form, "out_time");
  const inIso = cairoToIso(inDate, inTime);
  const outIso = cairoToIso(outDate, outTime);
  if (!inIso || !outIso) fail(back, "Enter the check-in and check-out as a date and a time (Cairo time).");
  return { inIso, outIso };
}

function reasonOf(form: FormData, back: string): string {
  const reason = text(form, "reason");
  if (!reason) fail(back, "Give a reason.");
  if (reason.length > 300) fail(back, "The reason is too long (300 characters at most).");
  return reason;
}

/** Admin adds a session that was never recorded. */
export async function addSessionAction(form: FormData) {
  const { supabase, staff } = await requireStaff();
  const person = text(form, "person");
  const back = isUuid(person) ? `/attendance?person=${person}` : "/attendance";
  if (!canCorrectAttendance(staff.role)) fail(back, "Only an admin can add a missed session.");
  if (!isUuid(person)) fail(back, "Choose a person.");
  const { inIso, outIso } = times(form, back);
  const reason = reasonOf(form, back);
  const { error } = await supabase.rpc("ee_attendance_add", { p_user: person, p_in: inIso, p_out: outIso, p_reason: reason });
  if (error) fail(back, friendlyError(error));
  refresh();
  done(back, "Session added.");
}

/** Admin corrects the times of a session. */
export async function correctSessionAction(form: FormData) {
  const { supabase, staff } = await requireStaff();
  const person = text(form, "person");
  const back = isUuid(person) ? `/attendance?person=${person}` : "/attendance";
  if (!canCorrectAttendance(staff.role)) fail(back, "Only an admin can correct attendance.");
  const id = text(form, "id");
  if (!isUuid(id)) fail(back, "That session could not be found.");
  const { inIso, outIso } = times(form, back);
  const reason = reasonOf(form, back);
  const { error } = await supabase.rpc("ee_attendance_correct", { p_id: id, p_in: inIso, p_out: outIso, p_reason: reason });
  if (error) fail(back, friendlyError(error));
  refresh();
  done(back, "Session corrected.");
}

/** Admin voids a wrong session (it stays on file, marked void). */
export async function voidSessionAction(form: FormData) {
  const { supabase, staff } = await requireStaff();
  const person = text(form, "person");
  const back = isUuid(person) ? `/attendance?person=${person}` : "/attendance";
  if (!canCorrectAttendance(staff.role)) fail(back, "Only an admin can void a session.");
  const id = text(form, "id");
  if (!isUuid(id)) fail(back, "That session could not be found.");
  const reason = reasonOf(form, back);
  const { error } = await supabase.rpc("ee_attendance_void", { p_id: id, p_reason: reason });
  if (error) fail(back, friendlyError(error));
  refresh();
  done(back, "Session voided.");
}

/** Admin sets the weekday a person does not work. */
export async function setDayOffAction(form: FormData) {
  const { supabase, staff } = await requireStaff();
  const person = text(form, "person");
  const back = isUuid(person) ? `/attendance?person=${person}` : "/attendance";
  if (!canCorrectAttendance(staff.role)) fail(back, "Only an admin can set a day off.");
  if (!isUuid(person)) fail(back, "Choose a person.");
  const day = Number(text(form, "day_off"));
  if (!Number.isInteger(day) || day < 0 || day > 6) fail(back, "Pick a weekday.");
  const { error } = await supabase.rpc("ee_attendance_set_day_off", { p_user: person, p_day: day });
  if (error) fail(back, friendlyError(error));
  refresh();
  done(back, "Day off saved.");
}
