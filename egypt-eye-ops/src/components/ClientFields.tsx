import { Datalist, Field, TextArea } from "@/components/ui";
import { SOURCE_SUGGESTIONS } from "@/lib/options";
import type { Client } from "@/lib/types";

/** The client form fields, shared by "add" and "edit". */
export function ClientFields({ client, disabled }: { client?: Client; disabled?: boolean }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Name" name="name" required defaultValue={client?.name} disabled={disabled} autoComplete="off" />
      <Field
        label="Phone / WhatsApp"
        name="phone"
        type="tel"
        inputMode="tel"
        defaultValue={client?.phone}
        disabled={disabled}
        placeholder="+1 555 000 0000"
        hint="Include the country code. This is what the crew calls."
      />
      <Field label="Email" name="email" type="email" inputMode="email" defaultValue={client?.email} disabled={disabled} />
      <Field label="Country" name="country" defaultValue={client?.country} disabled={disabled} />
      <Field
        label="How they found us"
        name="source"
        list="client-sources"
        defaultValue={client?.source}
        disabled={disabled}
        autoComplete="off"
      />
      <Datalist id="client-sources" options={SOURCE_SUGGESTIONS} />
      <div className="hidden sm:block" />
      <TextArea label="Preferences" name="preferences" defaultValue={client?.preferences} disabled={disabled} className="sm:col-span-2" hint="What they like: pace, food, photo style, anything that makes the trip theirs." />
      <TextArea label="Special requests" name="special_requests" defaultValue={client?.special_requests} disabled={disabled} className="sm:col-span-2" hint="Anything the crew must know on the day: mobility, allergies, children, occasions." />
      <TextArea label="Notes" name="notes" defaultValue={client?.notes} disabled={disabled} className="sm:col-span-2" />
    </div>
  );
}
