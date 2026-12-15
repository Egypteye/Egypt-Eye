import Link from "next/link";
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
