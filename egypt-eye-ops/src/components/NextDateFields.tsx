import { Field, inputClass } from "@/components/ui";
import { NEXT_PRESET_DAYS } from "@/lib/dates";

const PRESET_LABELS: Record<number, string> = {
  1: "Tomorrow",
  2: "In 2 days",
  3: "In 3 days",
  7: "In 1 week",
  14: "In 2 weeks",
  30: "In 1 month",
};

/**
 * "When do we follow up next?" as one quick choice, or a date. Works without
 * any script: the server reads the choice, and only looks at the date when
 * "Pick a date" is the choice.
 */
export function NextDateFields({ today, label = "Next follow-up", defaults, optional }: { today: string; label?: string; defaults?: { preset?: string; date?: string }; optional?: boolean }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="block">
        <span className="block text-xs font-semibold uppercase tracking-wider text-ink-soft">
          {label}
          {optional ? null : <span className="text-terracotta"> *</span>}
        </span>
        <select name="next_preset" required={!optional} defaultValue={defaults?.preset ?? ""} className={inputClass}>
          {optional ? (
            <option value="">No next follow-up (needed unless ready or not interested)</option>
          ) : (
            <option value="" disabled>
              Choose…
            </option>
          )}
          {NEXT_PRESET_DAYS.map((d) => (
            <option key={d} value={String(d)}>
              {PRESET_LABELS[d]}
            </option>
          ))}
          <option value="date">Pick a date…</option>
        </select>
      </label>
      <Field label="Date" name="next_date" type="date" min={today} defaultValue={defaults?.date} hint="Only used when you choose “Pick a date”." />
    </div>
  );
}
