import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { TasksDueCard } from "@/components/TasksDueCard";
import { DueBadge, Empty, Flash, LeadStatusBadge, LinkButton, PageHeader, buttonClass, buttonQuietClass, inputClass } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { formatDate, todayInCairo } from "@/lib/dates";
import { LEAD_WHEN_LABELS, LEAD_WHEN_OPTIONS, filterByWhen, groupLeads, isLeadWhen, type LeadWhen } from "@/lib/leads";
import { ITINERARY_LABELS, LEAD_PLATFORMS, LEAD_STATUS_LABELS, LEAD_STATUSES } from "@/lib/options";
import { listLeadOwners, listLeads } from "@/lib/queries";
import { canManageFollowups, canSeeFollowups, taskDepartmentsFor } from "@/lib/roles";
import { tasksDueSafe } from "@/lib/task-queries";
import type { Lead } from "@/lib/types";

export const metadata: Metadata = { title: "Follow-ups" };

type Params = { q?: string; platform?: string; show?: string; when?: string; owner?: string; ok?: string; error?: string };

export default async function FollowupsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const { supabase, staff } = await requireStaff();
  if (!canSeeFollowups(staff.role)) redirect("/");
  const canEdit = canManageFollowups(staff.role);
  const { q = "", platform = "", show: showRaw = "open", when: whenRaw = "all", owner: ownerRaw, ok, error } = await searchParams;

  const show = showRaw === "all" || (LEAD_STATUSES as readonly string[]).includes(showRaw) ? showRaw : "open";
  const when: LeadWhen = isLeadWhen(whenRaw) ? whenRaw : "all";
  const today = todayInCairo();

  const dueTasks = await tasksDueSafe(supabase, taskDepartmentsFor(staff.role, staff.department), today);
  const owners = await listLeadOwners(supabase);
  // A Reservations employee starts on their own leads. This is a view, not a lock: everyone in Reservations can
  // still open any lead (to cover for a colleague and to spot a customer who has already asked).
  const owner = ownerRaw ?? (staff.role === "reservations" ? staff.userId : "all");
  const ownerFilter = owner === "all" ? undefined : owner;
  const all = await listLeads(supabase, { q, platform, show, owner: ownerFilter });
  const ownerNames = new Map(owners.map((o) => [o.user_id, o.name]));
  // Counts always reflect every date, so the boxes stay useful whatever is filtered.
  const groups = show === "open" ? groupLeads(all, today) : null;
  const rows = show === "open" ? filterByWhen(all, when, today) : all;
  const filtered = Boolean(q || platform || show !== "open" || when !== "all" || (ownerRaw !== undefined && ownerRaw !== "all"));

  return (
    <>
      <PageHeader title="Follow-ups" subtitle="Everyone who has asked but not booked yet.">
        {canEdit ? <LinkButton href="/followups/new">New inquiry</LinkButton> : null}
      </PageHeader>
      <Flash error={error} ok={ok} />
      <TasksDueCard tasks={dueTasks} today={today} showDepartment={taskDepartmentsFor(staff.role, staff.department).length > 1} />

      {groups ? (
        <ul className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
          <Tile href={tileHref({ q, platform, owner }, "overdue")} label="Overdue" count={groups.overdue.length} tone="bad" active={when === "overdue"} />
          <Tile href={tileHref({ q, platform, owner }, "today")} label="Today" count={groups.today.length} tone="warn" active={when === "today"} />
          <Tile href={tileHref({ q, platform, owner }, "week")} label="Next 7 days" count={groups.week.length} tone="calm" active={when === "week"} />
          <Tile href={tileHref({ q, platform, owner }, "none")} label="No date set" count={groups.none.length} tone="calm" active={when === "none"} />
          <Tile href={tileHref({ q, platform, owner }, "noaction")} label="No action set" count={groups.noaction.length} tone="calm" active={when === "noaction"} />
        </ul>
      ) : null}

      <form className="mb-5 grid gap-2 rounded-xl border border-black/10 bg-white p-3 shadow-sm sm:grid-cols-7" role="search">
        <input name="q" defaultValue={q} placeholder="Search name, phone or email" aria-label="Search follow-ups" className={`${inputClass} !mt-0 sm:col-span-2`} autoComplete="off" />
        <select name="platform" defaultValue={platform} aria-label="Platform" className={`${inputClass} !mt-0`}>
          <option value="">All platforms</option>
          {LEAD_PLATFORMS.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <select name="owner" defaultValue={owner} aria-label="Owner" className={`${inputClass} !mt-0`}>
          <option value="all">Everyone&apos;s leads</option>
          {canEdit ? <option value={staff.userId}>My leads</option> : null}
          <option value="none">No owner</option>
          {owners
            .filter((o) => o.user_id !== staff.userId)
            .map((o) => (
              <option key={o.user_id} value={o.user_id}>
                {o.name}
              </option>
            ))}
        </select>
        <select name="show" defaultValue={show} aria-label="Booking status" className={`${inputClass} !mt-0`}>
          <option value="open">Not booked yet</option>
          <option value="booked">Booking created</option>
          <option value="closed">Closed</option>
          <option value="all">Everyone</option>
        </select>
        <select name="when" defaultValue={when} aria-label="Follow-up date" disabled={show !== "open"} className={`${inputClass} !mt-0`}>
          {LEAD_WHEN_OPTIONS.map((w) => (
            <option key={w} value={w}>
              {LEAD_WHEN_LABELS[w]}
            </option>
          ))}
        </select>
        <div className="flex gap-2">
          <button type="submit" className={`${buttonClass} flex-1`}>
            Filter
          </button>
          {filtered ? (
            <Link href="/followups" className={buttonQuietClass}>
              Clear
            </Link>
          ) : null}
        </div>
      </form>

      {rows.length === 0 ? (
        <Empty>
          {filtered
            ? "Nothing matches those filters."
            : "No one on the list yet. Add the first inquiry."}
        </Empty>
      ) : show === "open" ? (
        <div className="space-y-6">
          {(
            [
              ["overdue", "Overdue"],
              ["today", "Today"],
              ["week", "Next 7 days"],
              ["later", "Later"],
              ["none", "No next date set"],
            ] as const
          ).map(([key, title]) => {
            const list = filterByWhen(rows, key, today);
            if (list.length === 0) return null;
            return (
              <section key={key}>
                <h2 className={`mb-2 text-sm font-bold uppercase tracking-wider ${key === "overdue" ? "text-terracotta" : "text-ink"}`}>
                  {title} ({list.length})
                </h2>
                <LeadList leads={list} today={today} ownerNames={ownerNames} />
              </section>
            );
          })}
        </div>
      ) : (
        <LeadList leads={rows} today={today} ownerNames={ownerNames} />
      )}
    </>
  );
}

function tileHref(base: { q: string; platform: string; owner: string }, when: LeadWhen): string {
  const p = new URLSearchParams();
  p.set("owner", base.owner);
  if (base.q) p.set("q", base.q);
  if (base.platform) p.set("platform", base.platform);
  p.set("when", when);
  return `/followups?${p.toString()}`;
}

function Tile({ href, label, count, tone, active }: { href: string; label: string; count: number; tone: "bad" | "warn" | "calm"; active: boolean }) {
  const number = tone === "bad" && count > 0 ? "text-terracotta" : tone === "warn" && count > 0 ? "text-gold-dark" : "text-ink";
  return (
    <li>
      <Link
        href={href}
        aria-current={active ? "true" : undefined}
        className={`block rounded-xl border bg-white px-4 py-3 shadow-sm transition hover:border-gold-dark ${active ? "border-gold-dark ring-2 ring-gold/40" : "border-black/10"}`}
      >
        <span className={`block text-3xl font-bold ${number}`}>{count}</span>
        <span className="text-xs font-semibold uppercase tracking-wider text-ink-soft">{label}</span>
      </Link>
    </li>
  );
}

function LeadList({ leads, today, ownerNames }: { leads: Lead[]; today: string; ownerNames: Map<string, string> }) {
  return (
    <ul className="grid gap-2 lg:grid-cols-2">
      {leads.map((l) => (
        <li key={l.id}>
          <Link href={`/followups/${l.id}`} className="block rounded-xl border border-black/10 bg-white px-4 py-3 shadow-sm transition hover:border-gold-dark">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate font-semibold text-ink">{l.name}</p>
                <p className="text-xs text-ink-soft">
                  {[l.platform, l.country, l.pax ? `${l.pax} pax` : null, l.assigned_to ? ownerNames.get(l.assigned_to) ?? null : "No owner"].filter(Boolean).join(" · ") || "No details yet"}
                </p>
              </div>
              {l.status === "open" ? <DueBadge next={l.next_followup_on} today={today} /> : <LeadStatusBadge status={l.status} />}
            </div>
            {l.interested_in ? <p className="mt-1 line-clamp-2 text-sm text-ink">{l.interested_in}</p> : null}
            <p className="mt-1 text-xs text-ink-soft">
              {l.status === "open" ? (
                <>
                  <span className="font-semibold text-ink">Next: {l.next_followup_on ? formatDate(l.next_followup_on) : "not set"}</span>
                  {" · "}
                  {l.next_action ? <span data-testid="lead-action" className="font-semibold text-gold-dark">{l.next_action}</span> : <span data-testid="lead-no-action" className="text-terracotta">No action set</span>}
                  {" · "}Last: {l.last_followup_on ? formatDate(l.last_followup_on) : "none yet"}
                </>
              ) : (
                <>
                  {LEAD_STATUS_LABELS[l.status]}
                  {l.status === "closed" && l.closed_reason ? `: ${l.closed_reason}` : ""}
                  {" · "}Last: {l.last_followup_on ? formatDate(l.last_followup_on) : "none yet"}
                </>
              )}
              {l.travel_timing ? ` · ${l.travel_timing}` : ""}
              {l.itinerary_status !== "not_sent" ? ` · ${ITINERARY_LABELS[l.itinerary_status]}` : ""}
            </p>
          </Link>
        </li>
      ))}
    </ul>
  );
}
