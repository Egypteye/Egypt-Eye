import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Card, Empty, Flash, PageHeader, TextArea, buttonClass, buttonQuietClass } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { formatStamp } from "@/lib/history";
import { linkLabel, messagePeople, myMessages } from "@/lib/message-queries";
import {
  MAX_BODY,
  canLinkBetween,
  canOpenLinked,
  conversations,
  hasMessages,
  isLinkKind,
  isUnread,
  linkHref,
  preview,
  threadWith,
  type MessagePerson,
  type MessageRow,
} from "@/lib/messages";
import { isUuid } from "@/lib/queries";
import { ROLE_LABELS, isRole, type Role } from "@/lib/roles";
import { markReadAction, sendMessageAction } from "./actions";

export const metadata: Metadata = { title: "Messages" };

type Params = { ok?: string; error?: string; with?: string; kind?: string; link?: string };

const roleName = (r: string) => (isRole(r) ? ROLE_LABELS[r] : r);

/**
 * Messages. One person to one person; only the two of them can read a
 * conversation. A message may be about one booking or one inquiry, and only
 * when both people can open it. Nothing is ever edited or deleted.
 */
export default async function MessagesPage({ searchParams }: { searchParams: Promise<Params> }) {
  const { supabase, staff } = await requireStaff();
  if (!hasMessages(staff.role)) redirect("/desk");
  const { ok, error, with: withRaw, kind: kindRaw, link: linkRaw } = await searchParams;

  const [{ rows, failed }, { people, failed: peopleFailed }] = await Promise.all([myMessages(supabase), messagePeople(supabase)]);
  const byId = new Map<string, MessagePerson>(people.map((p) => [p.user_id, p]));
  const nameOf = (id: string) => byId.get(id)?.name ?? "Former team member";

  const chosen = withRaw && isUuid(withRaw) && byId.has(withRaw) ? withRaw : null;
  const partner = chosen ? byId.get(chosen)! : null;

  // A record the sender wants to message someone about (opened from a booking or an inquiry).
  const wantKind = isLinkKind(kindRaw) ? kindRaw : null;
  const wantId = linkRaw && isUuid(linkRaw) ? linkRaw : null;
  const wantLabel = wantKind && wantId ? await linkLabel(supabase, wantKind, wantId) : null;
  const linking = wantKind && wantId && wantLabel ? { kind: wantKind, id: wantId, label: wantLabel } : null;

  const convos = conversations(rows, staff.userId);
  const unreadTotal = rows.filter((m) => isUnread(m, staff.userId)).length;
  const thread = chosen ? threadWith(rows, staff.userId, chosen) : [];
  const threadUnread = thread.filter((m) => isUnread(m, staff.userId)).length;

  return (
    <>
      <PageHeader title="Messages" subtitle="Write to one person at a time. Only the two of you can read a conversation.">
        <Link href="/desk" className="text-sm font-semibold text-gold-dark underline">Back to My Desk</Link>
      </PageHeader>
      <Flash error={error} ok={ok} />
      {failed || peopleFailed ? (
        <p data-testid="messages-failed" className="mb-4 rounded-lg border border-terracotta/40 bg-terracotta/10 px-3 py-2 text-sm text-terracotta">
          Messages could not be loaded just now. This list may be incomplete. Reload to try again.
        </p>
      ) : null}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-6 [&>*]:min-w-0">
        {chosen && partner ? (
          <Card
            title={`${partner.name} · ${roleName(partner.role)}`}
            className="md:col-span-6"
            action={<Link href="/messages" className="text-sm font-semibold text-gold-dark underline">All conversations</Link>}
          >
            {thread.length === 0 ? <Empty>No messages yet. Write the first one below.</Empty> : (
              <ul data-testid="thread" className="space-y-2">
                {thread.map((m) => <Bubble key={m.id} m={m} me={staff.userId} role={staff.role} />)}
              </ul>
            )}
            {threadUnread > 0 ? (
              <form action={markReadAction} className="mt-3">
                <input type="hidden" name="from" value={chosen} />
                <input type="hidden" name="return_to" value={`/messages?with=${chosen}`} />
                <button type="submit" data-testid="mark-read" className={buttonQuietClass}>Mark {threadUnread} as read</button>
              </form>
            ) : null}
            <form action={sendMessageAction} data-testid="compose" className="mt-4 space-y-3 border-t border-black/5 pt-4">
              <input type="hidden" name="to" value={chosen} />
              {linking && canLinkBetween(staff.role, partner.role as Role, linking.kind) ? (
                <>
                  <input type="hidden" name="link_kind" value={linking.kind} />
                  <input type="hidden" name="link_id" value={linking.id} />
                  <p data-testid="compose-link" className="rounded-lg bg-sand-dim px-3 py-2 text-sm text-ink">About: <span className="font-semibold">{linking.label}</span></p>
                </>
              ) : linking ? (
                <p data-testid="compose-nolink" className="rounded-lg border border-gold/40 bg-gold/10 px-3 py-2 text-sm text-ink">
                  {partner.name} cannot open {linking.label}, so this message will go without the link.
                </p>
              ) : null}
              <TextArea label="Message" name="body" rows={3} hint={`${MAX_BODY} characters at most.`} />
              <button type="submit" className={buttonClass}>Send</button>
            </form>
          </Card>
        ) : (
          <>
            {linking ? (
              <Card title={`Who should get a message about ${linking.label}?`} className="md:col-span-6">
                <ul data-testid="link-people" className="flex flex-wrap gap-2">
                  {people.filter((p) => canLinkBetween(staff.role, p.role as Role, linking.kind)).map((p) => (
                    <li key={p.user_id}>
                      <Link
                        href={`/messages?with=${p.user_id}&kind=${linking.kind}&link=${linking.id}`}
                        className="inline-block rounded-full border border-black/10 bg-sand-dim px-3 py-1.5 text-sm font-semibold text-ink hover:border-gold-dark"
                      >
                        {p.name}
                      </Link>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-[11px] text-ink-soft">Only people who can open this record are listed.</p>
              </Card>
            ) : null}
            <Card title={`Conversations${unreadTotal > 0 ? ` (${unreadTotal} unread)` : ""}`} className="md:col-span-4">
              {convos.length === 0 ? <Empty>No messages yet. Pick someone on the right to start.</Empty> : (
                <ul data-testid="conversations" className="divide-y divide-black/5">
                  {convos.map((c) => (
                    <li key={c.with} data-testid={`conversation-${c.with}`} data-unread={c.unread}>
                      <Link href={`/messages?with=${c.with}`} className="block py-2.5">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="font-semibold text-ink">{nameOf(c.with)}</span>
                          <span className="text-[11px] text-ink-soft">{formatStamp(c.last.created_at)}</span>
                        </span>
                        <span className="flex items-baseline justify-between gap-2 text-sm text-ink-soft">
                          <span className="truncate">{c.last.sender_id === staff.userId ? "You: " : ""}{preview(c.last.body)}</span>
                          {c.unread > 0 ? <span data-testid="unread-badge" className="rounded-full bg-terracotta px-2 py-0.5 text-[11px] font-bold text-white">{c.unread}</span> : null}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card title="Team" className="md:col-span-2">
              {people.length === 0 ? <Empty>No one to message yet.</Empty> : (
                <ul data-testid="people" className="space-y-1.5">
                  {people.map((p) => (
                    <li key={p.user_id}>
                      <Link href={`/messages?with=${p.user_id}`} className="block rounded-lg px-2 py-1.5 hover:bg-sand-dim">
                        <span className="font-semibold text-ink">{p.name}</span>
                        <span className="block text-[11px] text-ink-soft">{p.job_title ?? roleName(p.role)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </>
        )}
      </div>
    </>
  );
}

function Bubble({ m, me, role }: { m: MessageRow; me: string; role: Role }) {
  const mine = m.sender_id === me;
  const unread = isUnread(m, me);
  return (
    <li
      data-testid="message"
      data-mine={mine ? "1" : "0"}
      data-unread={unread ? "1" : "0"}
      className={`max-w-[85%] rounded-xl border px-3 py-2 ${mine ? "ml-auto border-gold/30 bg-gold/10" : "border-black/10 bg-white"} ${unread ? "ring-2 ring-terracotta/40" : ""}`}
    >
      <p className="whitespace-pre-wrap break-words text-sm text-ink">{m.body}</p>
      {m.link_kind && m.link_id && m.link_label ? (
        <p className="mt-1 text-xs">
          About{" "}
          {canOpenLinked(role, m.link_kind) ? (
            <Link href={linkHref(m.link_kind, m.link_id, m.link_label)} data-testid="message-link" className="font-semibold text-gold-dark underline">{m.link_label}</Link>
          ) : (
            <span className="font-semibold text-ink">{m.link_label}</span>
          )}
        </p>
      ) : null}
      <p className="mt-1 text-[11px] text-ink-soft">
        {mine ? "You" : "Them"} · {formatStamp(m.created_at)}
        {mine ? (m.read_at ? ` · read ${formatStamp(m.read_at)}` : " · not read yet") : ""}
      </p>
    </li>
  );
}
