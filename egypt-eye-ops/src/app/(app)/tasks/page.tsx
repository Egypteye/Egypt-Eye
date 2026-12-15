import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Card, Empty, Flash, Field, PageHeader, ReadOnlyNote, TextArea, buttonClass, buttonQuietClass, inputClass } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { dueLabel, formatDate, formatTime, todayInCairo } from "@/lib/dates";
import { canSeeCalendar, canWorkTasks, taskDepartmentsFor } from "@/lib/roles";
import { listTasks, taskAssignees, taskSources, type SourceLink, type TaskAssignee } from "@/lib/task-queries";
import { TASK_DEPARTMENT_LABELS, groupTasks, isTaskDepartment, type Task, type TaskDepartment } from "@/lib/tasks";
import { createTaskAction, setTaskStatusAction } from "./actions";

export const metadata: Metadata = { title: "Tasks" };

type Params = { dept?: string; ok?: string; error?: string };

export default async function TasksPage({ searchParams }: { searchParams: Promise<Params> }) {
  const { supabase, staff } = await requireStaff();
  if (!canSeeCalendar(staff.role)) redirect("/");
  const { dept = "", ok, error } = await searchParams;

  const allowed = taskDepartmentsFor(staff.role, staff.department);
  const selected: TaskDepartment[] = isTaskDepartment(dept) && allowed.includes(dept) ? [dept] : allowed;
  const today = todayInCairo();
  const canWork = canWorkTasks(staff.role);

  const tasks = await listTasks(supabase, selected);
  const g = groupTasks(tasks, today);
  const sources = await taskSources(supabase, staff.role, tasks).catch(() => new Map<string, SourceLink[]>());

  // Only the people of the department a task is for can be given it.
  const formDepartments = canWork ? allowed : [];
  const assigneesByDept = new Map<TaskDepartment, TaskAssignee[]>();
  for (const d of formDepartments) assigneesByDept.set(d, await taskAssignees(supabase, d).catch(() => []));
  const names = new Map<string, string>();
  for (const list of assigneesByDept.values()) for (const a of list) names.set(a.user_id, a.name);
  // When the form is limited to one department, show its people straight away; Admin picks from all of them.
  const formDept: TaskDepartment | null = formDepartments.length === 1 ? formDepartments[0] : null;

  const back = dept && selected.length === 1 ? `/tasks?dept=${selected[0]}` : "/tasks";

  return (
    <>
      <PageHeader title="Tasks" subtitle={selected.length === 1 ? `${TASK_DEPARTMENT_LABELS[selected[0]]} department` : "All departments"}>
        <Link href="/calendar" className={buttonQuietClass}>
          Open calendar
        </Link>
      </PageHeader>
      <Flash error={error} ok={ok} />

      {allowed.length > 1 ? (
        <nav className="mb-4 flex flex-wrap gap-2" aria-label="Department">
          <Link href="/tasks" className={selected.length > 1 ? buttonClass : buttonQuietClass}>
            All
          </Link>
          {allowed.map((d) => (
            <Link key={d} href={`/tasks?dept=${d}`} className={selected.length === 1 && selected[0] === d ? buttonClass : buttonQuietClass}>
              {TASK_DEPARTMENT_LABELS[d]}
            </Link>
          ))}
        </nav>
      ) : null}

      {!canWork ? <ReadOnlyNote>You can see tasks but not change them.</ReadOnlyNote> : null}

      {canWork ? (
        <Card title="Add a task" className="mb-5">
          <form action={createTaskAction} className="grid gap-3 p-4 sm:grid-cols-6" data-testid="task-form">
            <input type="hidden" name="return_to" value={back} />
            <Field label="What needs doing" name="title" required maxLength={200} className="sm:col-span-6" />
            {formDepartments.length > 1 ? (
              <label className="block sm:col-span-2">
                <span className="block text-xs font-semibold uppercase tracking-wider text-ink-soft">Department</span>
                <select name="department" className={inputClass} defaultValue={selected.length === 1 ? selected[0] : formDepartments[0]}>
                  {formDepartments.map((d) => (
                    <option key={d} value={d}>
                      {TASK_DEPARTMENT_LABELS[d]}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <input type="hidden" name="department" value={formDepartments[0]} />
            )}
            <Field label="Date (optional)" name="due_on" type="date" className="sm:col-span-2" />
            <Field label="Time (optional)" name="due_time" type="time" className="sm:col-span-2" />
            <label className="block sm:col-span-3">
              <span className="block text-xs font-semibold uppercase tracking-wider text-ink-soft">Give it to (optional)</span>
              <select name="assigned_to" className={inputClass} defaultValue="">
                <option value="">Anyone in the department</option>
                {formDept
                  ? (assigneesByDept.get(formDept) ?? []).map((a) => (
                      <option key={a.user_id} value={a.user_id}>
                        {a.name}
                      </option>
                    ))
                  : formDepartments.map((d) => (
                      <optgroup key={d} label={TASK_DEPARTMENT_LABELS[d]}>
                        {(assigneesByDept.get(d) ?? []).map((a) => (
                          <option key={`${d}-${a.user_id}`} value={a.user_id}>
                            {a.name}
                          </option>
                        ))}
                      </optgroup>
                    ))}
              </select>
            </label>
            <TextArea label="Notes (optional)" name="notes" rows={2} className="sm:col-span-6" />
            <div className="sm:col-span-6">
              <button type="submit" className={buttonClass}>
                Add task
              </button>
            </div>
          </form>
        </Card>
      ) : null}

      <div className="grid gap-4" data-testid="task-lists">
        <Section title="Overdue" tasks={g.overdue} today={today} sources={sources} names={names} back={back} canWork={canWork} showDept={selected.length > 1} tone="bad" />
        <Section title="Today" tasks={g.today} today={today} sources={sources} names={names} back={back} canWork={canWork} showDept={selected.length > 1} tone="warn" />
        <Section title="Coming up" tasks={g.upcoming} today={today} sources={sources} names={names} back={back} canWork={canWork} showDept={selected.length > 1} />
        <Section title="No date" tasks={g.undated} today={today} sources={sources} names={names} back={back} canWork={canWork} showDept={selected.length > 1} />
        <Section title="Recently finished" tasks={g.finished} today={today} sources={sources} names={names} back={back} canWork={canWork} showDept={selected.length > 1} />
        {tasks.length === 0 ? <Empty>No tasks yet.</Empty> : null}
      </div>
    </>
  );
}

function Section({
  title,
  tasks,
  today,
  sources,
  names,
  back,
  canWork,
  showDept,
  tone,
}: {
  title: string;
  tasks: Task[];
  today: string;
  sources: Map<string, SourceLink[]>;
  names: Map<string, string>;
  back: string;
  canWork: boolean;
  showDept: boolean;
  tone?: "bad" | "warn";
}) {
  if (tasks.length === 0) return null;
  return (
    <Card title={`${title} (${tasks.length})`}>
      <ul className="divide-y divide-line-soft" data-testid={`tasks-${title.toLowerCase().replace(/\s+/g, "-")}`}>
        {tasks.map((t) => {
          const finished = t.status !== "todo";
          return (
            <li key={t.id} className="flex flex-wrap items-start gap-3 px-4 py-3" data-testid="task-row">
              <div className="min-w-0 flex-1">
                <p className={`font-medium ${finished ? "text-ink-soft line-through" : "text-ink"}`}>{t.title}</p>
                <p className="mt-0.5 text-xs text-ink-soft">
                  {showDept ? `${TASK_DEPARTMENT_LABELS[t.department]} · ` : ""}
                  {t.due_on ? `${formatDate(t.due_on)}${t.due_time ? ` at ${formatTime(t.due_time)}` : ""}` : "No date"}
                  {t.status === "todo" && t.due_on ? (
                    <span className={tone === "bad" ? "font-semibold text-terracotta" : tone === "warn" ? "font-semibold text-gold-dark" : ""}> · {dueLabel(t.due_on, today)}</span>
                  ) : null}
                  {t.assigned_to ? ` · ${names.get(t.assigned_to) ?? "Assigned"}` : ""}
                  {t.status === "cancelled" ? " · Cancelled" : ""}
                </p>
                {sources.get(t.id) ? (
                  <p className="mt-1 flex flex-wrap gap-x-3 text-xs" data-testid="task-source">
                    {sources.get(t.id)!.map((l) => (
                      <Link key={l.href} href={l.href} className="font-semibold text-gold-dark underline">
                        {l.label}
                      </Link>
                    ))}
                  </p>
                ) : null}
                {t.notes ? <p className="mt-1 whitespace-pre-line text-sm text-ink-soft">{t.notes}</p> : null}
              </div>
              {canWork ? (
                <div className="flex gap-2">
                  {t.status === "todo" ? (
                    <>
                      <StatusButton id={t.id} status="done" label="Done" back={back} primary />
                      <StatusButton id={t.id} status="cancelled" label="Cancel" back={back} />
                    </>
                  ) : (
                    <StatusButton id={t.id} status="todo" label="Reopen" back={back} />
                  )}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function StatusButton({ id, status, label, back, primary }: { id: string; status: string; label: string; back: string; primary?: boolean }) {
  return (
    <form action={setTaskStatusAction}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="status" value={status} />
      <input type="hidden" name="return_to" value={back} />
      <button type="submit" className={primary ? buttonClass : buttonQuietClass}>
        {label}
      </button>
    </form>
  );
}
