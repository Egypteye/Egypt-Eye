import Link from "next/link";
import { Card, Empty } from "@/components/ui";
import { formatStamp } from "@/lib/history";
import { conversations, preview, type MessageRow } from "@/lib/messages";

/**
 * The newest conversations and the unread count, on My Desk. Opening a
 * conversation never marks it read by itself: the person does that on purpose.
 */
export function MessagesCard({
  rows,
  names,
  me,
  failed,
}: {
  rows: MessageRow[];
  names: Map<string, string>;
  me: string;
  failed?: boolean;
}) {
  const convos = conversations(rows, me);
  const unread = convos.reduce((n, c) => n + c.unread, 0);
  const shown = convos.slice(0, 4);
  return (
    <Card
      title={`Messages${unread > 0 ? ` (${unread} unread)` : ""}`}
      className="md:col-span-6"
      action={<Link href="/messages" className="text-sm font-semibold text-gold-dark underline">Open</Link>}
    >
      <div data-testid="messages-card" data-unread={unread}>
        {failed ? (
          <p data-testid="messages-card-failed" className="mb-2 rounded-lg border border-terracotta/40 bg-terracotta/10 px-3 py-2 text-sm text-terracotta">
            Messages could not be loaded just now. Reload to try again.
          </p>
        ) : null}
        {shown.length === 0 ? <Empty>No messages yet.</Empty> : (
          <ul className="divide-y divide-black/5">
            {shown.map((c) => (
              <li key={c.with}>
                <Link href={`/messages?with=${c.with}`} className="block py-2">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="font-semibold text-ink">{names.get(c.with) ?? "Former team member"}</span>
                    <span className="text-[11px] text-ink-soft">{formatStamp(c.last.created_at)}</span>
                  </span>
                  <span className="flex items-baseline justify-between gap-2 text-sm text-ink-soft">
                    <span className="truncate">{c.last.sender_id === me ? "You: " : ""}{preview(c.last.body)}</span>
                    {c.unread > 0 ? <span className="rounded-full bg-terracotta px-2 py-0.5 text-[11px] font-bold text-white">{c.unread}</span> : null}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}
