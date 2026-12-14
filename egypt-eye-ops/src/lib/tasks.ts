import { dueBucket } from "./dates";

// Department tasks: small pieces of work that have no record to live on
// ("prepare content for Tuesday's shoot"). Pure helpers, no database, so
// scripts/check.mts can test them.

export const TASK_DEPARTMENTS = ["reservations", "operations", "marketing"] as const;
export type TaskDepartment = (typeof TASK_DEPARTMENTS)[number];

export const TASK_DEPARTMENT_LABELS: Record<TaskDepartment, string> = {
  reservations: "Reservations",
  operations: "Operations",
  marketing: "Marketing",
};

export const TASK_STATUSES = ["todo", "done", "cancelled"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  todo: "To do",
  done: "Done",
  cancelled: "Cancelled",
};

export function isTaskDepartment(value: unknown): value is TaskDepartment {
  return typeof value === "string" && (TASK_DEPARTMENTS as readonly string[]).includes(value);
}

export function isTaskStatus(value: unknown): value is TaskStatus {
  return typeof value === "string" && (TASK_STATUSES as readonly string[]).includes(value);
}

export type Task = {
  id: string;
  department: TaskDepartment;
  title: string;
  notes: string | null;
  due_on: string | null;
  /** 'HH:MM:SS' from Postgres, or null. */
  due_time: string | null;
  assigned_to: string | null;
  status: TaskStatus;
  lead_id: string | null;
  booking_id: string | null;
  client_id: string | null;
  created_by: string | null;
  created_at: string;
  completed_by: string | null;
  completed_at: string | null;
};

export const TASK_COLUMNS =
  "id, department, title, notes, due_on, due_time, assigned_to, status, lead_id, booking_id, client_id, created_by, created_at, completed_by, completed_at";

export type TaskGroups = { overdue: Task[]; today: Task[]; upcoming: Task[]; undated: Task[]; finished: Task[] };

function byDue(a: Task, b: Task): number {
  if (a.due_on !== b.due_on) return (a.due_on ?? "9999") < (b.due_on ?? "9999") ? -1 : 1;
  if (a.due_time !== b.due_time) {
    if (!a.due_time) return 1;
    if (!b.due_time) return -1;
    return a.due_time < b.due_time ? -1 : 1;
  }
  return a.created_at < b.created_at ? -1 : 1;
}

/**
 * Splits tasks into what needs attention. Done and cancelled tasks are only
 * "finished"; an old finished task is never reported as overdue.
 */
export function groupTasks(tasks: Task[], today: string): TaskGroups {
  const g: TaskGroups = { overdue: [], today: [], upcoming: [], undated: [], finished: [] };
  for (const t of tasks) {
    if (t.status !== "todo") {
      g.finished.push(t);
      continue;
    }
    const bucket = dueBucket(t.due_on, today);
    if (bucket === "overdue") g.overdue.push(t);
    else if (bucket === "today") g.today.push(t);
    else if (bucket === "upcoming") g.upcoming.push(t);
    else g.undated.push(t);
  }
  g.overdue.sort(byDue);
  g.today.sort(byDue);
  g.upcoming.sort(byDue);
  g.undated.sort(byDue);
  // Most recently finished first.
  g.finished.sort((a, b) => (b.completed_at ?? b.created_at).localeCompare(a.completed_at ?? a.created_at));
  return g;
}

/** Tasks that need attention now: overdue plus due today. */
export function attentionCount(tasks: Task[], today: string): number {
  const g = groupTasks(tasks, today);
  return g.overdue.length + g.today.length;
}
