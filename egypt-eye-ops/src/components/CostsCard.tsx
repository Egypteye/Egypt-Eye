import { addCostAction, voidCostAction } from "@/app/(app)/bookings/cost-actions";
import { Card, Empty, Field, ReadOnlyNote, buttonClass, buttonDangerClass, inputClass } from "@/components/ui";
import { COST_KINDS, COST_KIND_LABELS, profitFor, sortCostLines, summarizeCosts, type CostKind, type CostLine } from "@/lib/costs";
import { formatStamp } from "@/lib/history";
import type { DayItem, Supplier } from "@/lib/itinerary";
import { formatUsd } from "@/lib/money";
import { canReadCostKind, canSeeProfit, canWriteCost, type Role } from "@/lib/roles";

/**
 * What the booking costs us, one line each, and (for Admin and the Inspector only) what is left of the price.
 * Reservations sees and enters estimates, Operations sees and enters actual costs, Admin both, the Inspector reads
 * all. A line is never edited: it is voided with a reason and a corrected line is added. Which lines arrive here
 * is decided by the database; this component only decides what to offer.
 */
export function CostsCard({
  bookingRef,
  role,
  lines,
  sellingCents,
  suppliers,
  items,
  returnTo,
}: {
  bookingRef: string;
  role: Role;
  lines: CostLine[];
  sellingCents: number;
  suppliers: Supplier[];
  items: DayItem[];
  returnTo: string;
}) {
  const summary = summarizeCosts(lines);
  const profit = profitFor(sellingCents, summary);
  const showProfit = canSeeProfit(role);
  const writable = COST_KINDS.filter((k) => canWriteCost(role, k));
  const supplierName = new Map(suppliers.map((s) => [s.id, s.name]));
  const itemTitle = new Map(items.map((i) => [i.id, i.title]));
  const sorted = sortCostLines(lines);
  const kindsShown = COST_KINDS.filter((k) => canReadCostKind(role, k));

  return (
    <Card title={showProfit ? "Costs and profit" : "Costs"}>
      <div data-testid="cost-summary" className="space-y-1 text-sm">
        {kindsShown.map((k) => {
          const total = k === "estimate" ? summary.estimateCents : summary.actualCents;
          return (
            <p key={k} data-testid={`cost-total-${k}`}>
              {COST_KIND_LABELS[k]} costs: <strong className="tabular">{total === null ? "none entered" : formatUsd(total)}</strong>
            </p>
          );
        })}
        {showProfit ? (
          <div data-testid="profit" data-missing={profit.missing ?? ""} className="mt-2 rounded-lg bg-black/5 px-3 py-2">
            {profit.profitCents !== null ? (
              <p>
                Selling price <strong className="tabular">{formatUsd(sellingCents)}</strong> − {profit.basis === "actual" ? "actual" : "estimated"} cost{" "}
                <strong className="tabular">{formatUsd(summary.costCents ?? 0)}</strong> = profit{" "}
                <strong className={`tabular ${profit.profitCents < 0 ? "text-terracotta" : ""}`}>{formatUsd(profit.profitCents)}</strong>
                {profit.marginPercent !== null ? <span className="text-ink-soft"> ({profit.marginPercent}%)</span> : null}
                {profit.basis === "estimate" ? <span className="block text-xs text-ink-soft">Based on estimates: no actual cost has been entered yet.</span> : null}
              </p>
            ) : profit.missing === "no-cost" ? (
              <p className="text-ink-soft">No cost entered yet, so profit is not known.</p>
            ) : (
              <p className="text-ink-soft">No agreed selling price yet, so profit is not known.</p>
            )}
          </div>
        ) : null}
      </div>

      <h4 className="mt-4 text-xs font-semibold uppercase tracking-wider text-ink-soft">Cost lines ({lines.length})</h4>
      {sorted.length === 0 ? (
        <Empty>No cost lines yet.</Empty>
      ) : (
        <ul className="mt-2 space-y-2" data-testid="cost-lines">
          {sorted.map((l) => {
            const voided = l.status === "void";
            return (
              <li key={l.id} data-testid="cost-line" data-kind={l.kind} data-status={l.status} className="rounded-lg border border-black/10 bg-white px-3 py-2">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className={`font-semibold text-ink ${voided ? "line-through opacity-60" : ""}`}>{l.label}</span>
                  <span className={`tabular font-semibold text-ink ${voided ? "line-through opacity-60" : ""}`}>{formatUsd(l.amount_cents)}</span>
                </div>
                <p className="mt-1 text-xs text-ink-soft">
                  <span className="rounded bg-black/5 px-1.5 py-0.5 font-semibold text-ink">{COST_KIND_LABELS[l.kind]}</span>
                  {l.supplier_id && supplierName.get(l.supplier_id) ? ` · ${supplierName.get(l.supplier_id)}` : ""}
                  {l.day_item_id && itemTitle.get(l.day_item_id) ? ` · for ${itemTitle.get(l.day_item_id)}` : ""}
                  {` · by ${l.created_by_name ?? "not recorded"}, ${formatStamp(l.created_at)}`}
                </p>
                {l.notes ? <p className="mt-1 text-sm text-ink">{l.notes}</p> : null}
                {voided ? (
                  <p className="mt-1 text-xs font-semibold text-terracotta">
                    Voided: {l.void_reason} ({formatStamp(l.voided_at)})
                  </p>
                ) : canWriteCost(role, l.kind) ? (
                  <details className="mt-1">
                    <summary className="cursor-pointer text-xs font-semibold text-gold-dark">Void this line</summary>
                    <form action={voidCostAction.bind(null, bookingRef, l.id)} className="mt-2 space-y-2" data-testid="void-cost-form">
                      <input type="hidden" name="returnTo" value={returnTo} />
                      <Field label="Why is it being voided?" name="reason" required maxLength={500} autoComplete="off" />
                      <button type="submit" className={buttonDangerClass}>
                        Void
                      </button>
                    </form>
                  </details>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {writable.length > 0 ? (
        <form action={addCostAction.bind(null, bookingRef)} className="mt-4 space-y-3 border-t border-black/5 pt-3" data-testid="add-cost-form">
          <input type="hidden" name="returnTo" value={returnTo} />
          <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-soft">Add a cost line</h4>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="block text-xs font-semibold uppercase tracking-wider text-ink-soft">Kind</span>
              <select name="kind" defaultValue={writable[0]} className={inputClass}>
                {writable.map((k: CostKind) => (
                  <option key={k} value={k}>
                    {k === "estimate" ? "Estimate (expected)" : "Actual (really paid)"}
                  </option>
                ))}
              </select>
            </label>
            <Field label="Amount (USD)" name="amount" inputMode="decimal" required placeholder="250" autoComplete="off" />
            <Field label="What it is for" name="label" required maxLength={200} autoComplete="off" className="sm:col-span-2" />
            <label className="block">
              <span className="block text-xs font-semibold uppercase tracking-wider text-ink-soft">Supplier (optional)</span>
              <select name="supplier_id" defaultValue="" className={inputClass}>
                <option value="">Not set</option>
                {suppliers
                  .filter((s) => s.active)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
              </select>
            </label>
            <label className="block">
              <span className="block text-xs font-semibold uppercase tracking-wider text-ink-soft">Activity (optional)</span>
              <select name="day_item_id" defaultValue="" className={inputClass}>
                <option value="">Not set</option>
                {items.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.title}
                  </option>
                ))}
              </select>
            </label>
            <Field label="Note (optional)" name="notes" maxLength={1000} autoComplete="off" className="sm:col-span-2" />
          </div>
          <button type="submit" className={buttonClass}>
            Add cost line
          </button>
        </form>
      ) : (
        <div className="mt-3">
          <ReadOnlyNote>You can read these costs but not change them.</ReadOnlyNote>
        </div>
      )}
    </Card>
  );
}
