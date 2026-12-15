import { addQuoteAction } from "@/app/(app)/followups/quote-actions";
import { Card, Empty, Field, buttonClass } from "@/components/ui";
import type { Quote } from "@/lib/costs";
import { formatStamp } from "@/lib/history";
import { formatUsd } from "@/lib/money";

/**
 * The prices offered on this inquiry, newest last. Each is a new version: an earlier quote is never changed or
 * removed. The booking's own total remains the agreed price.
 */
export function QuotesCard({ leadId, quotes, canAdd, returnTo }: { leadId: string; quotes: Quote[]; canAdd: boolean; returnTo: string }) {
  return (
    <Card title={`Quotes (${quotes.length})`}>
      {quotes.length === 0 ? (
        <Empty>No price quoted yet.</Empty>
      ) : (
        <ol className="space-y-2" data-testid="quote-list">
          {quotes.map((q) => (
            <li key={q.id} data-testid="quote" data-version={q.version} className="rounded-lg border border-black/10 px-3 py-2">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-gold-dark">Quote {q.version}</span>
                <span className="tabular font-semibold text-ink">{formatUsd(q.amount_cents)}</span>
              </div>
              {q.note ? <p className="mt-1 text-sm text-ink">{q.note}</p> : null}
              <p className="mt-1 text-xs text-ink-soft">
                by {q.created_by_name ?? "not recorded"}, {formatStamp(q.created_at)}
              </p>
            </li>
          ))}
        </ol>
      )}
      {canAdd ? (
        <form action={addQuoteAction.bind(null, leadId)} className="mt-3 space-y-3 border-t border-black/5 pt-3" data-testid="add-quote-form">
          <input type="hidden" name="returnTo" value={returnTo} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Quoted price (USD)" name="amount" inputMode="decimal" required placeholder="1250" autoComplete="off" />
            <Field label="Note (optional)" name="note" maxLength={1000} autoComplete="off" />
          </div>
          <button type="submit" className={buttonClass}>
            Save quote
          </button>
        </form>
      ) : null}
    </Card>
  );
}
