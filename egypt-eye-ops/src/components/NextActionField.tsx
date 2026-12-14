import { inputClass } from "@/components/ui";
import { NEXT_ACTION_MAX, NEXT_ACTION_SUGGESTIONS } from "@/lib/options";

/**
 * "What do we do next?" Optional, free text. The suggestions are typing aids
 * only (a native list, no script): anything can be typed instead, and leaving
 * it empty is fine.
 */
export function NextActionField({ defaultValue, id = "next-action-suggestions" }: { defaultValue?: string | null; id?: string }) {
  return (
    <label className="block">
      <span className="block text-xs font-semibold uppercase tracking-wider text-ink-soft">Next action</span>
      <input
        name="next_action"
        list={id}
        defaultValue={defaultValue ?? ""}
        maxLength={NEXT_ACTION_MAX}
        autoComplete="off"
        placeholder="e.g. Send quotation (optional)"
        className={inputClass}
      />
      <datalist id={id}>
        {NEXT_ACTION_SUGGESTIONS.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
      <span className="mt-1 block text-xs text-ink-soft">Optional. Pick a suggestion or type your own.</span>
    </label>
  );
}
