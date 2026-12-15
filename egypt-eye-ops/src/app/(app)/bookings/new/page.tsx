import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Card, Datalist, Empty, Field, Flash, PageHeader, SelectField, TextArea, buttonClass, inputClass } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { todayInCairo } from "@/lib/dates";
import { ANIMAL_FIELDS, LOCATION_SUGGESTIONS, MAX_ANIMALS, SERVICE_TYPE_SUGGESTIONS, SOURCE_SUGGESTIONS } from "@/lib/options";
import { getClient, getLead, isUuid, listClients, nameSuggestions } from "@/lib/queries";
import { canEditBookings, canSeeBookings } from "@/lib/roles";
import { createBookingAction } from "../actions";

export const metadata: Metadata = { title: "New booking" };

export default async function NewBookingPage({
  searchParams,
}: {
  searchParams: Promise<{ client?: string; lead?: string; q?: string; error?: string }>;
}) {
  const { supabase, staff } = await requireStaff();
  if (!canSeeBookings(staff.role)) redirect("/home");
  if (!canEditBookings(staff.role)) redirect("/bookings");
  const { client: clientParam, lead: leadParam, q = "", error } = await searchParams;

  // Coming from a follow-up record: the client is the one linked to it, so
  // nothing about the customer is asked for again.
  const lead = leadParam && isUuid(leadParam) ? await getLead(supabase, leadParam) : null;
  if (leadParam && !lead) redirect("/followups");
  if (lead) {
    const back = (message: string): never => redirect(`/followups/${lead.id}?error=${encodeURIComponent(message)}`);
    if (lead.status === "booked") back("This record is already booked.");
    if (!lead.client_id) back("Create or choose the client profile first.");
  }
  const clientId = lead?.client_id ?? clientParam;
  const client = clientId && isUuid(clientId) ? await getClient(supabase, clientId) : null;
  if (lead && (!client || client.archived)) {
    redirect(`/followups/${lead.id}?error=${encodeURIComponent("That client profile is archived or missing. Restore it first.")}`);
  }

  // Step 1: pick the client (an existing one, or add a new one first).
  if (!client || client.archived) {
    const results = q ? await listClients(supabase, q, false) : await listClients(supabase, "", false);
    return (
      <>
        <PageHeader title="New booking" subtitle="Step 1 of 2: who is it for?">
          <Link href="/leads" className="text-sm font-semibold text-gold-dark underline">
            ← Leads
          </Link>
        </PageHeader>
        <Flash error={client?.archived ? "That client is archived. Restore them first, or pick another." : error} />
        <Card>
          <form className="mb-4 flex gap-2" role="search">
            <input name="q" defaultValue={q} placeholder="Search customers by name, phone, email or @instagram" aria-label="Search customers" className={`${inputClass} !mt-0`} autoComplete="off" />
            <button type="submit" className={buttonClass}>
              Search
            </button>
          </form>
          {results.length === 0 ? (
            <Empty>No customer found. Start from a new inquiry.</Empty>
          ) : (
            <ul className="grid gap-2 sm:grid-cols-2">
              {results.slice(0, 30).map((c) => (
                <li key={c.id}>
                  <Link href={`/bookings/new?client=${c.id}`} className="block rounded-lg border border-black/10 px-3 py-2 hover:border-gold-dark">
                    <p className="font-semibold text-ink">{c.name}</p>
                    <p className="text-xs text-ink-soft">{c.phone ?? "No phone yet"}</p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-4 border-t border-black/5 pt-4 text-sm">
            Not in the list?{" "}
            <Link className="font-semibold text-gold-dark underline" href="/followups/new">
              Start from a new inquiry
            </Link>{" "}
            (it adds the customer, the inquiry and, if they are ready, the booking in one go).
          </p>
        </Card>
      </>
    );
  }

  // Step 2: the booking itself.
  const today = todayInCairo();
  const names = await nameSuggestions(supabase);
  const fromLead = lead
    ? [
        lead.interested_in ? `Interested in: ${lead.interested_in}` : null,
        lead.travel_timing ? `Travel: ${lead.travel_timing}` : null,
      ]
        .filter(Boolean)
        .join("\n") || undefined
    : undefined;
  return (
    <>
      <PageHeader title="New booking" subtitle={lead ? `For ${client.name}, from the follow-up list` : `Step 2 of 2: for ${client.name}`}>
        {lead ? (
          <Link href={`/followups/${lead.id}`} className="text-sm font-semibold text-gold-dark underline">
            ← Back to the follow-up record
          </Link>
        ) : (
          <Link href="/bookings/new" className="text-sm font-semibold text-gold-dark underline">
            ← Choose a different client
          </Link>
        )}
      </PageHeader>
      <Flash error={error} />
      <Card>
        <form action={createBookingAction} className="space-y-4">
          <input type="hidden" name="client_id" value={client.id} />
          {lead ? <input type="hidden" name="lead" value={lead.id} /> : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="First day" name="start" type="date" required defaultValue={today} />
            <Field label="Last day" name="end" type="date" hint="Leave the same as the first day for a single day." defaultValue={today} />
            <Field label="Service" name="service_type" list="service-types" autoComplete="off" />
            <Datalist id="service-types" options={SERVICE_TYPE_SUGGESTIONS} />
            <Field label="Guests" name="guests" type="number" inputMode="numeric" min={1} step={1} defaultValue={lead?.pax ?? 1} required />
            <Field label="Main location" name="location" list="locations" autoComplete="off" hint="Copied onto each day; change per day afterwards." />
            <Datalist id="locations" options={LOCATION_SUGGESTIONS} />
            <Field label="Total price (USD)" name="total" inputMode="decimal" placeholder="0" hint="Leave blank if not agreed yet." />
            <Field label="Deposit received (USD)" name="deposit" inputMode="decimal" placeholder="0" />
            <SelectField
              label="Status"
              name="status"
              defaultValue="quoted"
              options={[
                { value: "inquiry", label: "Inquiry: just asking" },
                { value: "quoted", label: "Quoted: price sent, no deposit" },
                { value: "confirmed", label: "Confirmed: deposit received" },
              ]}
            />
            <Field label="Itinerary link" name="itinerary_url" type="url" inputMode="url" placeholder="https://…" hint="Optional: a Drive or PDF link." />
          </div>
          <fieldset className="rounded-lg border border-black/10 p-3">
            <legend className="px-1 text-xs font-semibold uppercase tracking-wider text-ink-soft">Shown in the Register</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Source"
                name="source"
                list="sources"
                autoComplete="off"
                maxLength={80}
                defaultValue={lead?.platform ?? client.source ?? undefined}
                hint="Where the booking came from, e.g. Egypt Eye, Trip B."
              />
              <Datalist id="sources" options={SOURCE_SUGGESTIONS} />
              <Field label="Assigned to" name="assigned_to" list="assignees" autoComplete="off" maxLength={120} hint="The photographer or lead. Applied to every day; change per day later." />
              <Datalist id="assignees" options={names.assigned} />
            </div>
            <div className="mt-4 grid grid-cols-3 gap-3">
              {ANIMAL_FIELDS.map((f) => (
                <Field key={f.key} label={f.label} name={f.key} type="number" inputMode="numeric" min={0} max={MAX_ANIMALS} step={1} placeholder="0" />
              ))}
            </div>
            <p className="mt-2 text-xs text-ink-soft">Camels, horses and running horses come from outside suppliers. Leave blank for none.</p>
          </fieldset>
          <TextArea
            label="Notes"
            name="notes"
            defaultValue={fromLead}
            hint={lead ? "Filled in from the follow-up record. Change it as you like." : "Anything about the booking itself."}
          />
          <p className="text-xs text-ink-soft">
            Only <strong>Confirmed</strong> bookings appear on the Today view. Pickup times and assignments are added on the booking page afterwards.
          </p>
          <button type="submit" className={buttonClass}>
            Create booking
          </button>
        </form>
      </Card>
    </>
  );
}
