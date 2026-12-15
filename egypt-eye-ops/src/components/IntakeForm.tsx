"use client";

import Link from "next/link";
import { useActionState } from "react";
import { createLeadAction, type CreateLeadState } from "@/app/(app)/followups/actions";
import { NextActionField } from "@/components/NextActionField";
import { Field, Flash, TextArea, buttonClass, buttonQuietClass, inputClass } from "@/components/ui";
import { NEXT_PRESET_DAYS } from "@/lib/dates";
import { LOCATION_SUGGESTIONS, SERVICE_TYPE_SUGGESTIONS, LEAD_PLATFORMS } from "@/lib/options";

type Owner = { user_id: string; name: string };
type ExistingCustomer = { id: string; name: string; phone: string | null; email: string | null; instagram: string | null; country: string | null };

const PRESET_LABELS: Record<number, string> = { 1: "Tomorrow", 2: "In 2 days", 3: "In 3 days", 7: "In 1 week", 14: "In 2 weeks", 30: "In 1 month" };
const labelClass = "block text-xs font-semibold uppercase tracking-wider text-ink-soft";

/**
 * The one Reservations form: A the customer, B the inquiry and its follow-up, C an
 * optional booking. One button saves everything together (or nothing). Behind the
 * scenes the customer, the inquiry and the booking stay three separate records.
 */
export function IntakeForm({ today, owners, meId, existing, canOpenCustomer = false }: { today: string; owners: Owner[]; meId: string; existing?: ExistingCustomer | null; canOpenCustomer?: boolean }) {
  // Every answer gets a new stamp. The fields are keyed by it, so they are rebuilt with what was typed:
  // a browser empties drop-down boxes when a form is reset, and "Choose…" would silently block the next click.
  type Round = CreateLeadState & { stamp?: number };
  const [state, action, pending] = useActionState<Round, FormData>(async (previous, formData) => ({ ...(await createLeadAction(previous, formData)), stamp: (previous.stamp ?? 0) + 1 }), {});
  const v = state.values ?? {};
  const matches = state.matches ?? [];
  const bookingOpen = Boolean(v.b_start || v.b_service_type || v.b_total || v.b_deposit || v.b_location || v.b_notes || v.b_guests || v.b_end);

  return (
    <form action={action} className="space-y-5" data-testid="intake-form">
      <Flash error={state.error} />
      {matches.length > 0 ? (
        <section role="alert" aria-label="Possible existing customers" className="rounded-xl border border-gold-dark/40 bg-gold/15 p-4">
          <p className="font-semibold text-ink">{matches.length === 1 ? "This may be a customer we already have." : "This may be a customer we already have (more than one match)."}</p>
          <p className="mb-3 text-sm text-ink-soft">Matched by contact details, never by name. Nothing has been saved yet. Choose the right profile so the inquiry joins their history.</p>
          <ul className="space-y-2">
            {matches.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-black/10 bg-white px-3 py-2">
                <span className="min-w-0 text-sm">
                  {canOpenCustomer ? (
                    <Link href={`/customers/${m.id}`} target="_blank" className="block truncate font-semibold text-ink underline">
                      {m.name}
                    </Link>
                  ) : (
                    <span className="block truncate font-semibold text-ink">{m.name}</span>
                  )}
                  <span className="block truncate text-xs text-ink-soft">{[m.phone, m.email, m.instagram].filter(Boolean).join(" · ") || "No contact details"}</span>
                  <span className="block text-xs font-semibold text-gold-dark">Same {m.matched.join(" and ")}</span>
                </span>
                {m.archived ? (
                  <span className="text-xs text-ink-soft">Archived: restore the profile first</span>
                ) : (
                  <button type="submit" name="customer" value={m.id} disabled={pending} className={buttonClass}>
                    Add to {m.name.split(" ")[0]}&rsquo;s profile
                  </button>
                )}
              </li>
            ))}
          </ul>
          <div className="mt-3 border-t border-black/10 pt-3">
            <button type="submit" name="customer" value="new" disabled={pending} className={buttonQuietClass}>
              Different person: create a new customer
            </button>
          </div>
        </section>
      ) : null}

      <div key={state.stamp ?? 0} className="space-y-5">
        <Section letter="A" title="Customer">
          {existing ? (
            <div className="rounded-lg bg-black/5 px-3 py-2 text-sm">
              <input type="hidden" name="customer" value={existing.id} />
              <p className="font-semibold text-ink">
                {canOpenCustomer ? (
                  <Link href={`/customers/${existing.id}`} className="underline">
                    {existing.name}
                  </Link>
                ) : (
                  existing.name
                )}{" "}
                <span className="font-normal text-ink-soft">(existing customer)</span>
              </p>
              <p className="text-xs text-ink-soft">{[existing.phone, existing.email, existing.instagram, existing.country].filter(Boolean).join(" · ") || "No contact details yet"}</p>
              <p className="mt-1 text-xs text-ink-soft">A new inquiry will be added to this profile. Their details are not changed here.</p>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Name" name="name" defaultValue={v.name} autoComplete="off" hint="A phone, email or social username is enough if there is no name yet." />
              <Field label="Phone" name="phone" type="tel" inputMode="tel" defaultValue={v.phone} placeholder="+216 …" hint="With the country code." />
              <Field label="WhatsApp" name="whatsapp" type="tel" inputMode="tel" defaultValue={v.whatsapp} hint="Only if different from the phone." />
              <Field label="Email" name="email" type="email" inputMode="email" defaultValue={v.email} />
              <Field label="Instagram" name="instagram" defaultValue={v.instagram} placeholder="@username" autoComplete="off" />
              <Field label="Country" name="country" defaultValue={v.country} />
              <details className="sm:col-span-2" open={Boolean(v.nationality || v.birth_date || v.other_socials)}>
                <summary className="cursor-pointer text-sm font-semibold text-gold-dark">More about the customer (optional)</summary>
                <div className="mt-3 grid gap-4 sm:grid-cols-2">
                  <Field label="Other social account" name="other_socials" defaultValue={v.other_socials} autoComplete="off" hint="TikTok, Facebook, …" />
                  <Field label="Nationality" name="nationality" defaultValue={v.nationality} />
                  <Field label="Date of birth" name="birth_date" type="date" max={today} defaultValue={v.birth_date} hint="Used for birthday reminders." />
                </div>
              </details>
            </div>
          )}
        </Section>

        <Section letter="B" title="Inquiry and follow-up">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className={labelClass}>
                Where did they contact us?<span className="text-terracotta"> *</span>
              </span>
              <select name="platform" required defaultValue={v.platform ?? ""} className={inputClass}>
                <option value="" disabled>
                  Choose…
                </option>
                {LEAD_PLATFORMS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </label>
            <Field label="Date of request" name="request_date" type="date" required defaultValue={v.request_date ?? today} max={today} />
            <TextArea label="Interested in" name="interested_in" rows={2} defaultValue={v.interested_in} className="sm:col-span-2" placeholder="Photoshoot, Giza tour, Luxor…" />
            <Field label="Activity" name="activity" defaultValue={v.activity} placeholder="Camel ride, sunrise shoot…" autoComplete="off" />
            <Field label="Passengers" name="pax" type="number" inputMode="numeric" min={1} step={1} defaultValue={v.pax} />
            <Field label="Travel date" name="travel_date" type="date" defaultValue={v.travel_date} />
            <Field label="Travel dates / length" name="travel_timing" defaultValue={v.travel_timing} placeholder="September, 10 days" autoComplete="off" />
            <TextArea label="Destinations" name="destinations" rows={2} defaultValue={v.destinations} className="sm:col-span-2" placeholder="Giza, Cairo, Luxor, Aswan…" />
            <TextArea label="Customer requests" name="customer_requests" rows={2} defaultValue={v.customer_requests} className="sm:col-span-2" placeholder="Anything they asked for" />
            <TextArea label="Notes" name="notes" defaultValue={v.notes} className="sm:col-span-2" />
          </div>
          <div className="mt-5 grid gap-4 border-t border-black/5 pt-4 sm:grid-cols-2">
            <label className="block">
              <span className={labelClass}>Next follow-up</span>
              <select name="next_preset" defaultValue={v.next_preset ?? ""} className={inputClass}>
                <option value="">No follow-up planned yet</option>
                {NEXT_PRESET_DAYS.map((d) => (
                  <option key={d} value={String(d)}>
                    {PRESET_LABELS[d]}
                  </option>
                ))}
                <option value="date">Pick a date…</option>
              </select>
            </label>
            <Field label="Date" name="next_date" type="date" min={today} defaultValue={v.next_date} hint="Only used when you choose “Pick a date”." />
            <NextActionField defaultValue={v.next_action} />
            <Field label="Why this follow-up" name="followup_reason" defaultValue={v.followup_reason} autoComplete="off" hint="Optional." />
            <label className="block">
              <span className={labelClass}>Owner</span>
              <select name="assigned_to" defaultValue={v.assigned_to ?? meId} className={inputClass}>
                {owners.map((o) => (
                  <option key={o.user_id} value={o.user_id}>
                    {o.name}
                    {o.user_id === meId ? " (me)" : ""}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </Section>

        <details className="rounded-xl border border-black/10 bg-white shadow-sm" open={bookingOpen} data-testid="booking-section">
          <summary className="cursor-pointer px-4 py-3 text-sm font-bold text-ink">
            <span className="mr-2 rounded bg-ink px-1.5 py-0.5 text-xs text-cream">C</span>
            Booking and price (optional)
          </summary>
          <div className="space-y-4 border-t border-black/5 px-4 py-4">
            <p className="rounded-lg bg-gold/15 px-3 py-2 text-sm text-ink">
              Fill this in only if the customer is ready for a booking. It is saved as <strong>Quoted</strong>. It becomes <strong>Confirmed</strong> only when someone confirms it on the booking, normally once the deposit has been received.
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Service" name="b_service_type" list="b-service-list" defaultValue={v.b_service_type} autoComplete="off" />
              <datalist id="b-service-list">
                {SERVICE_TYPE_SUGGESTIONS.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
              <Field label="Guests" name="b_guests" type="number" inputMode="numeric" min={1} step={1} defaultValue={v.b_guests} hint="Defaults to the passengers above." />
              <Field label="Service date" name="b_start" type="date" defaultValue={v.b_start} hint="Required if you fill in any booking detail." />
              <Field label="Last day" name="b_end" type="date" defaultValue={v.b_end} hint="Leave empty for a one-day service." />
              <Field label="Total price (USD)" name="b_total" inputMode="decimal" defaultValue={v.b_total} placeholder="0" />
              <Field label="Deposit received (USD)" name="b_deposit" inputMode="decimal" defaultValue={v.b_deposit} placeholder="0" />
              <Field label="Location" name="b_location" list="b-location-list" defaultValue={v.b_location} autoComplete="off" />
              <datalist id="b-location-list">
                {LOCATION_SUGGESTIONS.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
              <TextArea label="Booking notes" name="b_notes" rows={2} defaultValue={v.b_notes} />
            </div>
          </div>
        </details>
      </div>

      <button type="submit" disabled={pending} className={buttonClass} data-testid="intake-submit">
        {pending ? "Saving…" : "Save inquiry"}
      </button>
    </form>
  );
}

function Section({ letter, title, children }: { letter: string; title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-black/10 bg-white p-4 shadow-sm">
      <h2 className="mb-3 text-sm font-bold text-ink">
        <span className="mr-2 rounded bg-ink px-1.5 py-0.5 text-xs text-cream">{letter}</span>
        {title}
      </h2>
      {children}
    </section>
  );
}
