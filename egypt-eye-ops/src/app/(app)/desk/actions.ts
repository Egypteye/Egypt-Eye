"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/auth";
import { isAssignmentPriority, isRecurrence, DAY_OFF } from "@/lib/assignments";
import { isIsoDate, todayInCairo } from "@/lib/dates";
import { friendlyError } from "@/lib/errors";
import { done, fail, safeReturnTo } from "@/lib/flash";
import { isUuid } from "@/lib/queries";
import { canManageTeam } from "@/lib/roles";

// Assigned tasks (My Desk D2). The database enforces every rule here (row-level
// security and the guards in migration 016); these checks only give a clear
// message first. Nothing is ever deleted: tasks are cancelled, completions are
// voided with a reason, and both stay on file.

function text(form: FormData, key: string): string | null {
  const value = String(form.get(key) ?? "").trim();
  return value ? value : null;
}

/** The person ticks off their own task for one day. */
export async function completeOccurrenceAction(form: FormData) {
  const { supabase } = await requireStaff();
  const back = safeReturnTo(form.get("return_to"), "/desk");

  const assignmentId = String(form.get("assignment_id") ?? "");
  const occurrence = String(form.get("occurrence_on") ?? "");
  if (!isUuid(assignmentId) || !isIsoDate(occurrence)) fail(back, "That task could not be found.");
  const note = text(form, "note");
  if (note && note.length > 500) fail(back, "The note is too long (500 characters at most).");

  const { error } = await supabase.from("ee_assignment_done").insert({ assignment_id: assignmentId, occurrence_on: occurrence, note });
  // Ticking twice (a stale page, a double click) is not an error worth shouting about.
  if (error && error.code === "23505") done(back, "Already marked as done.");
  if (error) fail(back, friendlyError(error));
  revalidatePath("/desk");
  revalidatePath("/desk/assignments");
  done(back, "Marked as done.");
}

/** Admin gives a task to one or more people (one row per person, saved together). */
export async function createAssignmentAction(form: FormData) {
  const { supabase, staff } = await requireStaff();
  const back = "/desk/assignments";
  if (!canManageTeam(staff.role)) fail("/desk", "Only an admin can assign tasks.");

  const title = text(form, "title");
  if (!title) fail(back, "Give the task a title.");
  if (title.length > 200) fail(back, "The title is too long (200 characters at most).");
  const description = text(form, "description");
  if (description && description.length > 2000) fail(back, "The description is too long (2000 characters at most).");

  const people = form.getAll("assigned_to").map(String).filter((v, i, all) => v && all.indexOf(v) === i);
  if (people.length === 0) fail(back, "Choose who this task is for.");
  if (!people.every(isUuid)) fail(back, "Choose people from the list.");

  const recurrence = String(form.get("recurrence") ?? "none");
  if (!isRecurrence(recurrence)) fail(back, "Choose how often the task repeats.");
  const priority = String(form.get("priority") ?? "normal");
  if (!isAssignmentPriority(priority)) fail(back, "Choose a priority.");

  const startOn = text(form, "start_on") ?? todayInCairo();
  if (!isIsoDate(startOn)) fail(back, "Enter a valid start date.");
  const dueOn = text(form, "due_on");
  const endsOn = text(form, "ends_on");
  if (dueOn && !isIsoDate(dueOn)) fail(back, "Enter a valid due date.");
  if (endsOn && !isIsoDate(endsOn)) fail(back, "Enter a valid end date.");

  let weekday: number | null = null;
  let monthDay: number | null = null;
  if (recurrence === "weekly") {
    weekday = Number(form.get("weekday"));
    if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) fail(back, "Choose the day of the week.");
    if (weekday === DAY_OFF) fail(back, "That is the day off. Choose a working day.");
  }
  if (recurrence === "monthly") {
    monthDay = Number(form.get("month_day"));
    if (!Number.isInteger(monthDay) || monthDay < 1 || monthDay > 31) fail(back, "Choose the day of the month (1 to 31).");
  }
  if (recurrence === "none" && endsOn) fail(back, "A one-time task has a due date, not an end date.");
  if (recurrence !== "none" && dueOn) fail(back, "A repeating task has an end date, not a due date.");
  if (dueOn && dueOn < startOn) fail(back, "The due date cannot be before the start date.");
  if (endsOn && endsOn < startOn) fail(back, "The end date cannot be before the start date.");
  if (recurrence === "none" && !dueOn) fail(back, "Give a one-time task a due date.");

  const rows = people.map((assigned_to) => ({
    title,
    description,
    assigned_to,
    start_on: startOn,
    due_on: recurrence === "none" ? dueOn : null,
    ends_on: recurrence === "none" ? null : endsOn,
    priority,
    recurrence,
    weekday,
    month_day: monthDay,
  }));
  const { error } = await supabase.from("ee_assignments").insert(rows);
  if (error) fail(back, friendlyError(error));
  revalidatePath("/desk");
  revalidatePath("/desk/assignments");
  done(back, people.length > 1 ? `Task given to ${people.length} people.` : "Task assigned.");
}

/** Admin cancels a task. It stays on file with its history. */
export async function cancelAssignmentAction(form: FormData) {
  const { supabase, staff } = await requireStaff();
  const back = "/desk/assignments";
  if (!canManageTeam(staff.role)) fail("/desk", "Only an admin can cancel tasks.");
  const id = String(form.get("id") ?? "");
  if (!isUuid(id)) fail(back, "That task could not be found.");
  const { data, error } = await supabase.from("ee_assignments").update({ status: "cancelled" }).eq("id", id).eq("status", "active").select("id");
  if (error) fail(back, friendlyError(error));
  if (!data || data.length === 0) fail(back, "That task could not be cancelled. It may already be cancelled.");
  revalidatePath("/desk");
  revalidatePath("/desk/assignments");
  done(back, "Task cancelled. Its history is kept.");
}

/** Admin voids a mistaken tick, with a reason. The tick stays on file as voided. */
export async function voidCompletionAction(form: FormData) {
  const { supabase, staff } = await requireStaff();
  const back = "/desk/assignments";
  if (!canManageTeam(staff.role)) fail("/desk", "Only an admin can void a completion.");
  const id = String(form.get("id") ?? "");
  if (!isUuid(id)) fail(back, "That completion could not be found.");
  const reason = text(form, "reason");
  if (!reason) fail(back, "Give a reason for voiding the completion.");
  if (reason.length > 300) fail(back, "The reason is too long (300 characters at most).");
  const { data, error } = await supabase.from("ee_assignment_done").update({ void_reason: reason }).eq("id", id).is("voided_at", null).select("id");
  if (error) fail(back, friendlyError(error));
  if (!data || data.length === 0) fail(back, "That completion could not be found, or it was already voided.");
  revalidatePath("/desk");
  revalidatePath("/desk/assignments");
  done(back, "Completion voided. It shows as not done again.");
}
