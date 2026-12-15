import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Card, Empty, buttonClass, inputClass } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { formatDuration, MIN_SAMPLE, canSeeAnalytics, parseFilters, type GroupRow, type Rate, type Stat } from "@/lib/analytics";
import { loadAnalytics } from "@/lib/analytics-queries";
import { addDays, daysBetween, formatDate, todayInCairo } from "@/lib/dates";

export const metadata: Metadata = { title: "Lead analytics" };

/**
 * Lead analytics (Admin and Inspector, read only). How many inquiries arrived, where from, what became a
 * booking, and how fast the team answered. Everything is counted from what was recorded: a missing value is
 * "not recorded", never 0. People are listed A to Z, not ranked. There are no money figures on purpose
 * (currency handling is still undecided).
 */
export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; owner?: string }> }) {
  const { supabase, staff } = await requireStaff();
  if (!canSeeAnalytics(staff.role)) redirect("/desk");
  const today = todayInCairo();
  const filters = parseFilters(await searchParams, today, addDays, daysBetween);
  const { analytics: a, owners, failed, truncated } = await loadAnalytics(supabase, filters);
  const sortedOwners = [...owners].sort((x, y) => x.name.localeCompare(y.name));

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink">Lead analytics</h1>
          <p data-testid="analytics-range" className="text-sm text-ink-soft">
            Inquiries received {formatDate(filters.from)} to {formatDate(filters.to)}. Counted from what was recorded; nothing is guessed.
          </p>
        </div>
        <Link href="/desk" className="text-sm font-semibold text-gold-dark underline">
          Back to My Desk
        </Link>
      </div>

      {filters.notice ? (
        <p data-testid="analytics-notice" className="mb-3 rounded-lg border border-gold/40 bg-gold/10 px-3 py-2 text-sm text-ink">{filters.notice}</p>
      ) : null}
      {failed.length > 0 ? (
        <p role="alert" data-testid="analytics-failed" className="mb-3 rounded-lg border border-terracotta/40 bg-terracotta/10 px-3 py-2 text-sm text-terracotta">
          Some information could not be loaded ({failed.join(", ")}). The numbers below may be incomplete.
        </p>
      ) : null}
      {truncated ? (
        <p role="alert" data-testid="analytics-truncated" className="mb-3 rounded-lg border border-terracotta/40 bg-terracotta/10 px-3 py-2 text-sm text-terracotta">
          This range holds more inquiries than the page reads at once, so the numbers are incomplete. Choose a shorter range.
        </p>
      ) : null}

      <form method="get" className="mb-4 grid grid-cols-1 gap-3 rounded-xl border border-black/10 bg-white p-3 sm:grid-cols-4" data-testid="analytics-filters">
        <label className="block text-xs font-semibold uppercase tracking-wider text-ink-soft">
          From
          <input type="date" name="from" defaultValue={filters.from} className={inputClass} />
        </label>
        <label className="block text-xs font-semibold uppercase tracking-wider text-ink-soft">
          To
          <input type="date" name="to" defaultValue={filters.to} className={inputClass} />
        </label>
        <label className="block text-xs font-semibold uppercase tracking-wider text-ink-soft">
          Owner
          <select name="owner" defaultValue={filters.owner} className={inputClass}>
            <option value="all">Everyone</option>
            <option value="none">Nobody yet</option>
            {sortedOwners.map((o) => (
              <option key={o.user_id} value={o.user_id}>
                {o.name}
              </option>
            ))}
          </select>
        </label>
        <div className="flex items-end">
          <button type="submit" className={`${buttonClass} w-full`}>
            Show
          </button>
        </div>
      </form>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-6 [&>*]:min-w-0">
        <Card title="What happened to the inquiries" className="md:col-span-6">
          <dl data-testid="analytics-summary" className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <Big label="Inquiries" value={a.total} testid="an-total" />
            <Big label="Became a booking" value={a.rate.converted} testid="an-converted" />
            <Big label="Lost" value={a.rate.lost} testid="an-lost" />
            <Big label="Still open" value={a.rate.open} testid="an-open" />
            <div>
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-ink-soft">Conversion</dt>
              <dd data-testid="an-rate" className="text-lg font-bold text-ink">
                {a.rate.text}
              </dd>
              <p data-testid="an-rate-counts" className="text-xs text-ink-soft">{rateCounts(a.rate)}</p>
            </div>
          </dl>
          <p className="mt-2 text-xs text-ink-soft">
            Conversion is the bookings that were confirmed divided by those and the lost ones. Open inquiries are left out (they are shown beside it),
            so a recent range is not unfairly low. Fewer than {MIN_SAMPLE} finished inquiries is &quot;too few to compare&quot;.
          </p>
        </Card>

        <Card title="By source" className="md:col-span-3">
          <GroupTable rows={a.byPlatform} testid="an-platform" />
        </Card>
        <Card title="By service asked for" className="md:col-span-3">
          <GroupTable rows={a.byService} testid="an-service" />
        </Card>

        <Card title="By owner (A to Z, not ranked)" className="md:col-span-6">
          <GroupTable rows={a.byEmployee} testid="an-employee" />
          <p className="mt-2 text-xs text-ink-soft">
            People are compared on counts only and never ordered by results. Owners with fewer than {MIN_SAMPLE} finished inquiries show &quot;too few to compare&quot;.
          </p>
        </Card>

        <Card title="How fast" className="md:col-span-6">
          <div data-testid="an-speed" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Speed label="Inquiry to first answer" stat={a.response} testid="an-response" extra={a.response.noFollowupYet > 0 ? `${a.response.noFollowupYet} not answered yet` : null} hint="From when the inquiry arrived to the first logged follow-up. Only inquiries with an arrival time." />
            <Speed label="Inquiry to quote" stat={a.toQuote} testid="an-quote" extra={null} hint="Inquiries that have a booking past the inquiry stage." />
            <Speed label="Inquiry to confirmed" stat={a.toConfirmed} testid="an-confirm" extra={null} hint="Bookings that were confirmed." />
          </div>
          <p className="mt-2 text-xs text-ink-soft">The middle value (median) is shown, so one unusually slow inquiry does not distort it.</p>
        </Card>

        <Card title="Why inquiries were lost" className="md:col-span-3">
          {a.lostReasons.length === 0 ? (
            <Empty>None in this range.</Empty>
          ) : (
            <ul data-testid="an-reasons" className="space-y-1 text-sm">
              {a.lostReasons.map((r) => (
                <li key={r.reason} className="flex items-baseline justify-between gap-2" data-testid="an-reason">
                  <span className="min-w-0 break-words text-ink">{r.reason}</span>
                  <span className="shrink-0 font-semibold text-ink">{r.count}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title={`Follow-ups logged (${a.followupsTotal})`} className="md:col-span-3">
          {a.followupsBy.length === 0 ? (
            <Empty>No follow-ups were logged in this range.</Empty>
          ) : (
            <ul data-testid="an-followups" className="space-y-1 text-sm">
              {a.followupsBy.map((f) => (
                <li key={f.key} className="flex items-baseline justify-between gap-2" data-testid="an-followup">
                  <span className="min-w-0 break-words text-ink">{f.label}</span>
                  <span className="shrink-0 font-semibold text-ink">{f.count}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-xs text-ink-soft">A to Z. Counts of contacts logged, not a measure of quality.</p>
        </Card>

        <Card title="What is not here" className="md:col-span-6">
          <p className="text-sm text-ink-soft">
            No money figures (value, cost, profit): how currencies are handled has not been decided yet, so nothing financial is calculated. A value that was
            never recorded is shown as &quot;not recorded&quot;, never as 0.
          </p>
        </Card>
      </div>
    </>
  );
}

function rateCounts(r: Rate): string {
  if (r.finished === 0) return "no finished inquiries";
  return `${r.converted} of ${r.finished} finished`;
}

function Big({ label, value, testid }: { label: string; value: number; testid: string }) {
  return (
    <div>
      <dt className="text-[11px] font-semibold uppercase tracking-wide text-ink-soft">{label}</dt>
      <dd data-testid={testid} className="text-lg font-bold text-ink">
        {value}
      </dd>
    </div>
  );
}

function Speed({ label, stat, testid, extra, hint }: { label: string; stat: Stat; testid: string; extra: string | null; hint: string }) {
  return (
    <div className="rounded-lg border border-black/10 bg-white px-3 py-2" data-testid={testid}>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-soft">{label}</p>
      <p data-testid={`${testid}-value`} className="text-lg font-bold text-ink">
        {formatDuration(stat.medianMs)}
      </p>
      <p data-testid={`${testid}-counts`} className="text-xs text-ink-soft">
        {stat.measured} measured
        {stat.notRecorded > 0 ? ` · ${stat.notRecorded} not recorded` : ""}
        {extra ? ` · ${extra}` : ""}
      </p>
      <p className="mt-1 text-[11px] text-ink-soft">{hint}</p>
    </div>
  );
}

function GroupTable({ rows, testid }: { rows: GroupRow[]; testid: string }) {
  if (rows.length === 0) return <Empty>No inquiries in this range.</Empty>;
  return (
    <ul data-testid={testid} className="space-y-1.5">
      {rows.map((r) => (
        <li key={r.key} data-testid={`${testid}-row`} data-label={r.label} className="rounded-lg border border-black/10 bg-white px-3 py-2">
          <p className="flex items-baseline justify-between gap-2">
            <span className="min-w-0 break-words font-semibold text-ink">{r.label}</span>
            <span className="shrink-0 text-sm text-ink-soft">
              <strong className="text-ink">{r.total}</strong> {r.total === 1 ? "inquiry" : "inquiries"}
            </span>
          </p>
          <p className="mt-0.5 text-xs text-ink-soft">
            {`${r.rate.converted} booked · ${r.rate.lost} lost · ${r.rate.open} open · conversion `}
            <span data-testid="an-row-rate" className="font-semibold text-ink">
              {r.rate.text}
            </span>
            {r.rate.finished > 0 ? ` (${r.rate.converted} of ${r.rate.finished})` : ""}
          </p>
        </li>
      ))}
    </ul>
  );
}
