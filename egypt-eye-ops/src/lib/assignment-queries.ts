import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  ASSIGNMENT_COLUMNS,
  COMPLETION_COLUMNS,
  LOOKBACK_DAYS,
  deskAssignments,
  type Assignment,
  type AssignedItem,
  type Completion,
} from "./assignments";
import { addDays } from "./dates";
import { TASK_COLUMNS, type Task } from "./tasks";

// Reads for assigned tasks. Everything goes through the signed-in person's own
// session, so row-level security decides what comes back (a person gets only
// their own assignments; Admin and the Inspector get all). Nothing is written.

/** Completions for these assignments: the recent window for all of them, and every one for one-off tasks (a one-off stays open until done, however old). */
async function completionsFor(db: SupabaseClient, assignments: Assignment[], today: string, windowDays: number): Promise<Completion[]> {
  if (assignments.length === 0) return [];
  const ids = assignments.map((a) => a.id);
  const oneOffIds = assignments.filter((a) => a.recurrence === "none").map((a) => a.id);
  const [recent, oneOff] = await Promise.all([
    db.from("ee_assignment_done").select(COMPLETION_COLUMNS).in("assignment_id", ids).gte("occurrence_on", addDays(today, -windowDays)),
    oneOffIds.length > 0
      ? db.from("ee_assignment_done").select(COMPLETION_COLUMNS).in("assignment_id", oneOffIds)
      : Promise.resolve({ data: [] as Completion[], error: null }),
  ]);
  if (recent.error) throw recent.error;
  if (oneOff.error) throw oneOff.error;
  const byId = new Map<string, Completion>();
  for (const c of [...((recent.data ?? []) as Completion[]), ...((oneOff.data ?? []) as Completion[])]) byId.set(c.id, c);
  return [...byId.values()];
}

/** The signed-in person's own assigned tasks for today. A failed read is reported, never shown as "nothing to do". */
export async function myAssignedWork(db: SupabaseClient, userId: string, today: string): Promise<{ items: AssignedItem[]; failed: boolean }> {
  try {
    const { data, error } = await db
      .from("ee_assignments")
      .select(ASSIGNMENT_COLUMNS)
      .eq("assigned_to", userId)
      .eq("status", "active")
      .lte("start_on", today);
    if (error) throw error;
    const assignments = (data ?? []) as Assignment[];
    const completions = await completionsFor(db, assignments, today, LOOKBACK_DAYS);
    return { items: deskAssignments(assignments, completions, today), failed: false };
  } catch {
    return { items: [], failed: true };
  }
}

export type AssignmentOverviewRow = { assignment: Assignment; assigneeName: string };

/** Admin / Inspector: every assignment (active and cancelled), the completions of the last 30 days, and the names of the people. */
export async function assignmentOverview(
  db: SupabaseClient,
  today: string,
): Promise<{ rows: AssignmentOverviewRow[]; completions: Completion[]; people: { user_id: string; name: string }[]; names: Map<string, string> }> {
  const { data, error } = await db.from("ee_assignments").select(ASSIGNMENT_COLUMNS).order("created_at", { ascending: false }).limit(300);
  if (error) throw error;
  const assignments = (data ?? []) as Assignment[];
  const completions = await completionsFor(db, assignments, today, 31);
  const { data: staff, error: staffError } = await db.rpc("ee_assignment_people");
  if (staffError) throw staffError;
  const all = (staff ?? []) as { user_id: string; name: string; active: boolean }[];
  const people = all.filter((s) => s.active).map((s) => ({ user_id: s.user_id, name: s.name }));
  const names = new Map(all.map((s) => [s.user_id, s.name]));
  return {
    rows: assignments.map((assignment) => ({ assignment, assigneeName: (assignment.assigned_to && names.get(assignment.assigned_to)) || "Not assigned" })),
    completions,
    people,
    names,
  };
}

/** Department tasks (the Phase 4 kind) that someone has handed to this person. They stay where they are; the desk only lists them. */
export async function myDepartmentTasks(db: SupabaseClient, userId: string): Promise<{ tasks: Task[]; failed: boolean }> {
  try {
    const { data, error } = await db
      .from("ee_tasks")
      .select(TASK_COLUMNS)
      .eq("assigned_to", userId)
      .eq("status", "todo")
      .order("due_on", { ascending: true, nullsFirst: false })
      .limit(20);
    if (error) throw error;
    return { tasks: (data ?? []) as Task[], failed: false };
  } catch {
    return { tasks: [], failed: true };
  }
}
