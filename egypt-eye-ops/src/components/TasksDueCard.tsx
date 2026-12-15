import Link from "next/link";
import { Card } from "@/components/ui";
import { dueLabel, formatDate, formatTime } from "@/lib/dates";
import { TASK_DEPARTMENT_LABELS, type Task } from "@/lib/tasks";

/**
 * A small card of tasks that are overdue or due today. Shows nothing at all
 * when there are none, so a quiet day stays quiet.
 */
export function TasksDueCard({ tasks, today, showDepartment = false }: { tasks: Task[]; today: string; showDepartment?: boolean }) {
  if (tasks.length === 0) return null;
  const shown = tasks.slice(0, 5);
  return (
    <Card
      title={`Tasks due (${tasks.length})`}
      className="mb-5"
      action={
        <Link href="/tasks" className="text-xs font-semibold text-gold-dark underline">
          All tasks
        </Link>
      }
    >
      <ul className="divide-y divide-line-soft" data-testid="tasks-due">
        {shown.map((t) => (
          <li key={t.id} className="px-4 py-2 text-sm" data-testid="task-due-row">
            <span className="font-medium text-ink">{t.title}</span>
            <span className="block text-xs text-ink-soft">
              {showDepartment ? `${TASK_DEPARTMENT_LABELS[t.department]} · ` : ""}
              {t.due_on ? formatDate(t.due_on) : ""}
              {t.due_time ? ` at ${formatTime(t.due_time)}` : ""}
              {t.due_on ? ` · ${dueLabel(t.due_on, today)}` : ""}
            </span>
          </li>
        ))}
      </ul>
      {tasks.length > shown.length ? <p className="px-4 py-2 text-xs text-ink-soft">and {tasks.length - shown.length} more</p> : null}
    </Card>
  );
}
