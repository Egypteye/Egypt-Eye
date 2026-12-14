import { Field, TextArea, inputClass } from "@/components/ui";
import { ITINERARY_LABELS, ITINERARY_STATUSES, LEAD_PLATFORMS } from "@/lib/options";
import type { Lead } from "@/lib/types";

const labelClass = "block text-xs font-semibold uppercase tracking-wider text-ink-soft";

/** The follow-up record's fields, shared by "add" and "edit". Mirrors the paper list's columns. */
export function LeadFields({ lead, today, disabled }: { lead?: Partial<Lead>; today: string; disabled?: boolean }) {
  // A platform saved earlier but no longer on the list must not vanish from the form.
  const platforms: string[] = [...LEAD_PLATFORMS];
  if (lead?.platform && !platforms.includes(lead.platform)) platforms.push(lead.platform);

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Name" name="name" required defaultValue={lead?.name} disabled={disabled} autoComplete="off" />
      <Field
        label="Phone / WhatsApp"
        name="phone"
        type="tel"
        inputMode="tel"
        defaultValue={lead?.phone}
        disabled={disabled}
        placeholder="+216 …"
        hint="With the country code."
      />
      <Field label="Email" name="email" type="email" inputMode="email" defaultValue={lead?.email} disabled={disabled} />
      <Field label="Country" name="country" defaultValue={lead?.country} disabled={disabled} />
      <Field
        label="Instagram"
        name="instagram"
        defaultValue={lead?.instagram}
        disabled={disabled}
        placeholder="@username"
        autoComplete="off"
        hint="Helps spot a customer who has asked before."
      />
      <div className="hidden sm:block" />

      <label className="block">
        <span className={labelClass}>
          Where did they contact us?<span className="text-terracotta"> *</span>
        </span>
        <select name="platform" required defaultValue={lead?.platform ?? ""} disabled={disabled} className={inputClass}>
          <option value="" disabled>
            Choose…
          </option>
          {platforms.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
      </label>
      <Field label="Date of request" name="request_date" type="date" required defaultValue={lead?.request_date ?? today} max={today} disabled={disabled} />

      <TextArea
        label="Interested in"
        name="interested_in"
        rows={2}
        defaultValue={lead?.interested_in}
        disabled={disabled}
        className="sm:col-span-2"
        placeholder="Giza, Cairo, Luxor, Aswan…"
      />
      <Field label="Passengers" name="pax" type="number" inputMode="numeric" min={1} step={1} defaultValue={lead?.pax} disabled={disabled} />
      <Field
        label="Travel dates / length"
        name="travel_timing"
        defaultValue={lead?.travel_timing}
        disabled={disabled}
        placeholder="September, 10 days"
        autoComplete="off"
      />

      <label className="block">
        <span className={labelClass}>Itinerary</span>
        <select name="itinerary_status" defaultValue={lead?.itinerary_status ?? "not_sent"} disabled={disabled} className={inputClass}>
          {ITINERARY_STATUSES.map((s) => (
            <option key={s} value={s}>
              {ITINERARY_LABELS[s]}
            </option>
          ))}
        </select>
      </label>
      <div className="hidden sm:block" />

      <Field label="Activity" name="activity" defaultValue={lead?.activity} disabled={disabled} autoComplete="off" placeholder="Camel ride, sunrise shoot…" />
      <Field label="Travel date" name="travel_date" type="date" defaultValue={lead?.travel_date} disabled={disabled} />
      <TextArea label="Destinations" name="destinations" rows={2} defaultValue={lead?.destinations} disabled={disabled} className="sm:col-span-2" />
      <TextArea label="Customer requests" name="customer_requests" rows={2} defaultValue={lead?.customer_requests} disabled={disabled} className="sm:col-span-2" />

      <TextArea label="Notes" name="notes" defaultValue={lead?.notes} disabled={disabled} className="sm:col-span-2" />
    </div>
  );
}
