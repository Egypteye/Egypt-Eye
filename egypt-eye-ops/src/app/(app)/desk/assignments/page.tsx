import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Card, Empty, Field, Flash, PageHeader, ReadOnlyNote, SelectField, TextArea, buttonClass, buttonDangerClass, inputClass } from "@/components/ui";
import {
  ASSIGNMENT_PRIORITIES,
  ASSIGNMENT_PRIORITY_LABELS,
  DAY_OFF,
  RECURRENCES,
  RECURRENCE_LABELS,
  WEEKDAY_NAMES,
  scheduleLabel,
  summarizeAssignment,
} from "@/lib/assignments";
import { assignmentOverview } from "@/lib/assignment-queries";
import { requireStaff } from "@/lib/auth";
import { formatDate, todayInCairo } from "@/lib/dates";
import { formatStamp } from "@/lib/history";
import { canManageTeam } from "@/lib/roles";
import { cancelAssignmentAction, createAssignmentAction, voidCompletionAction } from "../actions";

export const metadata: Metadata = { title: "Assigned tasks" };

type Params = { ok?: string; error?: string };

/** Admin gives tasks to people and sees who did them. The Inspector reads the same list and changes nothing. */
export default async function AssignmentsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const { supabase, staff } = await requireStaff();
  const canManage = canManageTeam(staff.role);
  if (!canManage && staff.role !== "inspector") redirect("/desk");
  const { ok, error } = await searchParams;
  const today = todayInCairo();

  let overview: Awaited<ReturnType<typeof assignmentOverview>> | null = null;
  try {
    overview = await assignmentOverview(supabase, today);
  } catch {
    overview = null;
  }

  const rows = overview?.rows ?? [];
  const completions = overview?.completions ?? [];
  const names = overview?.names ?? new Map<string, string>();
  const active = rows.filter((r) => r.assignment.status === "active");
  const cancelled = rows.filter((r) => r.assignment.status === "cancelled");
  const summaries = new Map(rows.map((r) => [r.assignment.id, summarizeAssignment(r.assignment, completions, today)]));
  const totalMissed = active.reduce((n, r) => n + (summaries.get(r.assignment.id)?.missed ?? 0), 0);
  const totalDone = active.reduce((n, r) => n + (summaries.get(r.assignment.id)?.done ?? 0), 0);
  const totalDue = active.reduce((n, r) => n + (summaries.get(r.assignment.id)?.due ?? 0), 0);

  return (
    <>
      <PageHeader title="Assigned tasks" subtitle="Tasks given to people, once or on a schedule. Who did what, and what was missed.">
        <Link href="/desk" className="text-sm font-semibold text-gold-dark underline">Back to My Desk</Link>
      </PageHeader>
      <Flash error={error} ok={ok} />
      {!canManage ? <div className="mb-4"><ReadOnlyNote>You are viewing assigned tasks for review. Only an admin can assign, cancel or void.</ReadOnlyNote></div> : null}
      {overview === null ? (
        <p data-testid="assignments-failed" className="mb-4 rounded-lg border border-terracotta/40 bg-terracotta/10 px-3 py-2 text-sm text-terracotta">
          The assigned tasks could not be loaded just now. Reload to try again.
        </p>
      ) : null}

      <ul data-testid="assignments-summary" className="mb-4 grid grid-cols-3 gap-2">
        <Stat label="Active tasks" value={active.length} />
        <Stat label="Done (30 days)" value={totalDone} note={totalDue > 0 ? `of ${totalDue} due` : undefined} />
        <Stat label="Missed (30 days)" value={totalMissed} bad />
      </ul>

      <div className="grid gap-4 lg:grid-cols-3">
        {canManage ? (
          <Card title="Assign a task" className="lg:col-span-1">
            <form action={createAssignmentAction} className="space-y-3" data-testid="assign-form">
              <Field label="Title" name="title" required maxLength={200} />
              <TextArea label="Description" name="description" rows={2} />
              <fieldset>
                <legend className="text-xs font-semibold uppercase tracking-wider text-ink-soft">Who <span className="text-terracotta">*</span></legend>
                <div className="mt-1 max-h-40 space-y-1 overflow-y-auto rounded-lg border border-black/10 p-2">
                  {(overview?.people ?? []).map((p) => (
                    <label key={p.user_id} className="flex items-center gap-2 text-sm">
                      <input type="checkbox" name="assigned_to" value={p.user_id} className="size-4" />
                      {p.name}
                    </label>
                  ))}
                  {(overview?.people ?? []).length === 0 ? <p className="text-xs text-ink-soft">No one to assign to yet.</p> : null}
                </div>
              </fieldset>
              <SelectField label="How often" name="recurrence" options={RECURRENCES.map((r) => ({ value: r, label: RECURRENCE_LABELS[r] }))} defaultValue="none" />
              <SelectField label="Priority" name="priority" options={ASSIGNMENT_PRIORITIES.map((p) => ({ value: p, label: ASSIGNMENT_PRIORITY_LABELS[p] }))} defaultValue="normal" />
              <Field label="Starts on" name="start_on" type="date" defaultValue={today} />
              <Field label="Due date (one time only)" name="due_on" type="date" />
              <Field label="Repeats until (optional)" name="ends_on" type="date" hint="Leave empty to repeat until you cancel it." />
              <label className="block">
                <span className="block text-xs font-semibold uppercase tracking-wider text-ink-soft">Weekday (weekly only)</span>
                <select name="weekday" defaultValue="" className={inputClass}>
                  <option value="">—</option>
                  {WEEKDAY_NAMES.map((d, i) => (i === DAY_OFF ? null : <option key={d} value={i}>{d}</option>))}
                </select>
              </label>
              <Field label="Day of the month (monthly only)" name="month_day" type="number" min={1} max={31} hint="A short month uses its last day. A day off moves to the next working day." />
              <button type="submit" className={buttonClass}>Assign task</button>
            </form>
          </Card>
        ) : null}

        <div className={canManage ? "space-y-4 lg:col-span-2" : "space-y-4 lg:col-span-3"}>
          {active.length === 0 ? <Empty>No tasks have been assigned yet.</Empty> : null}
          {active.map(({ assignment: a, assigneeName }) => {
            const s = summaries.get(a.id)!;
            const live = completions.filter((c) => c.assignment_id === a.id && c.voided_at === null).sort((x, y) => y.occurrence_on.localeCompare(x.occurrence_on));
            return (
              <section key={a.id} data-testid="assignment" data-title={a.title} className="rounded-xl border border-black/10 bg-white p-4 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="font-bold text-ink">{a.title}</h3>
                    <p className="text-xs text-ink-soft">
                      {assigneeName} · {scheduleLabel(a)} · {ASSIGNMENT_PRIORITY_LABELS[a.priority]} · from {formatDate(a.start_on)}
                      {a.due_on ? ` · due ${formatDate(a.due_on)}` : ""}
                      {a.ends_on ? ` · until ${formatDate(a.ends_on)}` : ""}
                    </p>
                  </div>
                  {canManage ? (
                    <form action={cancelAssignmentAction}>
                      <input type="hidden" name="id" value={a.id} />
                      <button type="submit" className={`${buttonDangerClass} !min-h-9 !px-3 !text-xs`}>Cancel task</button>
                    </form>
                  ) : null}
                </div>
                <p data-testid="assignment-summary" className="mt-2 text-sm">
                  <span className="font-semibold">Done {s.done} of {s.due}</span>
                  {s.missed > 0 ? <span className="ml-3 font-bold text-terracotta">{s.missed} missed</span> : <span className="ml-3 text-ink-soft">none missed</span>}
                  {s.openToday > 0 ? <span className="ml-3 text-ink-soft">due today, not done yet</span> : null}
                </p>
                {s.recent.length > 0 ? (
                  <ul className="mt-2 flex flex-wrap gap-1" aria-label="Recent days">
                    {s.recent.slice(0, 14).map((r) => (
                      <li
                        key={r.day}
                        title={`${formatDate(r.day)}: ${r.done ? "done" : r.day === today ? "not done yet" : "missed"}`}
                        className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${r.done ? "bg-nile/15 text-nile" : r.day === today ? "bg-black/5 text-ink-soft" : "bg-terracotta/15 text-terracotta"}`}
                      >
                        {r.day.slice(5)} {r.done ? "✓" : r.day === today ? "…" : "✗"}
                      </li>
                    ))}
                  </ul>
                ) : null}
                {live.length > 0 ? (
                  <details className="mt-2 text-sm">
                    <summary className="cursor-pointer text-xs font-semibold text-gold-dark">Completions ({live.length})</summary>
                    <ul className="mt-2 space-y-2">
                      {live.slice(0, 20).map((c) => (
                        <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span>
                            {formatDate(c.occurrence_on)} · {(c.done_by && names.get(c.done_by)) || "Someone"} · {formatStamp(c.done_at)}
                            {c.note ? ` · “${c.note}”` : ""}
                          </span>
                          {canManage ? (
                            <form action={voidCompletionAction} className="flex items-center gap-1">
                              <input type="hidden" name="id" value={c.id} />
                              <input name="reason" required maxLength={300} placeholder="Reason" aria-label="Reason for voiding" className="min-h-9 w-36 rounded-lg border border-black/20 px-2 text-xs" />
                              <button type="submit" className={`${buttonDangerClass} !min-h-9 !px-3 !text-xs`}>Void</button>
                            </form>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : null}
              </section>
            );
          })}

          {cancelled.length > 0 ? (
            <Card title={`Cancelled (${cancelled.length})`}>
              <ul className="space-y-1 text-sm text-ink-soft">
                {cancelled.map(({ assignment: a, assigneeName }) => (
                  <li key={a.id}>
                    {a.title} · {assigneeName} · {scheduleLabel(a)}
                    {a.cancelled_at ? ` · cancelled ${formatStamp(a.cancelled_at)}` : ""}
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
        </div>
      </div>
    </>
  );
}

function Stat({ label, value, note, bad }: { label: string; value: number; note?: string; bad?: boolean }) {
  return (
    <li className="rounded-xl border border-black/10 bg-white px-3 py-2 shadow-sm">
      <span className={`block text-2xl font-bold ${bad && value > 0 ? "text-terracotta" : "text-ink"}`}>
        {value}
        {note ? <span className="ml-1 text-xs font-medium text-ink-soft">{note}</span> : null}
      </span>
      <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-soft">{label}</span>
    </li>
  );
}
