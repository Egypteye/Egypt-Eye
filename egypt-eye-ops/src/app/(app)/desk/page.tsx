import type { Metadata } from "next";
import Link from "next/link";
import { Card, Empty, ReadOnlyNote } from "@/components/ui";
import { WorkRow } from "@/components/DeskParts";
import { requireStaff } from "@/lib/auth";
import { formatDate, todayInCairo } from "@/lib/dates";
import { KIND_LABELS, deskScope, groupByKind, quickActions, sortWork, summarize, type WorkItem } from "@/lib/desk";
import { loadDesk, myRecentActivity } from "@/lib/desk-queries";
import { formatStamp } from "@/lib/history";

export const metadata: Metadata = { title: "My Desk" };

/** Items at the top: urgent, or already late or due today. They are not repeated further down. */
function needsNow(items: WorkItem[]): WorkItem[] {
  return sortWork(items.filter((i) => i.bucket !== "blocked" && (i.priority === "urgent" || i.bucket === "overdue" || i.bucket === "today"))).slice(0, 6);
}

const PER_CARD = 4;

export default async function DeskPage() {
  const { supabase, staff } = await requireStaff();
  const today = todayInCairo();
  const scope = deskScope(staff.role, staff.department);
  const [desk, recent] = await Promise.all([
    loadDesk(supabase, { userId: staff.userId, role: staff.role, department: staff.department }, today),
    myRecentActivity(supabase, staff.userId),
  ]);
  const summary = summarize(desk.items);
  const now = needsNow(desk.items);
  const shown = new Set(now.map((i) => i.key));
  const live = desk.items.filter((i) => i.bucket !== "blocked" && !shown.has(i.key));
  const waiting = sortWork(desk.items.filter((i) => i.bucket === "blocked"));
  const groups = groupByKind(live);
  const first = staff.name?.split(" ")[0];
  const actions = quickActions(staff.role, staff.department);

  return (
    <>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink">My Desk{first ? ` · ${first}` : ""}</h1>
          <p className="text-sm text-ink-soft">
            {formatDate(today)} · {scope.label}
          </p>
        </div>
        <Link href="/desk/work" className="text-sm font-semibold text-gold-dark underline">
          All my work
        </Link>
      </div>

      {scope.readOnly ? <ReadOnlyNote>You are viewing this desk for review. Nothing here can be changed from the desk.</ReadOnlyNote> : null}

      {desk.failed.length > 0 ? (
        <p data-testid="desk-failed" className="mb-3 rounded-lg border border-terracotta/40 bg-terracotta/10 px-3 py-2 text-sm text-terracotta">
          Some work could not be loaded just now ({desk.failed.join(", ")}). This list may be incomplete. Reload to try again.
        </p>
      ) : null}

      <ul data-testid="desk-summary" className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Chip label="Overdue" value={summary.overdue} bad />
        <Chip label="Due today" value={summary.dueToday} />
        <Chip label="Waiting on others" value={summary.waiting} />
        <Chip label="Waiting 14+ days" value={summary.aging} bad />
      </ul>

      <div className="grid gap-4 md:grid-cols-6">
        <Card title="Needs you now" className="md:col-span-4">
          {now.length === 0 ? (
            <p data-testid="desk-clear" className="text-sm text-ink-soft">
              {scope.kinds.length === 0
                ? "Nothing is generated for this desk yet. Marketing content and campaign work will appear here once the Marketing planner exists."
                : "Nothing is urgent, late or due today."}
            </p>
          ) : (
            <ul className="space-y-2">{now.map((i) => <WorkRow key={i.key} item={i} />)}</ul>
          )}
        </Card>

        <Card title="Quick actions" className="md:col-span-2">
          <ul className="flex flex-wrap gap-2">
            {actions.map((a) => (
              <li key={a.href}>
                <Link href={a.href} className="inline-block rounded-full border border-black/10 bg-sand-dim px-3 py-1.5 text-sm font-semibold text-ink hover:border-gold-dark">
                  {a.label}
                </Link>
              </li>
            ))}
          </ul>
        </Card>

        {groups.map((g, idx) => (
          <Card
            key={g.kind}
            title={`${KIND_LABELS[g.kind]} (${g.items.length})`}
            className={idx % 3 === 0 ? "md:col-span-3" : idx % 3 === 1 ? "md:col-span-3" : "md:col-span-6"}
            action={g.items.length > PER_CARD ? <Link href={`/desk/work?kind=${g.kind}`} className="text-sm font-semibold text-gold-dark underline">All {g.items.length}</Link> : undefined}
          >
            <ul className="space-y-2">{g.items.slice(0, PER_CARD).map((i) => <WorkRow key={i.key} item={i} />)}</ul>
          </Card>
        ))}

        {waiting.length > 0 ? (
          <Card title={`Waiting on others (${waiting.length})`} className="md:col-span-3">
            <ul className="space-y-2">{waiting.slice(0, PER_CARD).map((i) => <WorkRow key={i.key} item={i} />)}</ul>
            {waiting.length > PER_CARD ? <p className="mt-2 text-xs"><Link href="/desk/work?kind=awaiting_deposit" className="font-semibold text-gold-dark underline">See all {waiting.length}</Link></p> : null}
          </Card>
        ) : null}

        <Card title="My recent activity" className="md:col-span-3">
          {recent.length === 0 ? (
            <p className="text-sm text-ink-soft">Nothing recorded yet.</p>
          ) : (
            <ul className="space-y-1.5 text-sm">
              {recent.map((r) => (
                <li key={r.id} className="flex items-baseline justify-between gap-2">
                  {r.href ? <Link href={r.href} className="min-w-0 truncate underline">{r.text}</Link> : <span className="min-w-0 truncate">{r.text}</span>}
                  <span className="shrink-0 text-[11px] text-ink-soft">{formatStamp(r.when)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {desk.items.length === 0 && scope.kinds.length > 0 && desk.failed.length === 0 ? (
        <div className="mt-4">
          <Empty>Everything is up to date. There is no unfinished work waiting for you.</Empty>
        </div>
      ) : null}
    </>
  );
}

function Chip({ label, value, bad }: { label: string; value: number; bad?: boolean }) {
  return (
    <li className="rounded-xl border border-black/10 bg-white px-3 py-2 shadow-sm">
      <span className={`block text-2xl font-bold ${bad && value > 0 ? "text-terracotta" : "text-ink"}`}>{value}</span>
      <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-soft">{label}</span>
    </li>
  );
}
