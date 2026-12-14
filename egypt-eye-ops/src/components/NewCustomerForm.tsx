"use client";

import Link from "next/link";
import { useActionState } from "react";
import { createCustomerAction } from "@/app/(app)/customers/actions";
import { Datalist, Field, Flash, TextArea, buttonClass, buttonQuietClass } from "@/components/ui";
import type { CreateCustomerState } from "@/lib/customers";
import { SOURCE_SUGGESTIONS } from "@/lib/options";

/**
 * The short "add customer" form. Before anything is created the database is
 * asked who this might already be (by phone, email, Instagram… never by name),
 * and any matches are shown first so the right profile gets opened.
 */
export function NewCustomerForm({ next }: { next?: string }) {
  const [state, action, pending] = useActionState<CreateCustomerState, FormData>(createCustomerAction, {});
  const v = state.values ?? {};
  const matches = state.matches ?? [];
  const forBooking = next === "booking";

  return (
    <form action={action} className="space-y-4">
      {next ? <input type="hidden" name="next" value={next} /> : null}
      <Flash error={state.error} />

      {matches.length > 0 ? (
        <section role="alert" aria-label="Possible existing customers" className="rounded-xl border border-gold-dark/40 bg-gold/15 p-4">
          <p className="font-semibold text-ink">
            {matches.length === 1 ? "This may be someone we already have." : `This may be one of ${matches.length} people we already have.`}
          </p>
          <p className="mb-3 text-sm text-ink-soft">Matched by contact details (never by name). Open the right profile instead of making a second one.</p>
          <ul className="space-y-2">
            {matches.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-black/10 bg-white px-3 py-2">
                <span className="min-w-0 text-sm">
                  <span className="block truncate font-semibold text-ink">
                    {m.name}
                    {m.archived ? <span className="ml-2 text-xs font-normal text-ink-soft">(archived)</span> : null}
                  </span>
                  <span className="block truncate text-xs text-ink-soft">{[m.phone, m.email, m.instagram].filter(Boolean).join(" · ") || "No contact details"}</span>
                  <span className="block text-xs font-semibold text-gold-dark">Same {m.matched.join(" and ")}</span>
                </span>
                <span className="flex gap-2">
                  <Link href={forBooking && !m.archived ? `/bookings/new?client=${m.id}` : `/customers/${m.id}`} className={buttonClass}>
                    {forBooking && !m.archived ? "Use this customer" : "Open profile"}
                  </Link>
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-3 border-t border-black/10 pt-3">
            <p className="mb-2 text-sm text-ink-soft">Not the same person? (A shared family phone, for example.)</p>
            <button type="submit" name="force" value="1" disabled={pending} className={buttonQuietClass}>
              Different person: add as a new customer
            </button>
          </div>
        </section>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" name="name" required defaultValue={v.name} autoComplete="off" maxLength={200} />
        <Field label="Phone / WhatsApp" name="phone" type="tel" inputMode="tel" defaultValue={v.phone} placeholder="+1 555 000 0000" hint="With the country code, if you have it." />
        <Field label="Email" name="email" type="email" inputMode="email" defaultValue={v.email} />
        <Field label="Instagram" name="instagram" defaultValue={v.instagram} placeholder="@username" autoComplete="off" />
        <Field label="Country" name="country" defaultValue={v.country} />
        <Field label="How they found us" name="source" list="customer-sources" defaultValue={v.source} autoComplete="off" />
        <Datalist id="customer-sources" options={SOURCE_SUGGESTIONS} />
        <TextArea label="Anything worth knowing" name="notes" rows={2} defaultValue={v.notes} className="sm:col-span-2" hint="Optional. More can be added later, by anyone on the team." />
      </div>

      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "Checking…" : forBooking ? "Add customer and continue to the booking" : "Add customer"}
      </button>
    </form>
  );
}
