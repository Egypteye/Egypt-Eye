import Link from "next/link";
import { completeOccurrenceAction } from "@/app/(app)/desk/actions";
import { ASSIGNMENT_PRIORITY_LABELS, scheduleLabel, type AssignedItem, type AssignmentPriority } from "@/lib/assignments";
import { formatDate } from "@/lib/dates";
import { BUCKET_LABELS, PRIORITY_LABELS, ageLabel, type Priority, type WorkItem } from "@/lib/desk";

// Small display pieces for My Desk. They only draw what desk.ts has already decided.

const PRIORITY_STYLES: Record<Priority, string> = {
  urgent: "bg-terracotta text-white",
  high: "bg-terracotta/15 text-terracotta",
  normal: "bg-gold/20 text-gold-dark",
  low: "bg-black/5 text-ink-soft",
};

export function PriorityBadge({ priority }: { priority: Priority }) {
  return <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide ${PRIORITY_STYLES[priority]}`}>{PRIORITY_LABELS[priority]}</span>;
}

/** One line of work: what, why, who owns it, how long, and a link to the real record. */
export function WorkRow({ item }: { item: WorkItem }) {
  return (
    <li>
      <Link
        href={item.href}
        data-testid="work-item"
        data-kind={item.kind}
        data-key={item.key}
        className="block rounded-lg border border-black/10 bg-white px-3 py-2 hover:border-gold-dark"
      >
        <span className="flex items-start justify-between gap-2">
          <span className="min-w-0 font-semibold text-ink">{item.title}</span>
          <PriorityBadge priority={item.priority} />
        </span>
        <span className="mt-0.5 block text-xs text-ink-soft">{item.detail}</span>
        <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-ink-soft">
          <span>{item.mine ? "Yours" : item.owner}</span>
          <span className={item.bucket === "overdue" ? "font-bold text-terracotta" : ""}>{BUCKET_LABELS[item.bucket]}</span>
          {item.waitingOn ? <span>Waiting on: {item.waitingOn}</span> : null}
          <span className={item.ageDays >= 14 ? "font-bold text-terracotta" : ""}>Waiting {ageLabel(item.ageDays)}</span>
        </span>
      </Link>
    </li>
  );
}

const ASSIGNED_STYLES: Record<AssignmentPriority, string> = PRIORITY_STYLES;

/** One task Admin gave to this person, for one day, with a button to mark it done. */
export function AssignedRow({ item, canTick }: { item: AssignedItem; canTick: boolean }) {
  const a = item.assignment;
  const when =
    item.done ? `Done · ${formatDate(item.occurrenceOn)}`
    : item.state === "overdue" ? `Overdue by ${item.lateDays} day${item.lateDays === 1 ? "" : "s"} · was due ${formatDate(item.occurrenceOn)}`
    : item.state === "today" ? "Due today"
    : `Due ${formatDate(item.occurrenceOn)}`;
  return (
    <li
      data-testid="assigned-item"
      data-key={item.key}
      data-state={item.done ? "done" : item.state}
      className={`rounded-lg border px-3 py-2 ${item.done ? "border-black/5 bg-black/[0.02]" : "border-black/10 bg-white"}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className={`font-semibold ${item.done ? "text-ink-soft line-through" : "text-ink"}`}>{a.title}</p>
          {a.description ? <p className="mt-0.5 text-xs text-ink-soft">{a.description}</p> : null}
        </div>
        <span className={`inline-block shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide ${ASSIGNED_STYLES[a.priority]}`}>
          {ASSIGNMENT_PRIORITY_LABELS[a.priority]}
        </span>
      </div>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] text-ink-soft">
          <span className={!item.done && item.state === "overdue" ? "font-bold text-terracotta" : ""}>{when}</span> · {scheduleLabel(a)}
        </p>
        {!item.done && canTick ? (
          <form action={completeOccurrenceAction}>
            <input type="hidden" name="assignment_id" value={a.id} />
            <input type="hidden" name="occurrence_on" value={item.occurrenceOn} />
            <input type="hidden" name="return_to" value="/desk" />
            <button type="submit" className="min-h-9 rounded-lg bg-ink px-3 text-xs font-semibold text-cream hover:bg-ink/90">
              Mark done
            </button>
          </form>
        ) : null}
      </div>
    </li>
  );
}
