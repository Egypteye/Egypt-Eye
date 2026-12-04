/**
 * Guards the difference between an abandoned checkout and a refused payment.
 *
 * =========================================================================
 * THE SIX WEEKS THIS IS HERE TO PREVENT REPEATING
 * =========================================================================
 * On 3 December 2026 public.payment_attempts read: 10 captured, 18 failed. A
 * 64% payment failure rate on a site taking deposits is an emergency, and it
 * was the wrong number. The 18 rows all carried the same message from PayPal:
 *
 *   RESOURCE_NOT_FOUND — The specified resource does not exist.
 *   — INVALID_RESOURCE_ID — Specified resource ID does not exist.
 *
 * and the timings gave it away. The 10 captured attempts averaged 144 seconds
 * from created to paid. The 18 "failed" averaged 36,462 seconds — ten hours —
 * with `approved_at` null and no capture id on a single one. Ten hours is the
 * distance from a customer closing the PayPal dialog to the 04:00 reconcile
 * cron asking PayPal what happened to the order. PayPal had discarded it,
 * said so correctly, and settleAttempt() filed that answer as a rejection.
 *
 * No money was mishandled. What was destroyed was the distinction between a
 * broken checkout and a losing one — the first needs an engineer today, the
 * second needs the deposit terms looked at — and for six weeks the dashboard
 * showed the wrong one.
 *
 * Four ways this regresses, each asserted below:
 *
 *   1. The classifier stops recognising PayPal's own error names.
 *   2. It starts matching a real decline, which would hide a payment problem
 *      behind the word "abandoned" — the same mistake in the other direction,
 *      and the more dangerous one.
 *   3. attempts.ts stops routing the case to `expired` and writes `failed`.
 *   4. The `approved` status leaks into the filter, so an order that vanished
 *      AFTER a customer approved it — a real anomaly about real money — gets
 *      quietly filed as an abandonment instead of being escalated.
 */
import { readFileSync } from "node:fs";
import { ABANDONED_REASON, orderIsGone, wasNeverApproved } from "../src/lib/booking/providerFailure";
import { isTerminal } from "../src/lib/booking/attemptStates";

const errors: string[] = [];
const ok = (label: string, condition: boolean) => {
  if (!condition) errors.push(label);
};
const read = (p: string) => readFileSync(p, "utf8");

// ---------------------------------------------------------------------------
// 1. The real production messages must be recognised.
//
// Copied verbatim from the failed_reason column of the live database, not
// paraphrased — a classifier tested against a tidied-up version of its input
// is a classifier tested against nothing.
const PRODUCTION_GONE =
  "RESOURCE_NOT_FOUND — The specified resource does not exist. — INVALID_RESOURCE_ID — " +
  "Specified resource ID does not exist. Please check the resource ID and try again.";

ok(
  "the exact message on all 18 mislabelled production rows is not recognised as an abandoned order",
  orderIsGone(PRODUCTION_GONE)
);
ok("RESOURCE_NOT_FOUND alone is not recognised", orderIsGone("RESOURCE_NOT_FOUND"));
ok("INVALID_RESOURCE_ID alone is not recognised", orderIsGone("some wrapper: INVALID_RESOURCE_ID"));
ok("the match is case-sensitive and should not be", orderIsGone("resource_not_found"));

// ---------------------------------------------------------------------------
// 2. Real payment problems must NOT be swallowed.
//
// These two are also verbatim from production. They are genuine refusals and
// they must keep their `failed` status: a declined card and a compliance
// block are things the owner has to be able to see.
const MUST_NOT_MATCH = [
  "UNPROCESSABLE_ENTITY — The requested action could not be performed, semantically incorrect, or failed " +
    "business validation. — INSTRUMENT_DECLINED — The instrument presented  was either declined by the " +
    "processor or bank, or it can't be used for this payment.",
  "UNPROCESSABLE_ENTITY — The requested action could not be performed, semantically incorrect, or failed " +
    "business validation. — COMPLIANCE_VIOLATION — Transaction cannot be processed due to a possible " +
    "compliance violation. To get more information about the transaction, call Customer Support.",
  "ORDER_ALREADY_CAPTURED",
  "PAYER_ACTION_REQUIRED",
  "That payment belongs to booking EE-1234, not EE-5678.",
  "PayPal accepted the order but reported no payment against it.",
];
for (const message of MUST_NOT_MATCH) {
  ok(
    `a real payment outcome is being classified as an abandoned order: ${message.slice(0, 60)}…`,
    !orderIsGone(message)
  );
}
ok("an empty message matches", !orderIsGone(""));
ok("a null message matches", !orderIsGone(null));

// ---------------------------------------------------------------------------
// 3. The approval guard.
ok("an unapproved attempt is not reported as never approved", wasNeverApproved(null));
ok("an approved attempt is reported as never approved", !wasNeverApproved("2026-11-20T23:42:39Z"));

// `expired` has to remain a finished state, or the sweep will keep asking
// PayPal about orders it has already closed.
ok("expired is no longer terminal, so the sweep will re-ask about closed orders", isTerminal("expired"));
ok("the reason sentence does not say that no payment was taken", /no payment was taken/i.test(ABANDONED_REASON));

// ---------------------------------------------------------------------------
// 4. attempts.ts must route the case to `expired`, and must exclude `approved`.
const attempts = read("src/lib/booking/attempts.ts");

// Comments in this file explain the rule at length, so the corpus is stripped
// of them before matching. A guard in this repository has already passed by
// matching the prose that described the thing it was meant to check.
const code = attempts.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

// Anchored on the BRANCH, not on the string. First attempt at this guard
// searched forward from `result.reason === "gone"` — which also appears in the
// `rejected || gone` line further down, so disabling the abandonment branch
// left the guard matching the wrong block and firing the wrong message. The
// branch body is extracted once and every assertion runs inside it.
const goneBranch = /if\s*\(result\.reason\s*===\s*"gone"\)\s*\{([\s\S]*?)\n    \}/.exec(code);
ok(
  "attempts.ts no longer has an `if (result.reason === \"gone\")` branch — PayPal's not-found answer will be written as a payment failure again",
  goneBranch !== null
);
if (goneBranch) {
  const branch = goneBranch[1];
  ok(
    "the 'gone' branch no longer writes status 'expired' with the abandonment reason",
    /status:\s*"expired"/.test(branch) && /ABANDONED_REASON/.test(branch)
  );
  const filter = /\.in\("status",\s*\[([^\]]*)\]\)/.exec(branch);
  ok("the 'gone' branch has no status filter — it could move any row", filter !== null);
  if (filter) {
    ok(
      "the abandonment update may move an 'approved' attempt — an order that vanished after the customer approved it is a real anomaly about real money and must stay visible as a failure",
      !/"approved"/.test(filter[1])
    );
    ok("the abandonment update no longer covers 'created'", /"created"/.test(filter[1]));
    ok("the abandonment update no longer covers 'pending'", /"pending"/.test(filter[1]));
  }
  // It must return rather than fall through when it moved the row, or the
  // `failed` write below would overwrite the `expired` it just set.
  ok(
    "the 'gone' branch does not return after moving the row, so the failure write below will overwrite it",
    /return\s*\{\s*ok:\s*false/.test(branch)
  );
}

// ---------------------------------------------------------------------------
// 5. The provider must still produce the outcome at all.
const provider = read("src/lib/booking/paypalProvider.ts");
const providerCode = provider.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
ok(
  "paypalProvider.ts no longer classifies a missing order as 'gone', so nothing downstream can act on it",
  /reason:\s*"gone"/.test(providerCode) && /orderIsGone\(/.test(providerCode)
);
// It must be checked only on a real HTTP error, never on a transport failure:
// a network timeout is not evidence that the order is gone.
ok(
  "the 'gone' classification is not restricted to a real response from PayPal — a network failure would be read as an abandoned order",
  /response\.status\s*!==\s*0\s*&&\s*\(?\s*orderIsGone/.test(providerCode)
);

// ---------------------------------------------------------------------------
if (errors.length > 0) {
  console.error(`\ncheck-booking-abandonment: ${errors.length} problem(s)\n`);
  for (const e of errors) console.error(`  ✗ ${e}`);
  console.error("");
  process.exit(1);
}

console.log(
  "check-booking-abandonment: ok — the exact message from all 18 mislabelled production rows is recognised as an " +
    "abandoned order, six real payment outcomes (declines, compliance blocks, mismatches) are not, the provider " +
    "classifies it only on a real response from PayPal, and attempts.ts moves it to 'expired' while refusing to " +
    "touch an attempt the customer had already approved."
);
