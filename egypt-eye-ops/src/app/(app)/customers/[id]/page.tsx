import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CustomerFields, type ProfileMode } from "@/components/CustomerFields";
import { CreatedBy } from "@/components/CreatedBy";
import { Card, Empty, Flash, LinkButton, PageHeader, ReadOnlyNote, StageBadge, StatusBadge, buttonClass, buttonQuietClass, inputClass } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import {
  NOTE_CATEGORIES,
  NOTE_LABELS,
  STAGE_HINTS,
  defaultNoteCategory,
  groupChanges,
  instagramHandle,
  missingDetails,
  sortTimeline,
  type TimelineEntry,
} from "@/lib/customers";
import { formatDate } from "@/lib/dates";
import { formatUsd } from "@/lib/money";
import { PHOTO_LABELS, type BookingStatus, type PhotoStatus } from "@/lib/options";
import { telLink, whatsappLink } from "@/lib/phone";
import {
  customerChanges,
  customerInquiries,
  customerNotes,
  customerTrips,
  customerTripsWithMoney,
  findCustomerMatches,
  getCustomer,
  mergedProfiles,
} from "@/lib/queries";
import { canCorrectCustomers, canEditBookings, canManageFollowups, canMergeCustomers, canSeeBookings, canSeeCustomerMoney, canSeeFollowups } from "@/lib/roles";
import { addNoteAction, archiveCustomerAction, updateCustomerAction } from "../actions";

export const metadata: Metadata = { title: "Customer" };

type Trip = {
  ref: string;
  status: BookingStatus;
  service_type: string | null;
  guests: number;
  photo_status: PhotoStatus;
  first_date: string | null;
  last_date: string | null;
  created_at?: string;
  total_cents?: number;
  deposit_cents?: number;
  balance_cents?: number;
};

const fmtWhen = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Africa/Cairo", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

export default async function CustomerPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { supabase, staff } = await requireStaff();
  const { id } = await params;
  const { ok, error } = await searchParams;

  const c = await getCustomer(supabase, id);
  if (!c) notFound();

  const money = canSeeCustomerMoney(staff.role);
  const [notes, changes, inquiries, merged, rawTrips] = await Promise.all([
    customerNotes(supabase, id),
    customerChanges(supabase, id),
    canSeeFollowups(staff.role) ? customerInquiries(supabase, id) : Promise.resolve([]),
    mergedProfiles(supabase, id),
    money ? customerTripsWithMoney(supabase, [id]) : customerTrips(supabase, id),
  ]);
  const trips: Trip[] = money
    ? (rawTrips as Awaited<ReturnType<typeof customerTripsWithMoney>>).map((t) => ({ ...t, status: t.status as BookingStatus, photo_status: t.photo_status as PhotoStatus }))
    : (rawTrips as Awaited<ReturnType<typeof customerTrips>>);
  const duplicates = canMergeCustomers(staff.role) && !c.archived
    ? await findCustomerMatches(supabase, { phone: c.phone, whatsapp: c.whatsapp, email: c.email, instagram: c.instagram, other: c.other_socials }, id).catch(() => [])
    : [];

  const mode: ProfileMode = c.archived ? "locked" : canCorrectCustomers(staff.role) ? "full" : "fill";
  const nextSteps = missingDetails(c);
  const live = trips.filter((t) => t.status !== "cancelled");
  const finance = {
    total: live.reduce((n, t) => n + (t.total_cents ?? 0), 0),
    paid: live.reduce((n, t) => n + (t.deposit_cents ?? 0), 0),
    due: live.reduce((n, t) => n + (t.balance_cents ?? 0), 0),
  };

  // One timeline from everything that happened: notes, changes, trips, inquiries.
  const timeline: TimelineEntry[] = [
    ...notes.map<TimelineEntry>((n) => ({ at: n.created_at, kind: "note", title: NOTE_LABELS[n.category] ?? n.category, body: n.body, by: n.by_name ? `${n.by_name}${n.by_role ? ` (${n.by_role})` : ""}` : null })),
    ...groupChanges(changes),
    ...trips.filter((t) => t.created_at).map<TimelineEntry>((t) => ({ at: t.created_at as string, kind: "booking", title: `Booking ${t.ref} (${t.status})`, href: canSeeBookings(staff.role) ? `/bookings/${t.ref}` : undefined })),
    ...inquiries.map<TimelineEntry>((q) => ({ at: q.created_at, kind: "inquiry", title: `Inquiry${q.platform ? ` via ${q.platform}` : ""}${q.interested_in ? `: ${q.interested_in}` : ""}`, href: `/followups/${q.id}` })),
  ];
  const events = sortTimeline(timeline).slice(0, 80);

  const wa = whatsappLink(c.whatsapp ?? c.phone);
  const ig = instagramHandle(c.instagram);
  const unconfirmed = (field: string) => (c.unverified.includes(field) ? <span className="ml-1 text-xs text-ink-soft">(not confirmed)</span> : null);

  return (
    <>
      <PageHeader title={c.name} subtitle={c.archived ? "Archived" : undefined}>
        <Link href="/customers" className="text-sm font-semibold text-gold-dark underline">
          ← All customers
        </Link>
        {canManageFollowups(staff.role) && !c.archived ? <LinkButton href={`/followups/new?customer=${c.id}`}>New inquiry</LinkButton> : null}
        {canEditBookings(staff.role) && !c.archived ? <LinkButton href={`/bookings/new?client=${c.id}`}>New booking</LinkButton> : null}
      </PageHeader>
      <Flash error={error} ok={ok} />
      <CreatedBy name={c.created_by_name} at={c.created_at} className="-mt-2 mb-4" />

      {c.merged_into ? (
        <p className="mb-4 rounded-lg border border-gold-dark/40 bg-gold/15 px-4 py-3 text-sm">
          This profile was merged into another one.{" "}
          <Link className="font-semibold text-gold-dark underline" href={`/customers/${c.merged_into}`}>
            Open the current profile
          </Link>
          .
        </p>
      ) : null}

      {duplicates.length > 0 ? (
        <section role="status" className="mb-4 rounded-xl border border-gold-dark/40 bg-gold/15 px-4 py-3 text-sm">
          <p className="font-semibold text-ink">This may be the same person as:</p>
          <ul className="mt-1 space-y-1">
            {duplicates.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  <Link className="font-semibold text-gold-dark underline" href={`/customers/${m.id}`}>
                    {m.name}
                  </Link>{" "}
                  <span className="text-ink-soft">(same {m.matched.join(" and ")})</span>
                </span>
                <Link className={buttonQuietClass} href={`/customers/${c.id}/merge?with=${m.id}`}>
                  Review and merge
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* Who they are, at a glance */}
      <section className="mb-4 rounded-xl border border-black/10 bg-white px-4 py-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          <StageBadge stage={c.stage} />
          <span className="text-sm text-ink-soft">{STAGE_HINTS[c.stage]}</span>
        </div>
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm">
          {c.phone ? (
            <span>
              <a href={telLink(c.phone) ?? undefined} className="font-semibold text-gold-dark underline tabular">
                {c.phone}
              </a>
              {unconfirmed("phone")}
            </span>
          ) : null}
          {wa ? (
            <a href={wa} target="_blank" rel="noopener noreferrer" className="font-semibold text-gold-dark underline">
              WhatsApp
            </a>
          ) : null}
          {c.email ? (
            <span>
              <a href={`mailto:${c.email.split(/[;,]/)[0].trim()}`} className="font-semibold text-gold-dark underline">
                {c.email}
              </a>
              {unconfirmed("email")}
            </span>
          ) : null}
          {ig ? (
            <a href={`https://www.instagram.com/${ig}/`} target="_blank" rel="noopener noreferrer" className="font-semibold text-gold-dark underline">
              @{ig}
            </a>
          ) : null}
          {c.country || c.nationality ? <span className="text-ink-soft">{[c.country, c.nationality && c.nationality !== c.country ? `${c.nationality} national` : null].filter(Boolean).join(" · ")}</span> : null}
          {c.source ? <span className="text-ink-soft">First reached us via {c.source}</span> : null}
        </div>
        {nextSteps.length > 0 && !c.archived ? (
          <p className="mt-3 text-xs text-ink-soft">Worth learning next: {nextSteps.join(", ")}. Nothing is required.</p>
        ) : null}
        {merged.length > 0 ? <p className="mt-2 text-xs text-ink-soft">Includes the earlier profile{merged.length > 1 ? "s" : ""}: {merged.map((m) => m.name).join(", ")}.</p> : null}
      </section>

      <div className="grid gap-4 lg:grid-cols-5">
        <div className="order-first space-y-4 lg:order-last lg:col-span-2">
          <Card title={`Trips (${trips.length})`}>
            {trips.length === 0 ? (
              <Empty>No bookings yet.</Empty>
            ) : (
              <ul className="space-y-2">
                {trips.map((t) => {
                  const body = (
                    <>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-gold-dark">{t.ref}</span>
                        <StatusBadge status={t.status} />
                      </div>
                      <p className="text-sm text-ink">
                        {t.service_type ?? "Booking"} · {t.guests} {t.guests === 1 ? "guest" : "guests"}
                      </p>
                      <p className="text-xs text-ink-soft">
                        {t.first_date ? formatDate(t.first_date) : "No dates"}
                        {t.last_date && t.last_date !== t.first_date ? ` → ${formatDate(t.last_date)}` : ""}
                        {t.total_cents !== undefined ? ` · ${formatUsd(t.total_cents)}` : ""}
                        {t.status === "confirmed" || t.status === "completed" ? ` · Photos ${PHOTO_LABELS[t.photo_status].toLowerCase()}` : ""}
                      </p>
                    </>
                  );
                  return (
                    <li key={t.ref}>
                      {canSeeBookings(staff.role) ? (
                        <Link href={`/bookings/${t.ref}`} className="block rounded-lg border border-black/10 px-3 py-2 hover:border-gold-dark">
                          {body}
                        </Link>
                      ) : (
                        <div className="rounded-lg border border-black/10 px-3 py-2">{body}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {money && live.length > 0 ? (
              <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-black/5 pt-3 text-center text-xs text-ink-soft">
                <div>
                  <dt>Booked</dt>
                  <dd className="text-base font-bold text-ink tabular">{formatUsd(finance.total)}</dd>
                </div>
                <div>
                  <dt>Received</dt>
                  <dd className="text-base font-bold text-nile tabular">{formatUsd(finance.paid)}</dd>
                </div>
                <div>
                  <dt>Still due</dt>
                  <dd className="text-base font-bold text-ink tabular">{formatUsd(finance.due)}</dd>
                </div>
              </dl>
            ) : null}
            {money ? <p className="mt-2 text-xs text-ink-soft">Totals come straight from the bookings (cancelled ones left out). Nothing is typed twice.</p> : null}
          </Card>

          {canSeeFollowups(staff.role) && inquiries.length > 0 ? (
            <Card title={`Inquiries (${inquiries.length})`}>
              <ul className="space-y-2">
                {inquiries.map((q) => (
                  <li key={q.id}>
                    <Link href={`/followups/${q.id}`} className="block rounded-lg border border-black/10 px-3 py-2 hover:border-gold-dark">
                      <p className="text-sm font-semibold text-ink">
                        {q.platform ?? "Inquiry"} · {q.status === "open" ? "open" : q.status === "booked" ? "booked" : "closed"}
                      </p>
                      <p className="text-xs text-ink-soft">
                        {[q.interested_in, q.travel_timing, q.pax ? `${q.pax} pax` : null].filter(Boolean).join(" · ") || "No details"}
                        {q.status === "open" && q.next_followup_on ? ` · follow up ${formatDate(q.next_followup_on)}` : ""}
                        {q.status === "open" && q.next_action ? ` · ${q.next_action}` : ""}
                        {q.status === "closed" && q.closed_reason ? ` · ${q.closed_reason}` : ""}
                      </p>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}

          <Card title="Add a note">
            <form action={addNoteAction.bind(null, c.id)} className="space-y-3">
              <label className="block text-xs font-semibold uppercase tracking-wider text-ink-soft">
                Kind of note
                <select name="category" defaultValue={defaultNoteCategory(staff.role)} className={inputClass}>
                  {NOTE_CATEGORIES.map((k) => (
                    <option key={k} value={k}>
                      {NOTE_LABELS[k]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-semibold uppercase tracking-wider text-ink-soft">
                Note
                <textarea name="body" rows={3} required maxLength={4000} className={inputClass} placeholder="What they asked, said, liked or didn't…" />
              </label>
              <button type="submit" className={buttonClass}>
                Add note
              </button>
              <p className="text-xs text-ink-soft">Notes are added to the history with your name and the time. They can&rsquo;t be edited later, so add another to correct one.</p>
            </form>
          </Card>
        </div>

        <div className="space-y-4 lg:col-span-3">
          <Card title="Profile">
            {mode === "fill" ? (
              <div className="mb-3">
                <ReadOnlyNote>You can add details that are still empty. Details already recorded are locked; ask Reservations to change one.</ReadOnlyNote>
              </div>
            ) : null}
            {mode === "locked" ? (
              <div className="mb-3">
                <ReadOnlyNote>This customer is archived. Restore them to change anything.</ReadOnlyNote>
              </div>
            ) : null}
            <form action={updateCustomerAction.bind(null, c.id)} className="space-y-4">
              <CustomerFields client={c} mode={mode} />
              {mode !== "locked" ? (
                <button type="submit" className={buttonClass}>
                  {mode === "fill" ? "Save what I added" : "Save profile"}
                </button>
              ) : null}
            </form>
            {canCorrectCustomers(staff.role) || canMergeCustomers(staff.role) ? (
              <div className="mt-4 flex flex-wrap items-start gap-3 border-t border-black/5 pt-4">
                {canCorrectCustomers(staff.role) && !c.merged_into ? (
                  <form action={archiveCustomerAction.bind(null, c.id, !c.archived)}>
                    <button type="submit" className={buttonQuietClass}>
                      {c.archived ? "Restore this customer" : "Archive this customer"}
                    </button>
                  </form>
                ) : null}
                {canMergeCustomers(staff.role) && !c.archived ? (
                  <Link href={`/customers/${c.id}/merge`} className={buttonQuietClass}>
                    Merge with another profile
                  </Link>
                ) : null}
                <p className="basis-full text-xs text-ink-soft">Customers are archived or merged, never deleted, so their booking history always keeps a name.</p>
              </div>
            ) : null}
          </Card>

          <Card title="Activity" className="scroll-mt-24">
            <div id="timeline" />
            {events.length === 0 ? (
              <Empty>Nothing yet.</Empty>
            ) : (
              <ol className="space-y-3">
                {events.map((e, i) => (
                  <li key={`${e.at}-${i}`} className="border-l-2 border-gold/50 pl-3">
                    <p className="text-sm font-semibold text-ink">
                      {e.href ? (
                        <Link href={e.href} className="underline decoration-gold-dark/40 hover:decoration-gold-dark">
                          {e.title}
                        </Link>
                      ) : (
                        e.title
                      )}
                    </p>
                    {e.body ? <p className="whitespace-pre-wrap text-sm text-ink">{e.body}</p> : null}
                    <p className="text-xs text-ink-soft">
                      {fmtWhen(e.at)}
                      {e.by ? ` · ${e.by}` : ""}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
