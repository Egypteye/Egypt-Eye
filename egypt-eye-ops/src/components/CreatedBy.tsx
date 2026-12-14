import { formatStamp } from "@/lib/history";

/**
 * "Created by Rita on 14 Dec 2026, 21:05": who first entered this record and when.
 * Both values are set by the database from the signed-in account and can never
 * be typed or changed (migration 013). Records from before this was kept say
 * "not recorded" rather than guess.
 */
export function CreatedBy({ name, at, className = "" }: { name?: string | null; at?: string | null; className?: string }) {
  const who = name?.trim() ? name.trim() : "not recorded";
  return (
    <p className={`text-xs text-ink-soft ${className}`} data-testid="created-by">
      Created by <span className="font-semibold text-ink">{who}</span> · <span className="tabular">{formatStamp(at)}</span>
    </p>
  );
}
