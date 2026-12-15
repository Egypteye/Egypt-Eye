// What a booking costs us, and what is left of the price. Pure functions over the
// cost lines a person is allowed to see; the database decides which lines that is.
//
// Rules (agreed in the proposal, section 5.3):
//   * Only ACTIVE lines count. A voided line stays on file but is not in any total.
//   * Cost = the actual lines if there are any, otherwise the estimate lines.
//     The total always says which one it is, so an estimate is never mistaken for a payment.
//   * No lines is "no cost entered", NEVER zero. Missing data is not treated as zero.
//   * Profit is selling price minus cost, worked out when shown, never stored. It exists
//     only when there is a cost AND an agreed price (a price of zero means "not agreed yet").
//   * One currency throughout (USD). Nothing here converts money; until the currencies are
//     decided, adding two currencies together is impossible rather than guessed.

export const COST_KINDS = ["estimate", "actual"] as const;
export type CostKind = (typeof COST_KINDS)[number];
export const COST_KIND_LABELS: Record<CostKind, string> = { estimate: "Estimate", actual: "Actual" };

export function isCostKind(value: unknown): value is CostKind {
  return typeof value === "string" && (COST_KINDS as readonly string[]).includes(value);
}

export type CostLine = {
  id: string;
  booking_id: string;
  kind: CostKind;
  label: string;
  amount_cents: number;
  supplier_id: string | null;
  day_item_id: string | null;
  notes: string | null;
  status: "active" | "void";
  void_reason: string | null;
  voided_by: string | null;
  voided_at: string | null;
  created_by: string | null;
  created_by_name: string | null;
  created_at: string;
};

export type CostSummary = {
  /** The total of active estimate lines, or null when there are none. */
  estimateCents: number | null;
  /** The total of active actual lines, or null when there are none. */
  actualCents: number | null;
  /** Which total is "the cost": actual wins when it exists. null = nothing entered. */
  basis: CostKind | null;
  costCents: number | null;
};

export function summarizeCosts(lines: readonly Pick<CostLine, "kind" | "amount_cents" | "status">[]): CostSummary {
  let estimate: number | null = null;
  let actual: number | null = null;
  for (const l of lines) {
    if (l.status !== "active") continue;
    if (l.kind === "estimate") estimate = (estimate ?? 0) + l.amount_cents;
    else if (l.kind === "actual") actual = (actual ?? 0) + l.amount_cents;
  }
  const basis: CostKind | null = actual !== null ? "actual" : estimate !== null ? "estimate" : null;
  return { estimateCents: estimate, actualCents: actual, basis, costCents: basis === "actual" ? actual : basis === "estimate" ? estimate : null };
}

export type Profit = {
  /** Selling price minus cost; null when either is missing. */
  profitCents: number | null;
  /** Profit as a whole percent of the selling price; null unless there is a price and a cost. */
  marginPercent: number | null;
  basis: CostKind | null;
  /** Why there is no profit figure, in words for the screen; null when there is one. */
  missing: "no-cost" | "no-price" | null;
};

export function profitFor(sellingCents: number, summary: CostSummary): Profit {
  if (summary.costCents === null) return { profitCents: null, marginPercent: null, basis: null, missing: "no-cost" };
  if (!(sellingCents > 0)) return { profitCents: null, marginPercent: null, basis: summary.basis, missing: "no-price" };
  const profit = sellingCents - summary.costCents;
  return { profitCents: profit, marginPercent: Math.round((profit / sellingCents) * 100), basis: summary.basis, missing: null };
}

/** Active lines first (newest last), voided ones after, so the live picture reads first. */
export function sortCostLines<T extends Pick<CostLine, "status" | "created_at">>(lines: readonly T[]): T[] {
  return [...lines].sort((a, b) => {
    if (a.status !== b.status) return a.status === "active" ? -1 : 1;
    return a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0;
  });
}

// ---- Quotes ---------------------------------------------------------------

export type Quote = {
  id: string;
  lead_id: string;
  version: number;
  amount_cents: number;
  note: string | null;
  created_by_name: string | null;
  created_at: string;
};

/** The latest quote (highest version), or null when none was given. */
export function latestQuote<T extends Pick<Quote, "version">>(quotes: readonly T[]): T | null {
  let best: T | null = null;
  for (const q of quotes) if (!best || q.version > best.version) best = q;
  return best;
}

/** Agreed price minus the latest quote: negative means the customer got a lower price. null with no quote or no agreed price. */
export function quoteGap(quotes: readonly Pick<Quote, "version" | "amount_cents">[], agreedCents: number): number | null {
  const q = latestQuote(quotes);
  if (!q || !(agreedCents > 0)) return null;
  return agreedCents - q.amount_cents;
}
