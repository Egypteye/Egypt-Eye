import type { Metadata } from "next";
import Link from "next/link";
import { Card, Empty, Flash, ReadOnlyNote } from "@/components/ui";
import { AssignedRow, WorkRow } from "@/components/DeskParts";
import { FollowupsSection, type FollowupParams } from "@/components/FollowupsSection";
import { countAssigned, groupByRecurrence } from "@/lib/assignments";
import { myAssignedWork, myDepartmentTasks } from "@/lib/assignment-queries";
import { AttendanceCard } from "@/components/AttendanceCard";
import { MessagesCard } from "@/components/MessagesCard";
import { hasAttendance } from "@/lib/attendance";
import { myAttendance } from "@/lib/attendance-queries";
import { messagePeople, myMessages } from "@/lib/message-queries";
import { hasMessages } from "@/lib/messages";
import { requireStaff } from "@/lib/auth";
import { dueBucket, formatDate, todayInCairo } from "@/lib/dates";
import { KIND_LABELS, deskScope, groupByKind, quickActions, sortWork, summarize, type WorkItem } from "@/lib/desk";
import { loadDesk, myRecentActivity } from "@/lib/desk-queries";
import { formatStamp } from "@/lib/history";
import { canSeeFollowups, canWorkTasks } from "@/lib/roles";

export const metadata: Metadata = { title: "My Desk" };

/** Items at the top: urgent, or already late or due today. They are not repeated further down. */
function needsNow(items: WorkItem[]): WorkItem[] {
  return sortWork(items.filter((i) => i.bucket !== "blocked" && (i.priority === "urgent" || i.bucket === "overdue" || i.bucket === "today"))).slice(0, 6);
}

const PER_CARD = 4;

export default async function DeskPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string } & FollowupParams> }) {
  const { supabase, staff } = await requireStaff();
  const { ok, error, ...followupParams } = await searchParams;
  const today = todayInCairo();
  const scope = deskScope(staff.role, staff.department);
  const attendanceOn = hasAttendance(staff.role);
  const messagesOn = hasMessages(staff.role);
  const nowMs = Date.now();
  const [desk, recent, assigned, teamTasks, attendance, inbox] = await Promise.all([
    loadDesk(supabase, { userId: staff.userId, role: staff.role, department: staff.department }, today),
    myRecentActivity(supabase, staff.userId),
    myAssignedWork(supabase, staff.userId, today),
    canWorkTasks(staff.role) ? myDepartmentTasks(supabase, staff.userId) : Promise.resolve({ tasks: [], failed: false }),
    attendanceOn ? myAttendance(supabase, staff.userId, `${today.slice(0, 7)}-01`) : Promise.resolve(null),
    messagesOn ? Promise.all([myMessages(supabase), messagePeople(supabase)]) : Promise.resolve(null),
  ]);
  const failedParts = [...desk.failed, ...(assigned.failed ? ["assigned tasks"] : []), ...(teamTasks.failed ? ["department tasks"] : [])];
  const mine = countAssigned(assigned.items);
  const base = summarize(desk.items);
  // Assigned tasks and department tasks count with the rest of the person's work, so the chips tell one story.
  const teamLate = teamTasks.tasks.filter((t) => dueBucket(t.due_on, today) === "overdue").length;
  const teamToday = teamTasks.tasks.filter((t) => dueBucket(t.due_on, today) === "today").length;
  const summary = { ...base, overdue: base.overdue + mine.overdue + teamLate, dueToday: base.dueToday + mine.today + teamToday };
  const taskGroups = groupByRecurrence(assigned.items);
  const now = needsNow(desk.items);
  const shown = new Set(now.map((i) => i.key));
  const live = desk.items.filter((i) => i.bucket !== "blocked" && !shown.has(i.key));
  const waiting = sortWork(desk.items.filter((i) => i.bucket === "blocked"));
  const groups = groupByKind(live);
  const first = staff.name?.split(" ")[0];
  const actions = quickActions(staff.role, staff.department);

  return (
    <>
      <Flash error={error} ok={ok} />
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

      {failedParts.length > 0 ? (
        <p data-testid="desk-failed" className="mb-3 rounded-lg border border-terracotta/40 bg-terracotta/10 px-3 py-2 text-sm text-terracotta">
          Some work could not be loaded just now ({failedParts.join(", ")}). This list may be incomplete. Reload to try again.
        </p>
      ) : null}

      <ul data-testid="desk-summary" className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Chip label="Overdue" value={summary.overdue} bad />
        <Chip label="Due today" value={summary.dueToday} />
        <Chip label="Waiting on others" value={summary.waiting} />
        <Chip label="Waiting 14+ days" value={summary.aging} bad />
      </ul>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-6 [&>*]:min-w-0">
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

        {attendance ? (
          <AttendanceCard rows={attendance.rows} dayOff={attendance.dayOff} today={today} nowMs={nowMs} returnTo="/desk" failed={attendance.failed} />
        ) : null}

        {inbox ? (
          <MessagesCard
            rows={inbox[0].rows}
            names={new Map(inbox[1].people.map((p) => [p.user_id, p.name]))}
            me={staff.userId}
            failed={inbox[0].failed || inbox[1].failed}
          />
        ) : null}

        {canSeeFollowups(staff.role) ? <FollowupsSection supabase={supabase} staff={staff} params={followupParams} /> : null}

        {taskGroups.length > 0 ? (
          <Card
            title={`My tasks${mine.open > 0 ? ` (${mine.open} open)` : ""}`}
            className="md:col-span-6"
            action={<span className="text-[11px] text-ink-soft">Given to you by an admin</span>}
          >
            <div data-testid="my-tasks" className="grid gap-4 sm:grid-cols-2">
              {taskGroups.map((g) => (
                <div key={g.recurrence} data-testid={`tasks-${g.recurrence}`}>
                  <h3 className="mb-1.5 text-xs font-bold uppercase tracking-wider text-ink-soft">{g.label}</h3>
                  <ul className="space-y-2">
                    {g.items.map((i) => <AssignedRow key={i.key} item={i} canTick={!scope.readOnly} />)}
                  </ul>
                </div>
              ))}
            </div>
          </Card>
        ) : null}

        {teamTasks.tasks.length > 0 ? (
          <Card
            title={`Department tasks for me (${teamTasks.tasks.length})`}
            className="md:col-span-3"
            action={<Link href="/tasks" className="text-sm font-semibold text-gold-dark underline">Open</Link>}
          >
            <ul data-testid="team-tasks" className="space-y-2">
              {teamTasks.tasks.slice(0, PER_CARD).map((t) => (
                <li key={t.id}>
                  <Link href="/tasks" className="block rounded-lg border border-black/10 bg-white px-3 py-2 hover:border-gold-dark">
                    <span className="font-semibold text-ink">{t.title}</span>
                    <span className="mt-0.5 block text-[11px] text-ink-soft">{t.due_on ? `Due ${formatDate(t.due_on)}` : "No date"}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}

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

      {desk.items.length === 0 && assigned.items.length === 0 && scope.kinds.length > 0 && failedParts.length === 0 ? (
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
