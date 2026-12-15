import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AttendanceCard } from "@/components/AttendanceCard";
import { Card, Empty, Field, Flash, PageHeader, ReadOnlyNote, buttonClass, buttonDangerClass, buttonQuietClass, inputClass } from "@/components/ui";
import { WEEKDAY_NAMES } from "@/lib/assignments";
import {
  EDIT_LABELS,
  PERIOD_LABELS,
  PERIODS,
  cairoDate,
  cairoTime,
  canCorrectAttendance,
  canSeeAllAttendance,
  countedMinutes,
  dayOffLabel,
  dayOffOf,
  formatMinutes,
  hasAttendance,
  isPeriod,
  monthRange,
  periodRange,
  sessionState,
  totalsFor,
  weekRange,
  type AttendanceEdit,
  type AttendanceRow,
  type Period,
} from "@/lib/attendance";
import { attendanceOverview, dayOffFor, editsFor, sessionsFor, type AttendancePerson } from "@/lib/attendance-queries";
import { requireStaff } from "@/lib/auth";
import { addDays, formatDate, todayInCairo } from "@/lib/dates";
import { formatStamp } from "@/lib/history";
import { isUuid } from "@/lib/queries";
import { addSessionAction, correctSessionAction, setDayOffAction, voidSessionAction } from "./actions";

export const metadata: Metadata = { title: "Attendance" };

type Params = { ok?: string; error?: string; person?: string; period?: string };

/**
 * Attendance. A person sees their own sessions. Admin and the Inspector see
 * everyone's; only Admin adds, corrects or voids (a reason is required and the
 * old times are kept). A login is never counted: people check in on purpose.
 */
export default async function AttendancePage({ searchParams }: { searchParams: Promise<Params> }) {
  const { supabase, staff } = await requireStaff();
  const own = hasAttendance(staff.role);
  const all = canSeeAllAttendance(staff.role);
  if (!own && !all) redirect("/desk");
  const { ok, error, person: personRaw, period: periodRaw } = await searchParams;
  const period: Period = isPeriod(periodRaw) ? periodRaw : "week";
  const today = todayInCairo();
  const nowMs = Date.now();
  const canFix = canCorrectAttendance(staff.role);
  const month = monthRange(today);
  const horizon = addDays(month.from, -7);

  // Who is on screen: someone chosen by Admin/Inspector, otherwise the signed-in person.
  const chosen = all && personRaw && isUuid(personRaw) ? personRaw : null;
  const subjectId = chosen ?? (own ? staff.userId : null);

  let failed = false;
  let overview: Awaited<ReturnType<typeof attendanceOverview>> | null = null;
  let rows: AttendanceRow[] = [];
  let dayOff = dayOffOf(null);
  let edits: AttendanceEdit[] = [];
  try {
    if (all) overview = await attendanceOverview(supabase, horizon);
    if (subjectId) {
      [rows, dayOff] = await Promise.all([sessionsFor(supabase, subjectId, horizon), dayOffFor(supabase, subjectId)]);
      edits = await editsFor(supabase, rows.map((r) => r.id));
    }
  } catch {
    failed = true;
  }

  const people = overview?.people ?? [];
  const subjectName = chosen ? people.find((p) => p.user_id === chosen)?.name ?? "This person" : null;
  const range = periodRange(period, today, dayOff);
  const listed = rows.filter((r) => (r.work_date >= range.from && r.work_date <= range.to) || sessionState(r, nowMs) === "stale");
  const link = (over: Partial<{ person: string | null; period: Period }>) => {
    const q = new URLSearchParams();
    const p = over.person === undefined ? chosen : over.person;
    if (p) q.set("person", p);
    q.set("period", over.period ?? period);
    return `/attendance?${q.toString()}`;
  };

  return (
    <>
      <PageHeader title="Attendance" subtitle="Check in when you start and check out when you stop. A login is not attendance.">
        <Link href="/desk" className="text-sm font-semibold text-gold-dark underline">Back to My Desk</Link>
      </PageHeader>
      <Flash error={error} ok={ok} />
      {failed ? (
        <p data-testid="attendance-page-failed" className="mb-4 rounded-lg border border-terracotta/40 bg-terracotta/10 px-3 py-2 text-sm text-terracotta">
          Attendance could not be loaded just now. This list may be incomplete. Reload to try again.
        </p>
      ) : null}
      {!canFix && all ? <div className="mb-4"><ReadOnlyNote>You are viewing attendance for review. Only an admin can add, correct or void a session.</ReadOnlyNote></div> : null}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-6 [&>*]:min-w-0">
        {subjectId && (!chosen || chosen === staff.userId) && own ? (
          <AttendanceCard rows={rows} dayOff={dayOff} today={today} nowMs={nowMs} returnTo="/attendance" failed={failed} />
        ) : null}

        {chosen && chosen !== staff.userId ? <ChosenSummary name={subjectName ?? ""} rows={rows} dayOff={dayOff} today={today} nowMs={nowMs} /> : null}

        {subjectId ? (
          <Card
            title={chosen && chosen !== staff.userId ? `${subjectName}'s sessions` : "My sessions"}
            className="md:col-span-6"
            action={
              <nav aria-label="Period" className="flex gap-1.5">
                {PERIODS.map((p) => (
                  <Link key={p} href={link({ period: p })} data-testid={`period-${p}`} className={p === period ? buttonClass : buttonQuietClass}>
                    {PERIOD_LABELS[p]}
                  </Link>
                ))}
              </nav>
            }
          >
            <p className="mb-2 text-xs text-ink-soft">
              {range.from === range.to ? formatDate(range.from) : `${formatDate(range.from)} to ${formatDate(range.to)}`} · day off {dayOffLabel(dayOff)}
            </p>
            {listed.length === 0 ? <Empty>No sessions in this period.</Empty> : (
              <ul data-testid="sessions" className="space-y-2">
                {listed.map((r) => (
                  <SessionItem key={r.id} r={r} edits={edits.filter((e) => e.attendance_id === r.id)} nowMs={nowMs} canFix={canFix} person={chosen ?? staff.userId} />
                ))}
              </ul>
            )}
          </Card>
        ) : null}

        {canFix && subjectId ? (
          <>
            <Card title="Add a missed session" className="md:col-span-4">
              <form action={addSessionAction} data-testid="add-session" className="grid gap-3 sm:grid-cols-2">
                <input type="hidden" name="person" value={subjectId} />
                <Field label="Check-in date" name="in_date" type="date" defaultValue={today} required />
                <Field label="Check-in time (Cairo)" name="in_time" type="time" required />
                <Field label="Check-out date" name="out_date" type="date" defaultValue={today} required />
                <Field label="Check-out time (Cairo)" name="out_time" type="time" required />
                <Field label="Reason" name="reason" required maxLength={300} className="sm:col-span-2" />
                <div className="sm:col-span-2"><button type="submit" className={buttonClass}>Add session</button></div>
              </form>
            </Card>
            <Card title="Day off" className="md:col-span-2">
              <form action={setDayOffAction} data-testid="day-off-form" className="space-y-3">
                <input type="hidden" name="person" value={subjectId} />
                <label className="block">
                  <span className="block text-xs font-semibold uppercase tracking-wider text-ink-soft">Weekday off</span>
                  <select name="day_off" defaultValue={String(dayOff)} className={inputClass}>
                    {WEEKDAY_NAMES.map((d, i) => <option key={d} value={i}>{d}</option>)}
                  </select>
                </label>
                <button type="submit" className={buttonQuietClass}>Save</button>
                <p className="text-[11px] text-ink-soft">The week runs from the day after the day off. Not yet confirmed by the business: Friday until you say otherwise.</p>
              </form>
            </Card>
          </>
        ) : null}

        {all && overview ? (
          <Card title="Everyone" className="md:col-span-6">
            <Everyone people={people} rows={overview.rows} dayOffs={overview.dayOffs} today={today} nowMs={nowMs} selected={chosen} />
          </Card>
        ) : null}
      </div>
    </>
  );
}

function ChosenSummary({ name, rows, dayOff, today, nowMs }: { name: string; rows: AttendanceRow[]; dayOff: number; today: string; nowMs: number }) {
  const wk = weekRange(today, dayOff);
  const week = totalsFor(rows, wk.from, wk.to, dayOff, nowMs);
  const mo = monthRange(today);
  const month = totalsFor(rows, mo.from, mo.to, dayOff, nowMs);
  return (
    <Card title={name} className="md:col-span-6">
      <ul className="grid grid-cols-2 gap-2">
        <li data-testid="person-week" className="rounded-xl border border-black/10 bg-sand-dim px-3 py-2">
          <span className="block text-lg font-bold text-ink">{formatMinutes(week.workedMinutes)}</span>
          <span className="block text-[11px] font-semibold uppercase tracking-wider text-ink-soft">This week of {formatMinutes(week.expectedMinutes)}</span>
        </li>
        <li data-testid="person-month" className="rounded-xl border border-black/10 bg-sand-dim px-3 py-2">
          <span className="block text-lg font-bold text-ink">{formatMinutes(month.workedMinutes)}</span>
          <span className="block text-[11px] font-semibold uppercase tracking-wider text-ink-soft">This month of {formatMinutes(month.expectedMinutes)}</span>
        </li>
      </ul>
    </Card>
  );
}

function Everyone({
  people,
  rows,
  dayOffs,
  today,
  nowMs,
  selected,
}: {
  people: AttendancePerson[];
  rows: AttendanceRow[];
  dayOffs: Map<string, number>;
  today: string;
  nowMs: number;
  selected: string | null;
}) {
  if (people.length === 0) return <Empty>No one has attendance yet.</Empty>;
  return (
    <div className="overflow-x-auto">
      <table data-testid="everyone" className="w-full min-w-[34rem] text-left text-sm">
        <thead>
          <tr className="text-[11px] font-bold uppercase tracking-wider text-ink-soft">
            <th className="py-1.5 pr-3">Person</th>
            <th className="py-1.5 pr-3">Now</th>
            <th className="py-1.5 pr-3">Today</th>
            <th className="py-1.5 pr-3">This week</th>
            <th className="py-1.5">Flags</th>
          </tr>
        </thead>
        <tbody>
          {people.map((p) => {
            const mine = rows.filter((r) => r.user_id === p.user_id);
            const off = dayOffOf(dayOffs.get(p.user_id));
            const open = mine.find((r) => sessionState(r, nowMs) === "running");
            const stale = mine.filter((r) => sessionState(r, nowMs) === "stale").length;
            const day = totalsFor(mine, today, today, off, nowMs);
            const wk = weekRange(today, off);
            const week = totalsFor(mine, wk.from, wk.to, off, nowMs);
            return (
              <tr key={p.user_id} data-testid={`person-${p.user_id}`} className={`border-t border-black/5 ${selected === p.user_id ? "bg-gold/10" : ""}`}>
                <td className="py-2 pr-3">
                  <Link href={`/attendance?person=${p.user_id}`} className="font-semibold text-ink underline">{p.name}</Link>
                  {!p.active ? <span className="ml-1 text-[11px] text-ink-soft">(inactive)</span> : null}
                </td>
                <td className="py-2 pr-3">{open ? `In since ${cairoTime(open.checked_in_at)}` : "—"}</td>
                <td className="py-2 pr-3">{formatMinutes(day.workedMinutes)}</td>
                <td className="py-2 pr-3">{formatMinutes(week.workedMinutes)} / {formatMinutes(week.expectedMinutes)}</td>
                <td className="py-2 text-terracotta">{stale > 0 ? `${stale} not closed` : ""}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function SessionItem({ r, edits, nowMs, canFix, person }: { r: AttendanceRow; edits: AttendanceEdit[]; nowMs: number; canFix: boolean; person: string }) {
  const state = sessionState(r, nowMs);
  const mins = countedMinutes(r, nowMs);
  const outTime = r.checked_out_at ? cairoTime(r.checked_out_at) : "";
  return (
    <li data-testid="session" data-state={state} className={`rounded-lg border px-3 py-2 ${state === "void" ? "border-black/10 bg-black/5 text-ink-soft" : "border-black/10 bg-white"}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className={`text-sm ${state === "void" ? "line-through" : "font-semibold text-ink"}`}>
          {formatDate(r.work_date)} · {cairoTime(r.checked_in_at)} to {r.checked_out_at ? outTime : "still open"}
        </p>
        <p className="text-sm text-ink-soft">
          {state === "done" ? formatMinutes(mins) : state === "running" ? "Running" : state === "stale" ? "Not closed: counts for nothing" : "Voided"}
        </p>
      </div>
      {r.source === "admin" ? <p className="text-[11px] text-ink-soft">Added by an admin</p> : null}
      {edits.length > 0 ? (
        <ul data-testid="session-edits" className="mt-1 space-y-0.5 text-[11px] text-ink-soft">
          {edits.map((e) => (
            <li key={e.id}>
              {EDIT_LABELS[e.kind]} · {formatStamp(e.at)} · {e.reason}
              {e.kind === "correct" && e.old_in ? ` (was ${cairoTime(e.old_in)} to ${e.old_out ? cairoTime(e.old_out) : "open"})` : ""}
            </li>
          ))}
        </ul>
      ) : null}
      {r.void_reason && state === "void" ? <p className="mt-1 text-[11px] text-ink-soft">Void reason: {r.void_reason}</p> : null}
      {canFix && state !== "void" ? (
        <details className="mt-2">
          <summary className="cursor-pointer text-xs font-semibold text-gold-dark">{state === "stale" || state === "running" ? "Close or correct" : "Correct or void"}</summary>
          <form action={correctSessionAction} className="mt-2 grid gap-2 sm:grid-cols-2" data-testid="correct-form">
            <input type="hidden" name="person" value={person} />
            <input type="hidden" name="id" value={r.id} />
            <Field label="Check-in date" name="in_date" type="date" defaultValue={r.work_date} required />
            <Field label="Check-in time" name="in_time" type="time" defaultValue={cairoTime(r.checked_in_at)} required />
            <Field label="Check-out date" name="out_date" type="date" defaultValue={r.checked_out_at ? cairoDate(r.checked_out_at) : r.work_date} required />
            <Field label="Check-out time" name="out_time" type="time" defaultValue={outTime} required />
            <Field label="Reason" name="reason" required maxLength={300} className="sm:col-span-2" />
            <div className="sm:col-span-2"><button type="submit" className={buttonClass}>Save correction</button></div>
          </form>
          <form action={voidSessionAction} className="mt-2 flex flex-wrap items-end gap-2" data-testid="void-form">
            <input type="hidden" name="person" value={person} />
            <input type="hidden" name="id" value={r.id} />
            <Field label="Reason to void" name="reason" required maxLength={300} className="min-w-48 flex-1" />
            <button type="submit" className={buttonDangerClass}>Void</button>
          </form>
        </details>
      ) : null}
    </li>
  );
}
