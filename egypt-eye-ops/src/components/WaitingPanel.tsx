import { clearWaitingAction, setWaitingAction } from "@/app/(app)/waiting/actions";
import { Card, Field, SelectField, TextArea, buttonClass, buttonQuietClass } from "@/components/ui";
import { formatStamp } from "@/lib/history";
import type { MessagePerson } from "@/lib/messages";
import { MAX_NAME, MAX_NOTE, ON_KINDS, ON_KIND_LABELS, openMark, pastMarks, type RecordKind, type WaitRow } from "@/lib/waiting";

/**
 * "Waiting on" for one booking or inquiry: who it is waiting on right now, with
 * a form to change or clear it, and the earlier marks as history. Everything
 * here is a server form (no JavaScript). The database decides who may write.
 */
export function WaitingPanel({
  kind,
  recordId,
  returnTo,
  rows,
  failed,
  canWrite,
  finished = false,
  people,
  me,
}: {
  kind: RecordKind;
  recordId: string;
  returnTo: string;
  rows: WaitRow[];
  failed: boolean;
  canWrite: boolean;
  /** The record is finished (completed, cancelled, closed or booked): the history stays, the form does not. */
  finished?: boolean;
  /** Team members it can be waiting on (names only). */
  people: MessagePerson[];
  me: { userId: string; name: string | null };
}) {
  const current = openMark(rows);
  const past = pastMarks(rows);
  const nameOf = (id: string | null) => (!id ? "" : id === me.userId ? "You" : people.find((p) => p.user_id === id)?.name ?? "A teammate");
  return (
    <Card title="Waiting on" className="mb-4">
      <div data-testid="waiting-panel" data-kind={kind}>
        {failed ? <p className="mb-2 rounded-lg border border-terracotta/40 bg-terracotta/10 px-3 py-2 text-sm text-terracotta">The waiting marks could not be loaded just now.</p> : null}
        {current ? (
          <div data-testid="waiting-current" className="rounded-lg border border-gold-dark/40 bg-gold/15 px-3 py-2 text-sm">
            <p className="font-semibold text-ink">
              Waiting on <span data-testid="waiting-on">{current.on_label}</span>
            </p>
            {current.note ? <p className="mt-0.5 text-ink">{current.note}</p> : null}
            <p className="mt-0.5 text-xs text-ink-soft">
              Marked by {nameOf(current.set_by)} · {formatStamp(current.set_at)}
            </p>
            {canWrite ? (
              <form action={clearWaitingAction} className="mt-2 flex flex-wrap items-end gap-2">
                <input type="hidden" name="mark_id" value={current.id} />
                <input type="hidden" name="return_to" value={returnTo} />
                <label className="min-w-0 flex-1">
                  <span className="sr-only">What happened (optional)</span>
                  <input name="clear_note" maxLength={MAX_NOTE} placeholder="What happened (optional)" className="block w-full min-h-11 rounded-lg border border-black/20 bg-white px-3 py-2 text-base text-ink shadow-sm" />
                </label>
                <button type="submit" data-testid="waiting-clear" className={buttonQuietClass}>
                  No longer waiting
                </button>
              </form>
            ) : null}
          </div>
        ) : (
          <p data-testid="waiting-none" className="text-sm text-ink-soft">
            Not marked as waiting.
          </p>
        )}

        {canWrite ? (
          <form action={setWaitingAction} className="mt-3 grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="record_kind" value={kind} />
            <input type="hidden" name="record_id" value={recordId} />
            <input type="hidden" name="return_to" value={returnTo} />
            <SelectField label="Waiting on" name="on_kind" options={ON_KINDS.map((k) => ({ value: k, label: ON_KIND_LABELS[k] }))} defaultValue="person" />
            <SelectField
              label="Team member"
              name="on_user"
              options={[{ value: "", label: "(choose)" }, ...people.map((p) => ({ value: p.user_id, label: p.name }))]}
            />
            <Field label="Outside the team" name="label" maxLength={MAX_NAME} placeholder="Hotel, driver company, the customer…" hint="Only used for someone outside the team." />
            <TextArea label="Note (optional)" name="note" rows={2} hint={`${MAX_NOTE} characters at most.`} />
            <div className="sm:col-span-2">
              <button type="submit" data-testid="waiting-set" className={buttonClass}>
                {current ? "Replace the mark" : "Mark as waiting"}
              </button>
              {current ? <span className="ml-3 text-xs text-ink-soft">The earlier mark stays below as history.</span> : null}
            </div>
          </form>
        ) : (
          <p data-testid="waiting-readonly" className="mt-2 text-xs text-ink-soft">
            {finished ? "This record is finished, so it can no longer be marked as waiting." : "Read only: your role can see who a record is waiting on but not change it."}
          </p>
        )}

        {past.length > 0 ? (
          <details className="mt-3" data-testid="waiting-history">
            <summary className="cursor-pointer text-sm font-semibold text-gold-dark">Earlier marks ({past.length})</summary>
            <ul className="mt-2 space-y-1.5 text-sm">
              {past.map((r) => (
                <li key={r.id} data-testid="waiting-past" className="rounded-lg border border-black/10 px-3 py-1.5">
                  <span className="font-semibold text-ink">Waited on {r.on_label}</span>
                  {r.note ? <span className="text-ink"> · {r.note}</span> : null}
                  <span className="block text-xs text-ink-soft">
                    Marked by {nameOf(r.set_by)} · {formatStamp(r.set_at)}
                    {r.cleared_at ? ` · ended ${formatStamp(r.cleared_at)}${r.clear_note ? `: ${r.clear_note}` : ""}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </div>
    </Card>
  );
}
