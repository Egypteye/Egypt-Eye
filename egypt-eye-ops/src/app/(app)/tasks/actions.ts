"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/auth";
import { isIsoDate } from "@/lib/dates";
import { friendlyError } from "@/lib/errors";
import { done, fail, safeReturnTo } from "@/lib/flash";
import { isUuid } from "@/lib/queries";
import { canWorkTasks } from "@/lib/roles";
import { isTaskDepartment, isTaskStatus } from "@/lib/tasks";

// Creating and changing tasks is for admin, reservations, operations and
// marketing, each in their own department (Admin in any). The database
// enforces the same thing (row-level security and ee_tasks_guard); the checks
// here are for a clear message, not for safety.

function text(form: FormData, key: string): string | null {
  const value = String(form.get(key) ?? "").trim();
  return value ? value : null;
}

export async function createTaskAction(form: FormData) {
  const { supabase, staff } = await requireStaff();
  const back = safeReturnTo(form.get("return_to"), "/tasks");
  if (!canWorkTasks(staff.role)) fail(back, "Your role can't add tasks.");

  const title = text(form, "title");
  if (!title) fail(back, "Give the task a title.");
  if (title.length > 200) fail(back, "The title is too long (200 characters at most).");

  const department = String(form.get("department") ?? "");
  if (!isTaskDepartment(department)) fail(back, "Choose a department.");

  const dueOn = text(form, "due_on");
  if (dueOn && !isIsoDate(dueOn)) fail(back, "Enter a valid date.");
  const dueTime = text(form, "due_time");
  if (dueTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(dueTime)) fail(back, "Enter a valid time.");
  if (dueTime && !dueOn) fail(back, "A time needs a date.");

  const assignee = text(form, "assigned_to");
  if (assignee && !isUuid(assignee)) fail(back, "Choose someone from the list.");

  const notes = text(form, "notes");
  if (notes && notes.length > 2000) fail(back, "The notes are too long (2000 characters at most).");

  const { error } = await supabase.from("ee_tasks").insert({
    department,
    title,
    notes,
    due_on: dueOn,
    due_time: dueTime,
    assigned_to: assignee,
  });
  if (error) fail(back, friendlyError(error));
  revalidatePath("/tasks");
  revalidatePath("/calendar");
  done(back, "Task added.");
}

/** Complete, reopen or cancel. Nothing is deleted: a cancelled task stays on file. */
export async function setTaskStatusAction(form: FormData) {
  const { supabase, staff } = await requireStaff();
  const back = safeReturnTo(form.get("return_to"), "/tasks");
  if (!canWorkTasks(staff.role)) fail(back, "Your role can't change tasks.");

  const id = String(form.get("id") ?? "");
  const status = String(form.get("status") ?? "");
  if (!isUuid(id) || !isTaskStatus(status)) fail(back, "That task could not be found.");

  // An update that touches no row (someone else's department, a stale page) reports back rather than pretending.
  const { data, error } = await supabase.from("ee_tasks").update({ status }).eq("id", id).select("id");
  if (error) fail(back, friendlyError(error));
  if (!data || data.length === 0) fail(back, "That task could not be changed. It may belong to another department.");
  revalidatePath("/tasks");
  revalidatePath("/calendar");
  done(back, status === "done" ? "Task completed." : status === "cancelled" ? "Task cancelled." : "Task reopened.");
}
