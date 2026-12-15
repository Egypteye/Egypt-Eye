import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { assignmentOverview } from "./assignment-queries";
import { attendanceOverview } from "./attendance-queries";
import { addDays } from "./dates";
import { recordStatuses } from "./desk-queries";
import { buildWorkload, type Workload, type WorkLead, type WorkPerson, type WorkTask } from "./workload";
import { isLiveRecord } from "./waiting";
import { openMarks } from "./waiting-queries";
import type { DeskMark } from "./desk";
import type { AttendanceRow } from "./attendance";
import type { Assignment, Completion } from "./assignments";

// Reads for the team workload page. Everything goes through the signed-in
// person's own session (the page is Admin only; row-level security would give
// anyone else only their own rows anyway). Nothing is written.

export type WorkloadResult = { workload: Workload; failed: string[] };

export async function loadWorkload(db: SupabaseClient, today: string, nowMs: number): Promise<WorkloadResult> {
  const failed: string[] = [];
  let people: WorkPerson[] = [];
  let attendance: AttendanceRow[] = [];
  let dayOffs = new Map<string, number>();
  let assignments: Assignment[] = [];
  let completions: Completion[] = [];
  let leads: WorkLead[] = [];
  let tasks: WorkTask[] = [];
  let marks: DeskMark[] = [];

  await Promise.all([
    (async () => {
      try {
        const o = await attendanceOverview(db, addDays(today, -7));
        // Everyone who has attendance, with the role (the same list the Attendance page uses).
        const raw = o.people as unknown as { user_id: string; name: string; role: string; active: boolean }[];
        people = raw.map((p) => ({ user_id: p.user_id, name: p.name, role: p.role, active: p.active }));
        attendance = o.rows;
        dayOffs = o.dayOffs;
      } catch {
        failed.push("people and hours");
      }
    })(),
    (async () => {
      try {
        const o = await assignmentOverview(db, today);
        assignments = o.rows.map((r) => r.assignment);
        completions = o.completions;
      } catch {
        failed.push("assigned tasks");
      }
    })(),
    (async () => {
      const r = await db.from("ee_leads").select("assigned_to, next_followup_on").eq("status", "open").limit(5000);
      if (r.error) failed.push("inquiries");
      else leads = (r.data ?? []) as WorkLead[];
    })(),
    (async () => {
      const r = await db.from("ee_tasks").select("assigned_to, due_on").eq("status", "todo").limit(5000);
      if (r.error) failed.push("department tasks");
      else tasks = (r.data ?? []) as WorkTask[];
    })(),
    (async () => {
      const m = await openMarks(db);
      if (m.failed) {
        failed.push("waiting marks");
        return;
      }
      const s = await recordStatuses(db, m.rows);
      if (s.failed) failed.push("waiting marks");
      // A mark on a finished record is history, not a delayed handover.
      marks = m.rows.filter((r) => isLiveRecord(r.record_kind, s.statuses.get(`${r.record_kind}:${r.record_id}`)));
    })(),
  ]);

  return { workload: buildWorkload({ people, leads, assignments, completions, tasks, marks, attendance, dayOffs }, today, nowMs), failed };
}
