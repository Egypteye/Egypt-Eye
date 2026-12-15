import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Card, Empty } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { formatMinutes } from "@/lib/attendance";
import { formatDate, todayInCairo } from "@/lib/dates";
import { waitHref } from "@/lib/waiting";
import { HANDOVER_DAYS, canSeeWorkload, type GroupLoad, type PersonLoad } from "@/lib/workload";
import { loadWorkload } from "@/lib/workload-queries";

export const metadata: Metadata = { title: "Team workload" };

/**
 * Team workload (Admin only). Open work next to the hours logged this week, per
 * person and per team, plus what has been waiting on someone else for too long.
 * Everyone is listed A to Z on purpose: this is for rebalancing and unsticking
 * work, not a leaderboard, so nothing is scored, graded or ordered by load.
 */
export default async function WorkloadPage() {
  const { supabase, staff } = await requireStaff();
  if (!canSeeWorkload(staff.role)) redirect("/desk");
  const today = todayInCairo();
  const { workload: w, failed } = await loadWorkload(supabase, today, Date.now());

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink">Team workload</h1>
          <p className="text-sm text-ink-soft">
            {formatDate(today)} · open work next to hours logged this week. Listed A to Z, not ranked: this is for sharing work out, not for judging anyone.
          </p>
        </div>
        <Link href="/desk" className="text-sm font-semibold text-gold-dark underline">
          Back to My Desk
        </Link>
      </div>
      {failed.length > 0 ? (
        <p role="alert" data-testid="workload-failed" className="mb-3 rounded-lg border border-terracotta/40 bg-terracotta/10 px-3 py-2 text-sm text-terracotta">
          Some information could not be loaded ({failed.join(", ")}). The numbers below may be incomplete.
        </p>
      ) : null}

      <div className="grid gap-4 md:grid-cols-6">
        <Card title="By team" className="md:col-span-6">
          {w.groups.length === 0 ? (
            <Empty>No active team members.</Empty>
          ) : (
            <ul data-testid="workload-groups" className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {w.groups.map((g) => (
                <GroupCard key={g.group} g={g} />
              ))}
            </ul>
          )}
          <p data-testid="workload-unowned" className="mt-3 text-sm text-ink-soft">
            Inquiries nobody owns yet: <strong className="text-ink">{w.unownedLeads}</strong>
            {w.unownedLeadsLate > 0 ? <span className="text-terracotta"> ({w.unownedLeadsLate} with a late follow-up)</span> : null}
          </p>
        </Card>

        <Card title={`Delayed handovers (${w.delayed.length})`} className="md:col-span-6">
          <p className="mb-2 text-xs text-ink-soft">
            Marked as &quot;waiting on&quot; for {HANDOVER_DAYS} days or more, on a booking or inquiry that is still open. Longest first.
          </p>
          {w.delayed.length === 0 ? (
            <p data-testid="workload-no-delayed" className="text-sm text-ink-soft">
              Nothing has been waiting on someone for {HANDOVER_DAYS} days or more.
            </p>
          ) : (
            <ul data-testid="workload-delayed" className="space-y-2">
              {w.delayed.map((d) => (
                <li key={d.id} data-testid="delayed-item">
                  <Link href={waitHref(d.record_kind, d.record_id, d.record_label)} className="block rounded-lg border border-black/10 bg-white px-3 py-2 hover:border-gold-dark">
                    <span className="flex items-start justify-between gap-2">
                      <span className="min-w-0 font-semibold text-ink">{d.record_label}</span>
                      <span className="shrink-0 text-xs font-bold text-terracotta">{d.days} days</span>
                    </span>
                    <span className="mt-0.5 block text-xs text-ink-soft">
                      Waiting on {d.on_label} · marked by {d.setByName}
                      {d.note ? ` · ${d.note}` : ""}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="By person" className="md:col-span-6">
          {w.people.length === 0 ? (
            <Empty>No active team members.</Empty>
          ) : (
            <ul data-testid="workload-people" className="grid gap-2 md:grid-cols-2">
              {w.people.map((p) => (
                <PersonCard key={p.user_id} p={p} />
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}

function Stat({ label, value, warn = false }: { label: string; value: string | number; warn?: boolean }) {
  return (
    <div>
      <dt className="text-[11px] font-semibold uppercase tracking-wide text-ink-soft">{label}</dt>
      <dd className={`text-lg font-bold ${warn ? "text-terracotta" : "text-ink"}`}>{value}</dd>
    </div>
  );
}

function hours(worked: number, expected: number): string {
  return `${formatMinutes(worked)} of ${formatMinutes(expected)}`;
}

function GroupCard({ g }: { g: GroupLoad }) {
  return (
    <li data-testid="workload-group" data-group={g.group} className="rounded-lg border border-black/10 bg-white px-3 py-2">
      <p className="font-semibold text-ink">
        {g.label} <span className="text-xs font-normal text-ink-soft">· {g.people} {g.people === 1 ? "person" : "people"}</span>
      </p>
      <dl className="mt-1 grid grid-cols-3 gap-2">
        <Stat label="Open" value={g.open} />
        <Stat label="Late" value={g.late} warn={g.late > 0} />
        <Stat label="Waiting" value={g.marks} />
      </dl>
      <p className="mt-1 text-[11px] text-ink-soft">
        Hours this week: {hours(g.workedMinutes, g.expectedMinutes)}
        {g.delayedMarks > 0 ? ` · ${g.delayedMarks} delayed handover${g.delayedMarks === 1 ? "" : "s"}` : ""}
      </p>
    </li>
  );
}

function PersonCard({ p }: { p: PersonLoad }) {
  return (
    <li data-testid="workload-person" data-name={p.name} className="rounded-lg border border-black/10 bg-white px-3 py-2">
      <p className="font-semibold text-ink">{p.name}</p>
      <dl className="mt-1 grid grid-cols-4 gap-2">
        <Stat label="Open" value={p.open} />
        <Stat label="Late" value={p.late} warn={p.late > 0} />
        <Stat label="Waiting" value={p.marks} />
        <Stat label="Oldest late" value={p.oldestLateDays > 0 ? `${p.oldestLateDays}d` : "–"} warn={p.oldestLateDays >= 7} />
      </dl>
      <p className="mt-1 text-[11px] text-ink-soft">
        {p.leads} inquir{p.leads === 1 ? "y" : "ies"} · {p.assigned} assigned task{p.assigned === 1 ? "" : "s"} · {p.deptTasks} department task{p.deptTasks === 1 ? "" : "s"}
        {p.tracksHours ? ` · hours this week: ${hours(p.workedMinutes, p.expectedMinutes)}` : ""}
        {p.delayedMarks > 0 ? ` · ${p.delayedMarks} delayed handover${p.delayedMarks === 1 ? "" : "s"}` : ""}
      </p>
    </li>
  );
}
