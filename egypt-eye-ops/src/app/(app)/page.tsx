import { redirect } from "next/navigation";
import type { Metadata } from "next";
import Link from "next/link";
import { Card, DueBadge, Empty, Flash, PageHeader, StatusBadge } from "@/components/ui";
import { DEPOSIT_HINT_SHORT } from "@/lib/attention";
import { requireStaff } from "@/lib/auth";
import { dayOfMonth, formatDate, formatTime, todayInCairo, weekdayShort } from "@/lib/dates";
import { formatUsd } from "@/lib/money";
import { BOOKING_STATUSES, STATUS_LABELS } from "@/lib/options";
import { followupSummary, getDashboard, type FollowupSummary } from "@/lib/queries";
import { canEditBookings, canManageFollowups, canSeeBookings } from "@/lib/roles";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { supabase, staff } = await requireStaff();
  if (!canSeeBookings(staff.role)) redirect("/customers");
  const { ok, error } = await searchParams;
  const today = todayInCairo();
  const d = await getDashboard(supabase, today);

  // Sales follow-ups are for admin and reservations. If they fail to load, the
  // rest of the dashboard must still work, and the card must say so rather than
  // quietly show zeros.
  let followups: FollowupSummary | null = null;
  let followupsFailed = false;
  if (canManageFollowups(staff.role)) {
    try {
      followups = await followupSummary(supabase, today);
    } catch {
      followupsFailed = true;
    }
  }

  return (
    <>
      <PageHeader title={`Hello${staff.name ? `, ${staff.name.split(" ")[0]}` : ""}`} subtitle={formatDate(d.today)} />
      <Flash error={error} ok={ok} />

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Services today" value={String(d.todayRows.length)} href="/ops" />
        <Stat label="Guests today" value={String(d.todayGuests)} href="/ops" />
        <Stat label="To collect (this week)" value={formatUsd(d.balanceDueCents)} />
      </div>

      {followups || followupsFailed ? (
        <Card title="Follow-ups" className="mt-4" action={<Link href="/followups" className="text-sm font-semibold text-gold-dark underline">Open</Link>}>
          {followups ? (
            <>
              <ul className="grid grid-cols-3 gap-2 text-center">
                <FollowupCount label="Overdue" count={followups.overdue} href="/followups?when=overdue" bad />
                <FollowupCount label="Today" count={followups.today} href="/followups?when=today" />
                <FollowupCount label="Next 7 days" count={followups.next7} href="/followups?when=week" />
              </ul>
              {followups.top.length > 0 ? (
                <ul className="mt-3 space-y-2">
                  {followups.top.map((l) => (
                    <li key={l.id}>
                      <Link href={`/followups/${l.id}`} className="flex items-center justify-between gap-3 rounded-lg border border-black/10 px-3 py-2 hover:border-gold-dark">
                        <span className="min-w-0">
                          <span className="block truncate font-semibold text-ink">{l.name}</span>
                          <span className="block truncate text-xs text-ink-soft">{[l.next_action, l.platform, l.interested_in].filter(Boolean).join(" · ")}</span>
                        </span>
                        <DueBadge next={l.next_followup_on} today={today} />
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-sm text-ink-soft">Nobody is due for a follow-up today.</p>
              )}
            </>
          ) : (
            <p className="text-sm text-terracotta">The follow-up list could not be loaded just now. Open Follow-ups to try again.</p>
          )}
        </Card>
      ) : null}

      <Card title="Next 7 days" className="mt-4">
        <ul className="grid grid-cols-7 gap-1 text-center">
          {d.week.map((w) => (
            <li key={w.date}>
              <Link href={`/ops?date=${w.date}`} className="block rounded-lg border border-black/10 px-1 py-2 hover:border-gold-dark">
                <span className="block text-xs text-ink-soft">{weekdayShort(w.date)}</span>
                <span className="block text-lg font-bold text-ink">{dayOfMonth(w.date)}</span>
                <span className={`block text-xs font-bold ${w.count ? "text-nile" : "text-ink-soft"}`}>{w.count || "–"}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Card>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="Today" action={<Link href="/ops" className="text-sm font-semibold text-gold-dark underline">Open</Link>}>
          {d.todayRows.length === 0 ? (
            <Empty>Nothing scheduled today.</Empty>
          ) : (
            <ul className="space-y-2">
              {d.todayRows.map((r) => (
                <li key={r.id}>
                  <Link href={`/bookings/${r.booking.ref}`} className="flex items-baseline justify-between gap-3 rounded-lg border border-black/10 px-3 py-2 hover:border-gold-dark">
                    <span>
                      <span className="font-semibold text-ink">{r.client.name}</span>
                      <span className="block text-xs text-ink-soft">
                        {r.location ?? r.booking.service_type ?? "—"} · {r.assigned_to ?? "Unassigned"}
                      </span>
                    </span>
                    <span className="tabular text-sm font-bold text-ink">{formatTime(r.pickup_time) ?? "TBC"}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title={`Needs attention (${d.needsAttention.length})`}>
          {d.needsAttention.length === 0 ? (
            <p className="text-sm text-ink-soft">Every confirmed service this week has a time and a person.</p>
          ) : (
            <ul className="space-y-2">
              {d.needsAttention.map((r) => (
                <li key={r.id}>
                  <Link href={`/ops?date=${r.service_date}`} className="block rounded-lg border border-gold-dark/50 bg-gold/10 px-3 py-2">
                    <span className="font-semibold text-ink">
                      {formatDate(r.service_date)} · {r.client.name}
                    </span>
                    <span className="block text-xs text-gold-dark">
                      {[!r.pickup_time ? "No pickup time" : null, !r.assigned_to?.trim() ? "Nobody assigned" : null].filter(Boolean).join(" · ")}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {canEditBookings(staff.role) && d.depositNotConfirmed.length > 0 ? (
            <div data-testid="deposit-attention" className="mt-4 border-t border-black/5 pt-3">
              <p className="mb-2 text-xs font-bold uppercase tracking-wider text-ink-soft">{DEPOSIT_HINT_SHORT} (still not on Today)</p>
              <ul className="space-y-1 text-sm">
                {d.depositNotConfirmed.map((b) => (
                  <li key={b.id}>
                    <Link href={`/bookings/${b.ref}`} className="underline">
                      {b.client?.name ?? "(unknown)"} · {b.ref} ({STATUS_LABELS[b.status]})
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {d.unconfirmedSoon.length > 0 ? (
            <div className="mt-4 border-t border-black/5 pt-3">
              <p className="mb-2 text-xs font-bold uppercase tracking-wider text-ink-soft">Dated but not confirmed (not on Today)</p>
              <ul className="space-y-1 text-sm">
                {d.unconfirmedSoon.map((r) => (
                  <li key={r.id}>
                    <Link href={`/bookings/${r.booking.ref}`} className="underline">
                      {formatDate(r.service_date)} · {r.client.name} · {r.booking.ref} ({STATUS_LABELS[r.booking.status]})
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="Bookings by status">
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {BOOKING_STATUSES.map((s) => (
              <li key={s}>
                <Link href={`/bookings?status=${s}`} className="block rounded-lg border border-black/10 px-3 py-2 hover:border-gold-dark">
                  <span className="block text-2xl font-bold text-ink">{d.statusCounts[s]}</span>
                  <span className="text-xs text-ink-soft">{STATUS_LABELS[s]}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Latest bookings" action={<Link href="/bookings" className="text-sm font-semibold text-gold-dark underline">All</Link>}>
          {d.recent.length === 0 ? (
            <Empty>No bookings yet.</Empty>
          ) : (
            <ul className="space-y-2">
              {d.recent.map((b) => (
                <li key={b.id}>
                  <Link href={`/bookings/${b.ref}`} className="flex items-center justify-between gap-2 rounded-lg border border-black/10 px-3 py-2 hover:border-gold-dark">
                    <span>
                      <span className="font-bold text-gold-dark">{b.ref}</span> <span className="text-ink">{b.client?.name}</span>
                      <span className="block text-xs text-ink-soft">{b.first_date ? formatDate(b.first_date) : "No dates"}</span>
                    </span>
                    <StatusBadge status={b.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}

function FollowupCount({ label, count, href, bad }: { label: string; count: number; href: string; bad?: boolean }) {
  return (
    <li>
      <Link href={href} className="block rounded-lg border border-black/10 px-2 py-2 hover:border-gold-dark">
        <span className={`block text-2xl font-bold ${bad && count > 0 ? "text-terracotta" : "text-ink"}`}>{count}</span>
        <span className="text-xs text-ink-soft">{label}</span>
      </Link>
    </li>
  );
}

function Stat({ label, value, href }: { label: string; value: string; href?: string }) {
  const body = (
    <>
      <span className="block text-3xl font-bold text-ink">{value}</span>
      <span className="text-xs font-semibold uppercase tracking-wider text-ink-soft">{label}</span>
    </>
  );
  const cls = "block rounded-xl border border-black/10 bg-white px-4 py-3 shadow-sm";
  return href ? (
    <Link href={href} className={`${cls} hover:border-gold-dark`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}
