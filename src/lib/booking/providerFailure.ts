/**
 * Telling an abandoned checkout apart from a refused payment.
 *
 * =========================================================================
 * WHAT THIS FIXES, AND WHAT IT COST TO NOT HAVE IT
 * =========================================================================
 * On 3 December 2026 the owner asked why the website was getting fewer
 * requests than before. public.payment_attempts said 18 of 28 attempts had
 * `status = 'failed'` — a 64% payment failure rate, which would be an
 * emergency. It was not true.
 *
 * Every one of those 18 rows carried PayPal's own words:
 *
 *   RESOURCE_NOT_FOUND — The specified resource does not exist.
 *   — INVALID_RESOURCE_ID — Specified resource ID does not exist.
 *
 * and the numbers around them said what had really happened. The 10 captured
 * attempts went from created to paid in an average of 144 seconds. The 18
 * "failed" ones took an average of 36,462 seconds — ten hours — and not one
 * of them had `approved_at` set or a capture id. Ten hours is the gap between
 * a customer opening the PayPal dialog and the 04:00 reconcile cron asking
 * PayPal what became of the order.
 *
 * So the sequence was: the customer opened the dialog, never approved,
 * closed the tab. PayPal discarded the unapproved order. Hours later the
 * sweep asked about it, PayPal truthfully said it does not exist, and
 * settleAttempt() filed that answer under `reason: "rejected"` — which writes
 * `status = 'failed'`.
 *
 * Nobody was charged wrongly and no money was lost. What was lost is the
 * ability to tell two completely different problems apart:
 *
 *   a 64% PAYMENT FAILURE rate     → the checkout is broken, fix it today
 *   a 64% CHECKOUT ABANDONMENT rate → the price, the deposit terms or the
 *                                     dialog are losing people, which is a
 *                                     conversion problem with a different fix
 *
 * The second one is the real number. It was unreadable because the first one
 * was written over it.
 *
 * =========================================================================
 * WHY THIS IS A SEPARATE, PURE MODULE
 * =========================================================================
 * CLAUDE.md §6: paypalProvider.ts and attempts.ts both reach for
 * `server-only`, so a classification left inside either cannot be executed by
 * a check script — and a rule about which payments count as failures is
 * exactly the kind that must be provable rather than reread. The strings
 * below are the real messages from production, so the check script asserts
 * against what PayPal actually sent.
 */

/**
 * True when PayPal is saying the order no longer exists.
 *
 * Matched on PayPal's own error names rather than on prose, because the
 * human-readable sentence is theirs to reword and the names are part of their
 * published API. Both names are checked: v2 returns RESOURCE_NOT_FOUND as the
 * top-level `name` and INVALID_RESOURCE_ID as the issue inside `details`, and
 * which of the two reaches us depends on how the message was assembled.
 *
 * Deliberately narrow. It must NOT match a decline, a compliance refusal or a
 * mismatch: those are real outcomes that a person needs to see, and calling
 * one of them "abandoned" would hide a payment problem instead of revealing
 * one. scripts/check-booking-abandonment.mts asserts each of those stays out.
 */
export function orderIsGone(message: string | null | undefined): boolean {
  if (!message) return false;
  return /\bRESOURCE_NOT_FOUND\b|\bINVALID_RESOURCE_ID\b/i.test(message);
}

/**
 * What to record for an attempt whose order PayPal can no longer find.
 *
 * `expired` already exists in the attempt vocabulary (attemptStates.ts) and
 * the reconcile sweep already writes it for the two neighbouring cases — "no
 * PayPal order was ever created" and "never completed". This is the third
 * member of that family, so it needs no new state, no migration and no change
 * to what counts as terminal.
 *
 * The sentence is written for the owner reading /admin, not for a log: it has
 * to say both what happened and that no money was involved, because the row
 * it replaces spent six weeks implying the opposite.
 */
export const ABANDONED_REASON =
  "the customer never approved it at PayPal, so the order lapsed and no payment was taken";

/**
 * Whether an attempt had been approved by the customer before it was settled.
 *
 * The guard on calling something abandoned. If `approved_at` is set then the
 * customer DID approve and a missing order afterwards is a genuine anomaly
 * worth a person's attention — not an abandonment, and it must keep its
 * `failed` status so that it is still visible.
 */
export function wasNeverApproved(approvedAt: string | null | undefined): boolean {
  return !approvedAt;
}
