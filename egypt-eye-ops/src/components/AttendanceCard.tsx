import Link from "next/link";
import { Card, buttonClass, buttonQuietClass } from "@/components/ui";
import {
  EXPECTED_DAY_MINUTES,
  cairoTime,
  formatMinutes,
  monthRange,
  runningSession,
  staleSessions,
  totalsFor,
  weekRange,
  type AttendanceRow,
} from "@/lib/attendance";
import { checkInAction, checkOutAction } from "@/app/(app)/attendance/actions";

/**
 * Check in / check out and the three totals, for the signed-in person.
 * Used on My Desk and at the top of the Attendance page. Hours are shown for
 * information only: nothing is enforced or deducted.
 */
export function AttendanceCard({
  rows,
  dayOff,
  today,
  nowMs,
  returnTo,
  failed,
  readOnly,
}: {
  rows: AttendanceRow[];
  dayOff: number;
  today: string;
  nowMs: number;
  returnTo: string;
  failed?: boolean;
  readOnly?: boolean;
}) {
  const running = runningSession(rows, nowMs);
  const stale = staleSessions(rows, nowMs);
  const day = totalsFor(rows, today, today, dayOff, nowMs);
  const wk = weekRange(today, dayOff);
  const week = totalsFor(rows, wk.from, wk.to, dayOff, nowMs);
  const mo = monthRange(today);
  const month = totalsFor(rows, mo.from, mo.to, dayOff, nowMs);
  const dayIsOff = day.workingDays === 0;

  return (
    <Card
      title="Attendance"
      className="md:col-span-6"
      action={
        <Link href="/attendance" className="text-sm font-semibold text-gold-dark underline">
          Open
        </Link>
      }
    >
      <div data-testid="attendance-card">
        {failed ? (
          <p data-testid="attendance-failed" className="mb-2 rounded-lg border border-terracotta/40 bg-terracotta/10 px-3 py-2 text-sm text-terracotta">
            Attendance could not be loaded just now. Reload to try again.
          </p>
        ) : null}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p data-testid="attendance-status" className="text-sm text-ink">
            {running ? (
              <>
                <span className="font-semibold text-nile">Checked in</span> at {cairoTime(running.checked_in_at)} ·{" "}
                {formatMinutes(Math.floor((nowMs - Date.parse(running.checked_in_at)) / 60_000))} so far
              </>
            ) : (
              <span className="font-semibold text-ink-soft">Not checked in</span>
            )}
          </p>
          {readOnly || failed ? null : running ? (
            <form action={checkOutAction}>
              <input type="hidden" name="return_to" value={returnTo} />
              <button type="submit" className={buttonQuietClass} data-testid="check-out">Check out</button>
            </form>
          ) : (
            <form action={checkInAction}>
              <input type="hidden" name="return_to" value={returnTo} />
              <button type="submit" className={buttonClass} data-testid="check-in">Check in</button>
            </form>
          )}
        </div>

        {stale.length > 0 ? (
          <p data-testid="attendance-stale" className="mt-2 rounded-lg border border-gold/40 bg-gold/10 px-3 py-2 text-sm text-ink">
            A check-in from {stale[0].work_date} was never closed. It counts for nothing until an admin corrects it.
          </p>
        ) : null}

        <ul className="mt-3 grid grid-cols-3 gap-2">
          <Total
            label="Today"
            testId="attendance-today"
            worked={day.workedMinutes}
            expected={dayIsOff ? 0 : EXPECTED_DAY_MINUTES}
            note={dayIsOff ? "Day off" : undefined}
          />
          <Total label="This week" testId="attendance-week" worked={week.workedMinutes} expected={week.expectedMinutes} />
          <Total label="This month" testId="attendance-month" worked={month.workedMinutes} expected={month.expectedMinutes} />
        </ul>
        <p className="mt-2 text-[11px] text-ink-soft">
          Hours count only after you check out. Expected hours are 7 a working day. They are shown for information; nothing is deducted.
        </p>
      </div>
    </Card>
  );
}

function Total({ label, worked, expected, note, testId }: { label: string; worked: number; expected: number; note?: string; testId: string }) {
  const remaining = Math.max(0, expected - worked);
  const extra = Math.max(0, worked - expected);
  return (
    <li data-testid={testId} className="rounded-xl border border-black/10 bg-sand-dim px-3 py-2">
      <span className="block text-lg font-bold text-ink">{formatMinutes(worked)}</span>
      <span className="block text-[11px] font-semibold uppercase tracking-wider text-ink-soft">{label}</span>
      <span className="mt-0.5 block text-[11px] text-ink-soft">
        {note ?? (expected === 0 ? "" : extra > 0 ? `+${formatMinutes(extra)} extra` : `${formatMinutes(remaining)} left of ${formatMinutes(expected)}`)}
      </span>
    </li>
  );
}
