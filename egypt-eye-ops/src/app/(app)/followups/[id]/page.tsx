import { ChangeList } from "@/components/ChangeList";
import { CreatedBy } from "@/components/CreatedBy";
import { QuotesCard } from "@/components/QuotesCard";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { LeadFields } from "@/components/LeadFields";
import { NextActionField } from "@/components/NextActionField";
import { NextDateFields } from "@/components/NextDateFields";
import {
  Card,
  DueBadge,
  Empty,
  Field,
  Flash,
  LeadStatusBadge,
  LinkButton,
  PageHeader,
  StatusBadge,
  TextArea,
  buttonClass,
  buttonDangerClass,
  buttonQuietClass,
  inputClass,
} from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { WaitingPanel } from "@/components/WaitingPanel";
import { canOpenLinked } from "@/lib/messages";
import { messagePeople } from "@/lib/message-queries";
import { marksFor } from "@/lib/waiting-queries";
import { canMarkWaiting, canSeeWaiting, isLiveRecord } from "@/lib/waiting";
import { quotesForLead } from "@/lib/cost-queries";
import { formatDate, todayInCairo } from "@/lib/dates";
import { FOLLOWUP_OUTCOMES, FOLLOWUP_OUTCOME_LABELS, LEAD_STAGE_LABELS, leadStage } from "@/lib/leads";
import { HISTORY_LABELS, ITINERARY_LABELS, ITINERARY_STATUSES } from "@/lib/options";
import { telLink, whatsappLink } from "@/lib/phone";
import { getBookingSummary, getClient, getLead, leadChanges, leadClientMatches, leadHistory, listLeadOwners } from "@/lib/queries";
import { canAddQuotes, canManageFollowups, canSeeCustomers, canSeeFollowups, canSeeQuotes } from "@/lib/roles";
import {
  assignLeadAction,
  attachClientAction,
  closeLeadAction,
  linkBookingAction,
  logFollowupAction,
  reopenLeadAction,
  rescheduleLeadAction,
  updateLeadAction,
} from "../actions";

export const metadata: Metadata = { title: "Follow-up" };

export default async function LeadPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { supabase, staff } = await requireStaff();
  if (!canSeeFollowups(staff.role)) redirect("/");
  // The Inspector may read everything here but change nothing. The database refuses their writes too.
  const canEdit = canManageFollowups(staff.role);
  const { id } = await params;
  const { ok, error } = await searchParams;

  const lead = await getLead(supabase, id);
  if (!lead) notFound();
  const today = todayInCairo();

  const [history, changes, client, booking, owners] = await Promise.all([
    leadHistory(supabase, id),
    leadChanges(supabase, id),
    lead.client_id ? getClient(supabase, lead.client_id) : Promise.resolve(null),
    lead.booking_id ? getBookingSummary(supabase, lead.booking_id) : Promise.resolve(null),
    listLeadOwners(supabase),
  ]);
  const stage = leadStage(lead, booking, today);
  const quotes = canSeeQuotes(staff.role) ? await quotesForLead(supabase, id).catch(() => []) : [];
  const ownerName = owners.find((o) => o.user_id === lead.assigned_to)?.name ?? null;
  const matches = lead.status !== "booked" && !lead.client_id ? await leadClientMatches(supabase, lead) : [];

  // Who the inquiry is waiting on: a failed read must not stop the page from opening.
  const waitingOn = canSeeWaiting(staff.role, "lead") ? await Promise.all([marksFor(supabase, "lead", lead.id), messagePeople(supabase)]) : null;

  const tel = telLink(lead.phone);
  const wa = whatsappLink(lead.phone);

  return (
    <>
      <PageHeader title={lead.name}>
        <span data-testid="lead-stage" className="inline-block rounded-full bg-ink px-2.5 py-0.5 text-xs font-bold text-cream">
          {LEAD_STAGE_LABELS[stage]}
        </span>
        <LeadStatusBadge status={lead.status} />
        <Link href="/followups" className="text-sm font-semibold text-gold-dark underline">
          ← Follow-ups
        </Link>
        {canOpenLinked(staff.role, "lead") ? (
          <Link href={`/messages?kind=lead&link=${lead.id}`} data-testid="message-about" className="text-sm font-semibold text-gold-dark underline">
            Message someone about this
          </Link>
        ) : null}
      </PageHeader>
      <Flash error={error} ok={ok} />
      <CreatedBy name={lead.created_by_name} at={lead.created_at} className="-mt-2 mb-4" />

      {waitingOn && (waitingOn[0].rows.length > 0 || canMarkWaiting(staff.role, "lead")) ? (
        <WaitingPanel
          kind="lead"
          recordId={lead.id}
          returnTo={`/followups/${lead.id}`}
          rows={waitingOn[0].rows}
          failed={waitingOn[0].failed}
          canWrite={canMarkWaiting(staff.role, "lead") && isLiveRecord("lead", lead.status)}
          finished={!isLiveRecord("lead", lead.status)}
          people={waitingOn[1].people}
          me={{ userId: staff.userId, name: staff.name }}
        />
      ) : null}

      {/* The paper list's columns, at a glance. */}
      <Card className="mb-4">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
          <Fact label="Next follow-up">
            {lead.status === "open" ? (
              <>
                <DueBadge next={lead.next_followup_on} today={today} />
                {lead.next_followup_on ? <span className="mt-1 block text-sm text-ink">{formatDate(lead.next_followup_on)}</span> : null}
                <span data-testid="next-action" className={`mt-1 block text-sm ${lead.next_action ? "font-semibold text-ink" : "text-ink-soft"}`}>
                  {lead.next_action ?? "No action set"}
                </span>
              </>
            ) : (
              "—"
            )}
          </Fact>
          <Fact label="Last follow-up">{lead.last_followup_on ? formatDate(lead.last_followup_on) : "None yet"}</Fact>
          <Fact label="Asked on">
            {formatDate(lead.request_date)}
            {lead.platform ? <span className="block text-xs text-ink-soft">via {lead.platform}</span> : null}
            {lead.original_platform && lead.original_platform !== lead.platform ? <span className="block text-xs text-ink-soft">first contact: {lead.original_platform}</span> : null}
          </Fact>
          <Fact label="Itinerary">{ITINERARY_LABELS[lead.itinerary_status]}</Fact>
          <Fact label="Passengers">{lead.pax ?? "—"}</Fact>
          <Fact label="Travel dates / length">{lead.travel_timing ?? "—"}</Fact>
          <Fact label="Owner">
            <span data-testid="lead-owner">{ownerName ?? "No owner"}</span>
          </Fact>
          <Fact label="Travel date">{lead.travel_date ? formatDate(lead.travel_date) : "—"}</Fact>
          <Fact label="Activity">{lead.activity ?? "—"}</Fact>
          <Fact label="Interested in" wide>
            {lead.interested_in ?? "—"}
          </Fact>
          {lead.destinations ? (
            <Fact label="Destinations" wide>
              {lead.destinations}
            </Fact>
          ) : null}
          {lead.customer_requests ? (
            <Fact label="Customer requests" wide>
              {lead.customer_requests}
            </Fact>
          ) : null}
          {lead.followup_reason && lead.status === "open" ? (
            <Fact label="Why this follow-up" wide>
              {lead.followup_reason}
            </Fact>
          ) : null}
        </dl>
        <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-black/5 pt-3 text-sm">
          {lead.phone ? (
            <span className="tabular text-ink">
              {lead.phone}
              {tel ? (
                <>
                  {" "}
                  <a className="font-semibold text-gold-dark underline" href={tel}>
                    Call
                  </a>
                </>
              ) : null}
              {wa ? (
                <>
                  {" "}
                  <a className="font-semibold text-gold-dark underline" href={wa} target="_blank" rel="noopener noreferrer">
                    WhatsApp
                  </a>
                </>
              ) : null}
            </span>
          ) : (
            <span className="text-ink-soft">No phone yet</span>
          )}
          {lead.email ? (
            <a className="font-semibold text-gold-dark underline" href={`mailto:${lead.email}`}>
              {lead.email}
            </a>
          ) : null}
          {lead.country ? <span className="text-ink-soft">{lead.country}</span> : null}
        </p>
        {lead.notes ? <p className="mt-3 whitespace-pre-line rounded-lg bg-black/5 px-3 py-2 text-sm text-ink">{lead.notes}</p> : null}
      </Card>

      <div className="grid gap-4 lg:grid-cols-5">
        <div className="space-y-4 lg:col-span-3">
          {lead.status === "open" && canEdit ? (
            <Card title="Record a follow-up">
              <form action={logFollowupAction.bind(null, lead.id)} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Date" name="done_on" type="date" required defaultValue={today} max={today} />
                  <label className="block">
                    <span className="block text-xs font-semibold uppercase tracking-wider text-ink-soft">Itinerary</span>
                    <select name="itinerary_status" defaultValue={lead.itinerary_status} className={inputClass}>
                      {ITINERARY_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {ITINERARY_LABELS[s]}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <TextArea label="What happened" name="note" rows={3} placeholder="Sent the itinerary, asked about dates, no reply…" />
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block">
                    <span className="block text-xs font-semibold uppercase tracking-wider text-ink-soft">What came of it</span>
                    <select name="outcome" defaultValue="" className={inputClass}>
                      <option value="">Not recorded</option>
                      {FOLLOWUP_OUTCOMES.map((o) => (
                        <option key={o} value={o}>
                          {FOLLOWUP_OUTCOME_LABELS[o]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <Field label="Reason" name="outcome_reason" autoComplete="off" hint="Needed if they are not interested. Optional otherwise." />
                </div>
                <NextDateFields today={today} optional />
                <NextActionField defaultValue={lead.next_action} id="next-action-log" />
                <button type="submit" className={buttonClass}>
                  Save follow-up
                </button>
              </form>
            </Card>
          ) : lead.status === "closed" ? (
            <Card title="Closed">
              <p className="mb-3 text-sm text-ink">
                <span className="font-semibold">Reason:</span> {lead.closed_reason}
              </p>
              {canEdit ? (
                <form action={reopenLeadAction.bind(null, lead.id)} className="space-y-4">
                  <NextDateFields today={today} label="Follow up again" />
                  <button type="submit" className={buttonClass}>
                    Reopen this record
                  </button>
                </form>
              ) : null}
            </Card>
          ) : null}

          {canSeeQuotes(staff.role) ? <QuotesCard leadId={lead.id} quotes={quotes} canAdd={canAddQuotes(staff.role)} returnTo={`/followups/${lead.id}`} /> : null}

          <Card title={`History (${history.length})`}>
            {history.length === 0 ? (
              <Empty>No follow-ups recorded yet.</Empty>
            ) : (
              <ol className="space-y-3">
                {history.map((h) => (
                  <li key={h.id} className="rounded-lg border border-black/10 px-3 py-2">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="text-sm font-bold text-ink">{formatDate(h.done_on)}</span>
                      <span className="text-xs font-semibold uppercase tracking-wider text-gold-dark">{HISTORY_LABELS[h.kind]}</span>
                    </div>
                    {h.note ? <p className="mt-1 whitespace-pre-line text-sm text-ink">{h.note}</p> : null}
                    {h.outcome ? (
                      <p className="mt-1 text-xs font-semibold text-ink">
                        {FOLLOWUP_OUTCOME_LABELS[h.outcome as keyof typeof FOLLOWUP_OUTCOME_LABELS] ?? h.outcome}
                        {h.reason ? `: ${h.reason}` : ""}
                      </p>
                    ) : null}
                    <p className="mt-1 text-xs text-ink-soft">
                      {[
                        h.kind === "followup" && h.itinerary_status ? ITINERARY_LABELS[h.itinerary_status] : null,
                        h.next_followup_on ? `Next set: ${formatDate(h.next_followup_on)}` : null,
                        h.next_action ? `Next action: ${h.next_action}` : null,
                        h.by_name ? `by ${h.by_name}` : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </Card>

          <Card title={`Changes to this record (${changes.length})`}>
            <ChangeList changes={changes} testId="lead-changes" />
          </Card>
        </div>

        <div className="space-y-4 lg:col-span-2">
          <Card title="Client and booking">
            {lead.status === "booked" ? (
              <div className="space-y-2 text-sm">
                <p className="font-semibold text-nile">Booking created.</p>
                {booking ? (
                  <p className="flex items-center gap-2">
                    <Link className="font-bold text-gold-dark underline" href={`/bookings/${booking.ref}`}>
                      {booking.ref}
                    </Link>
                    <StatusBadge status={booking.status} />
                  </p>
                ) : null}
                {client ? (
                  <p>
                    Client profile:{" "}
                    {canSeeCustomers(staff.role) ? (<Link className="font-semibold text-gold-dark underline" href={`/customers/${client.id}`}>{client.name}</Link>) : (<span className="font-semibold">{client.name}</span>)}
                  </p>
                ) : null}
              </div>
            ) : !canEdit ? (
              <p className="text-sm text-ink-soft">
                {client ? (
                  <>
                    Client profile:{" "}
                    {canSeeCustomers(staff.role) ? (<Link className="font-semibold text-gold-dark underline" href={`/customers/${client.id}`}>{client.name}</Link>) : (<span className="font-semibold">{client.name}</span>)}
                    . No booking yet.
                  </>
                ) : (
                  "No client profile and no booking yet."
                )}
              </p>
            ) : (
              <div className="space-y-4">
                {client ? (
                  <>
                    <p className="text-sm">
                      Client profile:{" "}
                      {canSeeCustomers(staff.role) ? (<Link className="font-semibold text-gold-dark underline" href={`/customers/${client.id}`}>{client.name}</Link>) : (<span className="font-semibold">{client.name}</span>)}
                    </p>
                    <LinkButton href={`/bookings/new?lead=${lead.id}`}>Create the booking</LinkButton>
                    <p className="text-xs text-ink-soft">The client&apos;s details are carried over. Nothing is typed twice.</p>
                  </>
                ) : (
                  <>
                    {matches.length > 0 ? (
                      <div>
                        <p className="mb-2 text-sm font-semibold text-ink">Already a client?</p>
                        <ul className="space-y-2">
                          {matches.map((c) => (
                            <li key={c.id} className="flex items-center justify-between gap-2 rounded-lg border border-black/10 px-3 py-2">
                              <span className="min-w-0 text-sm">
                                <span className="block truncate font-semibold text-ink">{c.name}</span>
                                <span className="block truncate text-xs text-ink-soft">{[c.phone, c.email].filter(Boolean).join(" · ") || "No contact details"}</span>
                              </span>
                              <form action={attachClientAction.bind(null, lead.id)}>
                                <input type="hidden" name="client_id" value={c.id} />
                                <button type="submit" className={buttonQuietClass}>
                                  Use this one
                                </button>
                              </form>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                    <form action={attachClientAction.bind(null, lead.id)}>
                      <button type="submit" className={buttonClass}>
                        {matches.length > 0 ? "No: create a new client profile" : "Customer is booking: create their client profile"}
                      </button>
                      <p className="mt-2 text-xs text-ink-soft">
                        Copies the name, phone, email and country from this record, then goes straight to the booking.
                      </p>
                    </form>
                  </>
                )}
                <form action={linkBookingAction.bind(null, lead.id)} className="border-t border-black/5 pt-4">
                  <p className="mb-2 text-sm font-semibold text-ink">Already booked?</p>
                  <div className="flex gap-2">
                    <input name="ref" placeholder="EE-0001" aria-label="Booking reference" autoComplete="off" className={`${inputClass} !mt-0`} />
                    <button type="submit" className={buttonQuietClass}>
                      Link
                    </button>
                  </div>
                  <p className="mt-1 text-xs text-ink-soft">Connect an existing booking by its reference.</p>
                </form>
              </div>
            )}
          </Card>

          {canEdit ? (
            <Card title="Owner">
              <form action={assignLeadAction.bind(null, lead.id)} className="flex gap-2">
                <select name="assigned_to" aria-label="Owner" defaultValue={lead.assigned_to ?? ""} className={`${inputClass} !mt-0`}>
                  {!lead.assigned_to ? (
                    <option value="" disabled>
                      No owner
                    </option>
                  ) : null}
                  {owners
                    .filter((o) => o.active || o.user_id === lead.assigned_to)
                    .map((o) => (
                      <option key={o.user_id} value={o.user_id}>
                        {o.name}
                        {o.user_id === staff.userId ? " (me)" : ""}
                      </option>
                    ))}
                </select>
                <button type="submit" className={buttonQuietClass}>
                  Change
                </button>
              </form>
              <p className="mt-1 text-xs text-ink-soft">The owner is who looks after this customer. Anyone in Reservations can still see and cover it.</p>
            </Card>
          ) : null}

          {lead.status === "open" && canEdit ? (
            <>
              <Card title="Change the next follow-up">
                <form action={rescheduleLeadAction.bind(null, lead.id)} className="space-y-4">
                  <NextDateFields today={today} label="Move it to" />
                  <NextActionField defaultValue={lead.next_action} id="next-action-move" />
                  <button type="submit" className={buttonQuietClass}>
                    Move the reminder
                  </button>
                </form>
              </Card>
              <Card title="Not going ahead?">
                <form action={closeLeadAction.bind(null, lead.id)} className="space-y-3">
                  <Field label="Reason" name="reason" required placeholder="Chose another company, dates changed…" autoComplete="off" />
                  <button type="submit" className={buttonDangerClass}>
                    Close this record
                  </button>
                  <p className="text-xs text-ink-soft">It stays on file with its history and can be reopened any time.</p>
                </form>
              </Card>
            </>
          ) : null}
        </div>
      </div>

      <Card title="Details" className="mt-4">
        <form action={canEdit ? updateLeadAction.bind(null, lead.id) : undefined} className="space-y-4">
          <LeadFields lead={lead} today={today} disabled={!canEdit} />
          {canEdit ? (
            <button type="submit" className={buttonClass}>
              Save details
            </button>
          ) : (
            <p className="text-xs text-ink-soft">You can read this record. Changes are made by Reservations.</p>
          )}
        </form>
      </Card>
    </>
  );
}

function Fact({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? "col-span-2 sm:col-span-2" : undefined}>
      <dt className="text-xs font-semibold uppercase tracking-wider text-ink-soft">{label}</dt>
      <dd className="mt-0.5 text-sm font-semibold text-ink">{children}</dd>
    </div>
  );
}
