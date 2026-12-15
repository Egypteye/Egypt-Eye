import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Empty, Flash, LinkButton, PageHeader, buttonClass, buttonQuietClass, inputClass } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { formatDate, todayInCairo } from "@/lib/dates";
import { LEAD_STAGE_LABELS, type LeadStage } from "@/lib/leads";
import {
  PIPELINE_VIEWS,
  PIPELINE_VIEW_HELP,
  PIPELINE_VIEW_LABELS,
  buildPipeline,
  countByView,
  distinctOf,
  filterPipeline,
  isPipelineView,
  sortPipeline,
  type PipelineRow,
  type PipelineView,
} from "@/lib/pipeline";
import { loadPipeline } from "@/lib/pipeline-queries";
import { listLeadOwners } from "@/lib/queries";
import { canEditBookings, canManageFollowups, canSeeLeads } from "@/lib/roles";

export const metadata: Metadata = { title: "Leads" };

const SHOWN = 200;

type Params = {
  view?: string;
  q?: string;
  owner?: string;
  source?: string;
  service?: string;
  dest?: string;
  stage?: string;
  wait?: string;
  from?: string;
  to?: string;
  missing?: string;
  overdue?: string;
  closed?: string;
  ok?: string;
  error?: string;
};

const PROGRESS_STAGE_OPTIONS: LeadStage[] = ["new", "conversation", "itinerary", "quoted", "deposit"];
const CONFIRMED_STAGE_OPTIONS: LeadStage[] = ["confirmed", "in_service"];

export default async function LeadsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const { supabase, staff } = await requireStaff();
  if (!canSeeLeads(staff.role)) redirect("/home");
  const sp = await searchParams;
  const today = todayInCairo();
  const view: PipelineView = isPipelineView(sp.view) ? sp.view : "progress";
  const showClosed = sp.closed === "1";

  const [{ leads, bookings, failed }, owners] = await Promise.all([
    loadPipeline(supabase),
    // Only people who work with inquiries may list the owners; for anyone else the filter is simply not offered.
    listLeadOwners(supabase).catch(() => []),
  ]);
  const all = buildPipeline(leads, bookings, today);
  const counts = countByView(all);
  const ownerNames = new Map(owners.map((o) => [o.user_id, o.name]));

  const inView = all.filter((r) => (showClosed ? r.closed : r.view === view));
  const rows = sortPipeline(
    filterPipeline(all, {
      view,
      closed: showClosed,
      q: sp.q,
      owner: sp.owner,
      source: sp.source,
      service: sp.service,
      destination: sp.dest,
      stage: sp.stage,
      waitingOn: sp.wait,
      from: sp.from,
      to: sp.to,
      missing: sp.missing === "1",
      overdue: sp.overdue === "1",
    }),
    view,
    today,
  );
  const shown = rows.slice(0, SHOWN);
  const filtered = Boolean(sp.q || sp.owner || sp.source || sp.service || sp.dest || sp.stage || sp.wait || sp.from || sp.to || sp.missing || sp.overdue);
  const sources = distinctOf(inView, (r) => r.source);
  const stageOptions = showClosed ? (["lost", "cancelled"] as LeadStage[]) : view === "progress" ? PROGRESS_STAGE_OPTIONS : CONFIRMED_STAGE_OPTIONS;
  const tab = (v: PipelineView): string => `/leads?view=${v}`;
  const canNew = canManageFollowups(staff.role);

  return (
    <>
      <PageHeader title="Leads" subtitle="Everything we are working on, from the first message to the day of service.">
        {canNew ? <LinkButton href="/followups/new">New inquiry</LinkButton> : null}
        {canEditBookings(staff.role) ? <LinkButton href="/bookings/new" quiet>New booking</LinkButton> : null}
      </PageHeader>
      <Flash error={sp.error} ok={sp.ok} />
      {failed.length > 0 ? (
        <p data-testid="leads-failed" className="mb-3 rounded-lg border border-terracotta/40 bg-terracotta/10 px-3 py-2 text-sm text-terracotta">
          Some records could not be loaded just now ({failed.join(", ")}). This list may be incomplete. Reload to try again.
        </p>
      ) : null}

      <div role="tablist" aria-label="Leads views" className="mb-2 grid grid-cols-2 gap-2">
        {PIPELINE_VIEWS.map((v) => {
          const active = !showClosed && view === v;
          return (
            <Link
              key={v}
              role="tab"
              href={tab(v)}
              aria-selected={active}
              data-testid={`leads-tab-${v}`}
              className={`rounded-xl border px-4 py-3 shadow-sm transition ${active ? "border-gold-dark bg-white ring-2 ring-gold/40" : "border-black/10 bg-white/60 hover:border-gold-dark"}`}
            >
              <span className="block text-3xl font-bold text-ink">{counts[v]}</span>
              <span className="text-xs font-bold uppercase tracking-wider text-ink-soft">{PIPELINE_VIEW_LABELS[v]}</span>
            </Link>
          );
        })}
      </div>
      <p data-testid="leads-help" className="mb-4 text-sm text-ink-soft">
        {showClosed ? "Inquiries that are not going ahead and bookings that were cancelled. They are not in either tab." : PIPELINE_VIEW_HELP[view]}
      </p>

      <form className="mb-5 space-y-2 rounded-xl border border-black/10 bg-white p-3 shadow-sm" role="search">
        <input type="hidden" name="view" value={view} />
        {showClosed ? <input type="hidden" name="closed" value="1" /> : null}
        <div className="flex gap-2">
          <input name="q" defaultValue={sp.q ?? ""} placeholder="Search customer, reference, phone, service or place" aria-label="Search leads" className={`${inputClass} !mt-0`} autoComplete="off" />
          <button type="submit" className={buttonClass}>
            Filter
          </button>
          {filtered ? (
            <Link href={showClosed ? "/leads?closed=1" : tab(view)} className={buttonQuietClass}>
              Clear
            </Link>
          ) : null}
        </div>
        <details open={Boolean(sp.owner || sp.source || sp.service || sp.dest || sp.stage || sp.wait || sp.from || sp.to || sp.missing || sp.overdue)}>
          <summary className="cursor-pointer text-sm font-semibold text-gold-dark">More filters</summary>
          <div className="mt-2 grid gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {owners.length > 0 ? (
              <select name="owner" defaultValue={sp.owner ?? ""} aria-label="Assigned employee" className={`${inputClass} !mt-0`}>
                <option value="">Any employee</option>
                <option value={staff.userId}>Mine</option>
                <option value="none">No owner</option>
                {owners
                  .filter((o) => o.user_id !== staff.userId)
                  .map((o) => (
                    <option key={o.user_id} value={o.user_id}>
                      {o.name}
                    </option>
                  ))}
              </select>
            ) : null}
            <select name="source" defaultValue={sp.source ?? ""} aria-label="Source" className={`${inputClass} !mt-0`}>
              <option value="">Any source</option>
              {sources.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <input name="service" defaultValue={sp.service ?? ""} placeholder="Service type" aria-label="Service type" className={`${inputClass} !mt-0`} autoComplete="off" />
            <input name="dest" defaultValue={sp.dest ?? ""} placeholder="Destination" aria-label="Destination" className={`${inputClass} !mt-0`} autoComplete="off" />
            <select name="stage" defaultValue={sp.stage ?? ""} aria-label="Status" className={`${inputClass} !mt-0`}>
              <option value="">Any status</option>
              {stageOptions.map((s) => (
                <option key={s} value={s}>
                  {LEAD_STAGE_LABELS[s]}
                </option>
              ))}
            </select>
            <select name="wait" defaultValue={sp.wait ?? ""} aria-label="Department that has to act" className={`${inputClass} !mt-0`}>
              <option value="">Any department</option>
              <option value="reservations">Reservations to act</option>
              <option value="operations">Operations to act</option>
            </select>
            <label className="text-xs font-semibold text-ink-soft">
              From
              <input name="from" type="date" defaultValue={sp.from ?? ""} className={`${inputClass} !mt-1`} />
            </label>
            <label className="text-xs font-semibold text-ink-soft">
              To
              <input name="to" type="date" defaultValue={sp.to ?? ""} className={`${inputClass} !mt-1`} />
            </label>
            <label className="flex min-h-11 items-center gap-2 text-sm text-ink">
              <input type="checkbox" name="missing" value="1" defaultChecked={sp.missing === "1"} /> Missing information
            </label>
            <label className="flex min-h-11 items-center gap-2 text-sm text-ink">
              <input type="checkbox" name="overdue" value="1" defaultChecked={sp.overdue === "1"} /> Overdue or delayed
            </label>
          </div>
        </details>
      </form>

      {shown.length === 0 ? (
        <Empty>
          {filtered ? "Nothing matches those filters." : showClosed ? "Nothing closed or cancelled." : view === "progress" ? "No inquiries in progress. Start one with New inquiry." : "No confirmed bookings are waiting for their date."}
        </Empty>
      ) : (
        <ul data-testid="leads-list" className="grid grid-cols-1 gap-2 lg:grid-cols-2 [&>*]:min-w-0">
          {shown.map((r) => (
            <LeadRow key={r.key} row={r} today={today} ownerName={r.ownerId ? ownerNames.get(r.ownerId) ?? null : null} />
          ))}
        </ul>
      )}
      {rows.length > SHOWN ? <p className="mt-3 text-xs text-ink-soft">Showing the first {SHOWN} of {rows.length}. Use the filters to narrow the list.</p> : null}

      <p className="mt-6 text-xs text-ink-soft">
        {showClosed ? (
          <Link className="font-semibold text-gold-dark underline" href={tab(view)}>
            Back to the active tabs
          </Link>
        ) : (
          <>
            <Link className="font-semibold text-gold-dark underline" href="/leads?closed=1" data-testid="leads-closed-link">
              Closed and cancelled ({counts.closed})
            </Link>
            {" · "}Finished services are in{" "}
            <Link className="font-semibold text-gold-dark underline" href="/completed">
              Completed Services
            </Link>
            .
          </>
        )}
      </p>
    </>
  );
}

const STAGE_TONE: Record<LeadStage, string> = {
  new: "bg-black/5 text-ink-soft",
  conversation: "bg-black/5 text-ink-soft",
  itinerary: "bg-gold/20 text-gold-dark",
  quoted: "bg-gold/20 text-gold-dark",
  deposit: "bg-gold text-ink",
  confirmed: "bg-nile/15 text-nile",
  in_service: "bg-nile text-cream",
  completed: "bg-ink text-cream",
  lost: "bg-black/5 text-ink-soft",
  cancelled: "bg-terracotta/15 text-terracotta",
};

function LeadRow({ row, today, ownerName }: { row: PipelineRow; today: string; ownerName: string | null }) {
  const dates = row.firstDate ? (row.lastDate && row.lastDate !== row.firstDate ? `${formatDate(row.firstDate)} to ${formatDate(row.lastDate)}` : formatDate(row.firstDate)) : null;
  return (
    <li data-testid="lead-row" data-kind={row.kind} data-stage={row.stage}>
      <Link href={row.href} className="block rounded-xl border border-black/10 bg-white px-4 py-3 shadow-sm transition hover:border-gold-dark">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate font-semibold text-ink">
              {row.name}
              {row.ref ? <span className="ml-2 text-xs font-bold text-gold-dark">{row.ref}</span> : null}
            </p>
            <p className="truncate text-xs text-ink-soft">
              {[row.service, row.destination, row.guests ? `${row.guests} guests` : null, row.source].filter(Boolean).join(" · ") || "No details yet"}
            </p>
          </div>
          <span className={`inline-block shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold ${STAGE_TONE[row.stage]}`}>{row.stageLabel}</span>
        </div>
        <p className="mt-1 text-xs text-ink-soft">
          {dates ? <span className="font-semibold text-ink">{row.view === "confirmed" && row.firstDate && row.firstDate < today && row.lastDate && row.lastDate < today ? `Was ${dates}` : dates}</span> : <span>No date yet</span>}
          {row.view === "progress" ? (
            <>
              {" · "}
              <span className={row.overdue ? "font-semibold text-terracotta" : ""}>
                Next: {row.nextFollowupOn ? formatDate(row.nextFollowupOn) : "not set"}
              </span>
              {row.nextAction ? <span className="font-semibold text-gold-dark"> · {row.nextAction}</span> : null}
            </>
          ) : null}
          {" · "}
          {ownerName ?? (row.view === "progress" ? "No owner" : "Operations")}
        </p>
        {row.missing.length > 0 || row.overdue ? (
          <p className="mt-2 flex flex-wrap gap-1.5" data-testid="lead-gaps">
            {row.overdue ? <span className="rounded-full bg-terracotta px-2 py-0.5 text-[11px] font-bold text-cream">{row.view === "confirmed" ? "Soon, still incomplete" : "Overdue"}</span> : null}
            {row.missing.map((m) => (
              <span key={m} className="rounded-full bg-terracotta/10 px-2 py-0.5 text-[11px] font-semibold text-terracotta">
                {m}
              </span>
            ))}
          </p>
        ) : null}
      </Link>
    </li>
  );
}
