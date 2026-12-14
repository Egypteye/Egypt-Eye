"use client";

import Link from "next/link";
import { useActionState } from "react";
import { createLeadAction, type CreateLeadState } from "@/app/(app)/followups/actions";
import { LeadFields } from "@/components/LeadFields";
import { NextActionField } from "@/components/NextActionField";
import { NextDateFields } from "@/components/NextDateFields";
import { Flash, buttonClass, buttonQuietClass } from "@/components/ui";
import type { Lead } from "@/lib/types";

/** The "add to follow-up list" form. If the person may already be a customer, those profiles come first. */
export function NewLeadForm({ today }: { today: string }) {
  // Every answer gets a new stamp. The fields are keyed by it, so they are rebuilt with what was typed:
  // a browser empties drop-down boxes when a form is reset, and "Choose…" would silently block the next click.
  type Round = CreateLeadState & { stamp?: number };
  const [state, action, pending] = useActionState<Round, FormData>(async (previous, formData) => ({ ...(await createLeadAction(previous, formData)), stamp: (previous.stamp ?? 0) + 1 }), {});
  const v = state.values ?? {};
  const matches = state.matches ?? [];
  const typed: Partial<Lead> = {
    name: v.name,
    phone: v.phone || null,
    email: v.email || null,
    country: v.country || null,
    instagram: v.instagram || null,
    platform: v.platform || null,
    request_date: v.request_date || undefined,
    interested_in: v.interested_in || null,
    travel_timing: v.travel_timing || null,
    pax: v.pax ? Number(v.pax) : null,
    itinerary_status: (v.itinerary_status as Lead["itinerary_status"]) || undefined,
    notes: v.notes || null,
  };

  return (
    <form action={action} className="space-y-4">
      <Flash error={state.error} />
      {matches.length > 0 ? (
        <section role="alert" aria-label="Possible existing customers" className="rounded-xl border border-gold-dark/40 bg-gold/15 p-4">
          <p className="font-semibold text-ink">{matches.length === 1 ? "This may be a customer we already have." : "This may be a customer we already have (more than one match)."}</p>
          <p className="mb-3 text-sm text-ink-soft">Matched by contact details, never by name. Choose the right profile so the inquiry joins their history.</p>
          <ul className="space-y-2">
            {matches.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-black/10 bg-white px-3 py-2">
                <span className="min-w-0 text-sm">
                  <Link href={`/customers/${m.id}`} target="_blank" className="block truncate font-semibold text-ink underline">
                    {m.name}
                  </Link>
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

      <div key={state.stamp ?? 0} className="space-y-4">
        <LeadFields today={today} lead={state.values ? typed : undefined} />
        <div className="border-t border-black/5 pt-4">
          <NextDateFields today={today} defaults={{ preset: v.next_preset, date: v.next_date }} />
          <div className="mt-4">
            <NextActionField defaultValue={v.next_action} />
          </div>
        </div>
      </div>
      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "Checking…" : "Add to the list"}
      </button>
    </form>
  );
}
