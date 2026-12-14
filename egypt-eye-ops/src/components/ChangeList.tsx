import Link from "next/link";
import { describeChange, formatStamp, type ChangeRow, type RecentChange } from "@/lib/history";
import { ROLE_LABELS, isRole } from "@/lib/roles";

function who(c: Pick<ChangeRow, "by_name" | "by_role">): string {
  const role = c.by_role && isRole(c.by_role) ? ROLE_LABELS[c.by_role] : null;
  if (c.by_name && role) return `${c.by_name} (${role})`;
  return c.by_name ?? role ?? "the system";
}

/** The add-only history of one record: what changed, who did it and when (Cairo time). */
export function ChangeList({ changes, testId }: { changes: ChangeRow[]; testId?: string }) {
  if (changes.length === 0) return <p className="text-sm text-ink-soft">No changes recorded yet. Earlier edits were made before history was kept.</p>;
  return (
    <ol className="space-y-2" data-testid={testId}>
      {changes.map((c) => (
        <li key={c.id} className="rounded-lg border border-black/10 px-3 py-2" data-testid="change-row">
          <p className="text-sm text-ink">{describeChange(c)}</p>
          <p className="mt-0.5 text-xs text-ink-soft">
            {formatStamp(c.created_at)} · by {who(c)}
          </p>
        </li>
      ))}
    </ol>
  );
}

/** Recent changes across bookings, each linking to its booking (Operations panel). */
export function RecentChangeList({ changes }: { changes: RecentChange[] }) {
  return (
    <ol className="space-y-2" data-testid="recent-changes">
      {changes.map((c) => (
        <li key={c.id} className="rounded-lg border border-black/10 px-3 py-2" data-testid="recent-change-row">
          <p className="text-sm text-ink">
            {c.ref ? (
              <Link href={`/bookings/${c.ref}`} className="font-bold text-gold-dark underline">
                {c.ref}
              </Link>
            ) : null}
            {c.customer_name ? <span className="font-semibold"> · {c.customer_name}</span> : null}
            {": "}
            {describeChange(c)}
          </p>
          <p className="mt-0.5 text-xs text-ink-soft">
            {formatStamp(c.created_at)} · by {who(c)}
          </p>
        </li>
      ))}
    </ol>
  );
}
