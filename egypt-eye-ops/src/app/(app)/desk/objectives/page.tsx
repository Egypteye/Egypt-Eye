import type { Metadata } from "next";
import Link from "next/link";
import { Flash, buttonClass, inputClass } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { formatDate, todayInCairo } from "@/lib/dates";
import { audienceLabel, objectiveStatus, progressLabel } from "@/lib/home";
import { listObjectives, listPeople, type ObjectiveView } from "@/lib/home-queries";
import { canManageHome } from "@/lib/roles";
import { AddBox, Lbl, WhoFor, pill, smallButton, smallPrimary } from "../../home/parts";
import { addObjectiveAction, closeObjectiveAction, setObjectiveDoneAction } from "./actions";

export const metadata: Metadata = { title: "Daily objectives" };

const OBJECTIVE_PILL = {
  done: "bg-emerald-100 text-emerald-800",
  overdue: "bg-rose-100 text-rose-800",
  due_today: "bg-amber-100 text-amber-800",
  open: "bg-white text-slate-600 ring-1 ring-slate-200",
} as const;

/**
 * Daily objectives. They used to sit on Home; Home is now the personal page,
 * so they live with the rest of the day's work under My Desk.
 */
export default async function ObjectivesPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { supabase, staff } = await requireStaff();
  const { ok, error } = await searchParams;
  const manager = canManageHome(staff.role);
  const today = todayInCairo();
  const people = await listPeople(supabase);
  const objectives = await listObjectives(supabase, staff.userId, manager ? people : null);
  const nameOf = (id: string) => {
    const p = people.find((x) => x.user_id === id);
    return p ? (p.name ?? p.email) : null;
  };
  const forMe = (o: ObjectiveView) => o.scope === "company" || (o.scope === "department" && o.department === staff.role) || o.assignee === staff.userId;

  return (
    <div className="mx-auto max-w-3xl">
      <Flash error={error} ok={ok} />
      <div className="mb-4">
        <Link href="/desk" className="text-xs font-semibold text-ink-soft hover:text-ink">
          ← My Desk
        </Link>
        <h1 className="mt-1 text-2xl font-bold text-ink">Daily objectives</h1>
        <p className="text-sm text-ink-soft">What management has asked of the team. Tick yours when it is done.</p>
      </div>

      {objectives.length === 0 ? (
        <p className="rounded-2xl bg-white px-4 py-6 text-sm text-slate-600 ring-1 ring-black/5" data-testid="objectives-empty">
          No objectives right now. Enjoy the quiet.
        </p>
      ) : (
        <ul className="space-y-2.5" data-testid="objectives">
          {objectives.map((o) => {
            const mine = forMe(o);
            const status = objectiveStatus(o.done, o.due_on, today);
            const label = status === "done" ? "Done" : status === "overdue" ? `Overdue · ${formatDate(o.due_on!)}` : status === "due_today" ? "Due today" : o.due_on ? `Due ${formatDate(o.due_on)}` : "No due date";
            return (
              <li key={o.id} className="rounded-2xl bg-white px-4 py-3 ring-1 ring-sky-100" data-testid="objective">
                <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
                  <div className="min-w-0 flex-1">
                    <p className={`font-medium ${o.done && mine ? "text-slate-400 line-through" : "text-slate-800"}`}>{o.title}</p>
                    {o.description ? <p className="mt-0.5 text-sm text-slate-600">{o.description}</p> : null}
                    <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                      <span className={`${pill} ${OBJECTIVE_PILL[status]}`}>{label}</span>
                      <span>{audienceLabel({ scope: o.scope, department: o.department, assignee: o.assignee }, nameOf)}</span>
                      {manager && o.totalCount !== undefined ? <span className="text-sky-800">· {progressLabel(o.doneCount ?? 0, o.totalCount)}</span> : null}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {mine ? (
                      <form action={setObjectiveDoneAction.bind(null, o.id)}>
                        <input type="hidden" name="done" value={o.done ? "no" : "yes"} />
                        <button type="submit" className={o.done ? smallButton : smallPrimary}>
                          {o.done ? "Undo" : "Mark done"}
                        </button>
                      </form>
                    ) : null}
                    {manager ? (
                      <form action={closeObjectiveAction.bind(null, o.id)}>
                        <button type="submit" className={smallButton}>
                          Close
                        </button>
                      </form>
                    ) : null}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {manager ? (
        <AddBox label="Add an objective">
          <form action={addObjectiveAction} className="space-y-3">
            <label className="block">
              <Lbl>Title</Lbl>
              <input name="title" required maxLength={120} className={inputClass} />
            </label>
            <label className="block">
              <Lbl>Short description (optional)</Lbl>
              <textarea name="body" rows={2} maxLength={600} className={inputClass} />
            </label>
            <label className="block">
              <Lbl>Due date (optional)</Lbl>
              <input name="due_on" type="date" className={inputClass} />
            </label>
            <WhoFor people={people} allowPeople={false} allowPerson />
            <button type="submit" className={buttonClass}>
              Add objective
            </button>
          </form>
        </AddBox>
      ) : null}
    </div>
  );
}
