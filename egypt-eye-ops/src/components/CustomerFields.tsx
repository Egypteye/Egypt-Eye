import type { ReactNode } from "react";
import { Datalist, Field, TextArea } from "@/components/ui";
import { isFilled, type TextField, type UnverifiableField } from "@/lib/customers";
import { SOURCE_SUGGESTIONS } from "@/lib/options";
import type { Client } from "@/lib/types";

/**
 * The whole customer profile as a form, in short sections so it never feels
 * like one big wall of boxes.
 *
 *   full:   Reservations and admins can change anything.
 *   fill:   Marketing and On-Ground see recorded details but can only add what
 *           is still empty (a filled box is locked; the database enforces it).
 *   locked: an archived profile: read-only until it is restored.
 */
export type ProfileMode = "full" | "fill" | "locked";

function Section({ title, open, children }: { title: string; open: boolean; children: ReactNode }) {
  return (
    <details open={open} className="rounded-xl border border-black/10">
      <summary className="flex min-h-11 cursor-pointer items-center px-4 text-sm font-bold uppercase tracking-wider text-ink">{title}</summary>
      <div className="grid gap-4 border-t border-black/5 px-4 py-4 sm:grid-cols-2">{children}</div>
    </details>
  );
}

export function CustomerFields({ client, mode }: { client: Client; mode: ProfileMode }) {
  const lock = (key: keyof Client) => mode === "locked" || (mode === "fill" && (key === "name" || isFilled(client[key])));
  const text = (key: TextField, label: string, extra: Partial<Parameters<typeof Field>[0]> = {}) => (
    <Field label={label} name={key} defaultValue={client[key] as string | null} disabled={lock(key)} autoComplete="off" {...extra} />
  );
  const sure = (key: UnverifiableField) =>
    client[key as keyof Client] ? (
      <label className="mt-1 flex min-h-8 items-center gap-2 text-xs text-ink-soft">
        <input type="checkbox" name="unverified" value={key} defaultChecked={client.unverified.includes(key)} disabled={mode === "locked"} className="size-4" />
        Not confirmed with the customer yet
      </label>
    ) : null;
  const withSure = (key: UnverifiableField, label: string, extra: Partial<Parameters<typeof Field>[0]> = {}) => (
    <div>
      {text(key as TextField, label, extra)}
      {sure(key)}
    </div>
  );
  const area = (key: TextField, label: string, hint?: string) => (
    <TextArea label={label} name={key} defaultValue={client[key] as string | null} disabled={lock(key)} className="sm:col-span-2" hint={hint} />
  );

  const channels = [...SOURCE_SUGGESTIONS.filter((s) => s !== client.source)] as string[];
  for (const c of client.channels) if (!channels.includes(c) && c !== client.source) channels.push(c);
  const has = (...keys: (keyof Client)[]) => keys.some((k) => isFilled(client[k]));

  return (
    <div className="space-y-3">
      <Section title="Basic details" open>
        {text("name", "Full name", { required: true })}
        {text("first_name", "First name")}
        {text("last_name", "Last name")}
        {withSure("nationality", "Nationality")}
        {withSure("country", "Country of residence")}
        {text("language", "Preferred language")}
        <Field label="Date of birth" name="birth_date" type="date" defaultValue={client.birth_date} disabled={lock("birth_date")} />
        <Field label="Age" name="age" type="number" inputMode="numeric" min={0} max={120} defaultValue={client.age} disabled={lock("age")} hint="If the date of birth isn't known." />
      </Section>

      <Section title="Contact and social media" open>
        {withSure("phone", "Phone", { type: "tel", inputMode: "tel", placeholder: "+1 555 000 0000" })}
        {withSure("whatsapp", "WhatsApp", { type: "tel", inputMode: "tel", placeholder: "If different from the phone" })}
        {withSure("email", "Email", { type: "email", inputMode: "email" })}
        {withSure("instagram", "Instagram", { placeholder: "@username" })}
        {text("other_socials", "Other social media", { placeholder: "TikTok @name, Facebook…", className: "sm:col-span-2" })}
      </Section>

      <Section title="Where they came from" open={has("source") || client.channels.length > 0}>
        {text("source", "Original source", { list: "customer-sources", hint: "How they first reached us. Never overwritten later." })}
        <Datalist id="customer-sources" options={SOURCE_SUGGESTIONS} />
        <fieldset className="sm:col-span-2">
          <legend className="block text-xs font-semibold uppercase tracking-wider text-ink-soft">Also reached us through</legend>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
            {channels.map((c) => (
              <label key={c} className="flex min-h-9 items-center gap-2 text-sm text-ink">
                <input type="checkbox" name="channels" value={c} defaultChecked={client.channels.includes(c)} disabled={mode === "locked"} className="size-4" />
                {c}
              </label>
            ))}
          </div>
        </fieldset>
      </Section>

      <Section title="Travel" open={has("travel_dates", "arrival_info", "departure_info", "travelers", "destinations", "interests")}>
        {withSure("travel_dates", "Travel dates", { placeholder: "September, 10 days" })}
        <Field label="Number of travelers" name="travelers" type="number" inputMode="numeric" min={1} max={500} defaultValue={client.travelers} disabled={lock("travelers")} />
        {text("arrival_info", "Arrival", { placeholder: "Date, flight, airport" })}
        {text("departure_info", "Departure", { placeholder: "Date, flight, airport" })}
        {text("destinations", "Destinations of interest", { className: "sm:col-span-2" })}
        {text("interests", "Interests", { className: "sm:col-span-2" })}
      </Section>

      <Section title="Preferences and requests" open={has("preferences", "special_requests", "notes")}>
        {area("preferences", "Preferences", "What they like: pace, food, photo style, anything that makes the trip theirs.")}
        {area("special_requests", "Special requests", "Anything the crew must know: mobility, allergies, children, occasions.")}
        {area("notes", "Important notes")}
      </Section>
    </div>
  );
}
