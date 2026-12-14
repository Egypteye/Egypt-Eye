import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { birthdaysBetween, withinRange, type BirthdayRow, type CalendarItem } from "./calendar";
import { formatTime } from "./dates";
import { TASK_COLUMNS, TASK_DEPARTMENT_LABELS, isTaskDepartment, type Task, type TaskDepartment } from "./tasks";

// Every read goes through the signed-in person's own database session, so the
// database decides which tasks, follow-ups, services and birthdays they may see.
// What each role is OFFERED is chosen by the caller (see roles.ts).

type Db = SupabaseClient;

function one<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

export type TaskAssignee = { user_id: string; name: string };

/** Who a task in this department can be given to. The database answers empty for anyone outside it. */
export async function taskAssignees(db: Db, department: TaskDepartment): Promise<TaskAssignee[]> {
  const { data, error } = await db.rpc("ee_task_assignees", { p_department: department });
  if (error) throw new Error(`Could not load the team: ${error.message}`);
  return (data ?? []) as TaskAssignee[];
}

/** Tasks in the given departments, newest first inside each status. Finished ones are limited to recent. */
export async function listTasks(db: Db, departments: TaskDepartment[]): Promise<Task[]> {
  if (departments.length === 0) return [];
  const open = await db.from("ee_tasks").select(TASK_COLUMNS).in("department", departments).eq("status", "todo").order("due_on", { ascending: true, nullsFirst: false }).limit(500);
  if (open.error) throw new Error(`Could not load tasks: ${open.error.message}`);
  const finished = await db
    .from("ee_tasks")
    .select(TASK_COLUMNS)
    .in("department", departments)
    .in("status", ["done", "cancelled"])
    .order("updated_at", { ascending: false })
    .limit(30);
  if (finished.error) throw new Error(`Could not load tasks: ${finished.error.message}`);
  return [...((open.data ?? []) as Task[]), ...((finished.data ?? []) as Task[])];
}

/** Open tasks that are overdue or due today, for the small dashboard card. */
export async function tasksNeedingAttention(db: Db, departments: TaskDepartment[], today: string): Promise<Task[]> {
  if (departments.length === 0) return [];
  const { data, error } = await db
    .from("ee_tasks")
    .select(TASK_COLUMNS)
    .in("department", departments)
    .eq("status", "todo")
    .lte("due_on", today)
    .order("due_on", { ascending: true })
    .limit(50);
  if (error) throw new Error(`Could not load tasks: ${error.message}`);
  return (data ?? []) as Task[];
}

export type CalendarSources = {
  followups: boolean;
  services: boolean;
  birthdays: boolean;
  departments: TaskDepartment[];
};

/** All calendar items between two dates, from the records they already live on. */
export async function calendarItems(db: Db, from: string, to: string, src: CalendarSources): Promise<CalendarItem[]> {
  const items: CalendarItem[] = [];

  const [tasks, events, leads, days, clients] = await Promise.all([
    src.departments.length
      ? db.from("ee_tasks").select(TASK_COLUMNS).in("department", src.departments).neq("status", "cancelled").gte("due_on", from).lte("due_on", to).limit(1000)
      : Promise.resolve({ data: [], error: null }),
    db.from("ee_events").select("id, title, starts_on, note").gte("starts_on", from).lte("starts_on", to).limit(500),
    src.followups
      ? db.from("ee_leads").select("id, name, next_followup_on, next_action").eq("status", "open").gte("next_followup_on", from).lte("next_followup_on", to).limit(1000)
      : Promise.resolve({ data: [], error: null }),
    src.services
      ? db
          .from("ee_booking_days")
          .select("id, service_date, pickup_time, location, ee_bookings!inner(ref, status, ee_clients(name))")
          .eq("ee_bookings.status", "confirmed")
          .gte("service_date", from)
          .lte("service_date", to)
          .limit(1000)
      : Promise.resolve({ data: [], error: null }),
    src.birthdays
      ? db.from("ee_clients").select("id, name, birth_date").not("birth_date", "is", null).eq("archived", false).is("merged_into", null).limit(5000)
      : Promise.resolve({ data: [], error: null }),
  ]);
  for (const r of [tasks, events, leads, days, clients]) if (r.error) throw new Error(`Could not load the calendar: ${r.error.message}`);

  for (const t of (tasks.data ?? []) as Task[]) {
    if (!t.due_on) continue;
    const dept = isTaskDepartment(t.department) ? TASK_DEPARTMENT_LABELS[t.department] : null;
    items.push({
      id: `task-${t.id}`,
      date: t.due_on,
      time: formatTime(t.due_time),
      kind: "task",
      title: t.title,
      detail: src.departments.length > 1 ? dept : null,
      href: "/tasks",
      done: t.status === "done",
    });
  }
  for (const e of (events.data ?? []) as { id: string; title: string; starts_on: string; note: string | null }[]) {
    items.push({ id: `event-${e.id}`, date: e.starts_on, time: null, kind: "event", title: e.title, detail: e.note, href: "/home", done: false });
  }
  for (const l of (leads.data ?? []) as { id: string; name: string; next_followup_on: string; next_action: string | null }[]) {
    items.push({ id: `followup-${l.id}`, date: l.next_followup_on, time: null, kind: "followup", title: l.name, detail: l.next_action, href: `/followups/${l.id}`, done: false });
  }
  for (const d of (days.data ?? []) as {
    id: string;
    service_date: string;
    pickup_time: string | null;
    location: string | null;
    ee_bookings: { ref: string; ee_clients: { name: string } | { name: string }[] | null } | { ref: string; ee_clients: { name: string } | { name: string }[] | null }[] | null;
  }[]) {
    const booking = one(d.ee_bookings);
    if (!booking) continue;
    const client = one(booking.ee_clients);
    items.push({
      id: `service-${d.id}`,
      date: d.service_date,
      time: formatTime(d.pickup_time),
      kind: "service",
      title: `${booking.ref} ${client?.name ?? ""}`.trim(),
      detail: d.location,
      href: `/bookings/${booking.ref}`,
      done: false,
    });
  }
  items.push(...birthdaysBetween((clients.data ?? []) as BirthdayRow[], from, to));
  return withinRange(items, from, to);
}

/** For the small dashboard card: a failed read must never stop the page it sits on from opening. */
export async function tasksDueSafe(db: Db, departments: TaskDepartment[], today: string): Promise<Task[]> {
  try {
    return await tasksNeedingAttention(db, departments, today);
  } catch {
    return [];
  }
}
