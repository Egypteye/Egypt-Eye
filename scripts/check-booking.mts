/**
 * Guards the deposit booking rules, which are promises rather than behaviour.
 *
 * Two of them are the whole design, and both fail silently if they regress:
 *
 *   1. No payment event may ever produce a confirmed booking. The research
 *      into tour platforms turns up the same complaint repeatedly — a customer
 *      pays, the site says "confirmed", and nobody has checked anything. The
 *      wait is never the complaint; being told something untrue is.
 *   2. A product with no deposit figure shows no button. Inventing a figure
 *      would be inventing a business fact, and charging $0 to "secure" a date
 *      would be a broken promise rather than a free one.
 */
import { execSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { breakdownRows, breakdownText, financials } from "../src/lib/email/breakdown";
import { payPalLink } from "../src/lib/booking/deposit";
import { isInstantBookable, quoteDeposit, type QuotableProduct } from "../src/lib/booking/quote";
import { DEFAULT_GUIDE_LANGUAGE, GUIDE_LABEL, readGuideSelection } from "../src/lib/booking/guide";
import { photoshoots } from "../src/content/photoshoots";
import { experiences } from "../src/content/experiences";
import { disabledProvider, chooseProvider } from "../src/lib/booking/paymentProvider";
import { resolveRail, type RailProvider } from "../src/lib/booking/rail";
import { depositOffer } from "../src/lib/booking/quote";
import { isTerminal } from "../src/lib/booking/attemptStates";
import { HUMAN_CONFIRMS, claimsConfirmation, moneyState, replyPromise } from "../src/lib/booking/wording";
import { extrasTotal, normaliseExtras, selectExtras, formatUsd } from "../src/lib/booking/extras";
import { composePhone } from "../src/lib/booking/phone";
import { readFile } from "node:fs/promises";
import { DIAL_CODES, dialCodeFor, flagFor } from "../src/lib/booking/countryCodes";
import { countryDialCodes } from "../src/content/countryCodes";
import {
  bookingStateFromRow,
  canTransition,
  holdsFunds,
  stateAfterPaymentHeld,
  stateCopy,
  type BookingState,
} from "../src/lib/booking/states";
import {
  PAYING_RESULT_KINDS,
  allResultCopy,
  resultCopy,
  resultCopyClaimsConfirmation,
} from "../src/lib/booking/secureResultCopy";
import { shapeReturnView, missingBookingCopy } from "../src/lib/booking/returnView";
import { bookingRedirects, bookingReturnOrigin, FLYING_DRESSES_ORIGIN } from "../src/lib/brand/bookingOrigin";
import {
  CUSTOM_TIME,
  cairoToday,
  markCustomTime,
  normaliseSlots,
  slotHasPassed,
  slotLabelFor,
  slotMinutes,
  slotReady,
  formatBookingDate,
} from "../src/lib/booking/slots";

const errors: string[] = [];
const ok = (label: string, condition: boolean) => {
  if (!condition) errors.push(label);
};

const ALL: BookingState[] = ["awaitingDeposit", "held", "checking", "confirmed", "declined", "cancelled"];

// ---------------------------------------------------------------------------
// 1. Payment can never confirm a booking.
// ---------------------------------------------------------------------------
for (const state of ALL) {
  // Leaving an already-confirmed booking alone is correct; turning any other
  // state into a confirmed one is the failure.
  const after = stateAfterPaymentHeld(state);
  ok(
    `a payment event turned a ${state} booking into a confirmed one — only a human may do that`,
    after !== "confirmed" || state === "confirmed"
  );
}
ok("a held payment moves an awaiting booking to held", stateAfterPaymentHeld("awaitingDeposit") === "held");
ok("a second payment event does not move a confirmed booking", stateAfterPaymentHeld("confirmed") === "confirmed");
ok("a payment event cannot revive a declined booking", stateAfterPaymentHeld("declined") === "declined");

// Only `confirmed` may claim to be confirmed, and only it says money moved.
for (const state of ALL) {
  const copy = stateCopy(state);
  ok(`${state} claims to be confirmed`, copy.isConfirmed === (state === "confirmed"));
  ok(`${state} claims money was charged`, copy.charged === (state === "confirmed"));
}

// The word "confirmed" must not appear in a state that is not confirmed —
// "we are confirming your date" is fine, "your booking is confirmed" is not.
for (const state of ALL) {
  if (state === "confirmed") continue;
  const { message } = stateCopy(state);
  ok(
    `the ${state} message contains "is confirmed", which reads as a confirmation`,
    !/\bis confirmed\b|\bbooking is confirmed\b/i.test(message)
  );
}
import { outfitAllowance, selectOutfits, totalOutfitsChosen } from "../src/lib/booking/outfits";

// Every pre-capture state must say, in words, that nothing has been charged.
for (const state of ["held", "checking", "declined"] as BookingState[]) {
  ok(
    `the ${state} message never says the customer has not been charged`,
    /nothing has been charged|not been charged|has been released/i.test(stateCopy(state).message)
  );
}

// ---------------------------------------------------------------------------
// 2. Transitions.
// ---------------------------------------------------------------------------
ok("a human can confirm a held booking", canTransition("held", "confirmed"));
ok("a human can decline a held booking", canTransition("held", "declined"));
ok("a confirmed booking cannot be silently re-confirmed", !canTransition("confirmed", "confirmed"));
ok("a declined booking cannot be confirmed afterwards", !canTransition("declined", "confirmed"));
ok("an unpaid booking cannot be confirmed", !canTransition("awaitingDeposit", "confirmed"));

// Anything still holding money must be resolvable, or an authorization expires
// with nobody noticing and the customer is left with a stale hold.
for (const state of ALL) {
  if (!holdsFunds(state)) continue;
  ok(
    `${state} holds funds but cannot be declined, so a hold could never be released`,
    canTransition(state, "declined")
  );
}

// ---------------------------------------------------------------------------
// 3. No price OR no switch, no button.
//
// Two halves, deliberately separate: a price makes a booking possible, the
// switch makes it offered. Setting a price must NOT put a product on sale,
// because a price is also just information — it is shown on the page either
// way.
// ---------------------------------------------------------------------------
const base: QuotableProduct = { slug: "x", title: "X", price: { amount: 200 }, depositPercent: null };

ok("a product not switched on is instantly bookable", !isInstantBookable({ ...base }));
ok("a priced product with the switch off is on sale", !isInstantBookable({ ...base, bookable: false }));
ok("a switched-on product with no price is on sale", !isInstantBookable({ ...base, bookable: true, price: null }));
ok(
  "a switched-on product with a null price amount is on sale",
  !isInstantBookable({ ...base, bookable: true, price: { amount: null } })
);
ok("a zero price counts as a price", !isInstantBookable({ ...base, bookable: true, price: { amount: 0 } }));
ok("a negative price counts as a price", !isInstantBookable({ ...base, bookable: true, price: { amount: -5 } }));
ok("price plus switch is not bookable", isInstantBookable({ ...base, bookable: true }));

// And the figure that follows from it: 25% of price × people, never more.
const q = quoteDeposit({ ...base, bookable: true }, "photoshoot", { people: 2, extras: [] });
ok("a priced, switched-on product does not quote", q.ok);
ok("the deposit is not 25% of the booking", q.ok && q.quote.totalCents === 10000);
ok(
  "the deposit is not smaller than the booking — the balance is never taken online",
  q.ok && q.quote.totalCents < q.quote.bookingTotalCents
);

// ---------------------------------------------------------------------------
// 3b. The PayPal link.
//
// This value comes from the CMS and becomes a link a paying customer clicks,
// so the host is checked in code and not merely in Studio validation — a
// document migrated in or edited before that rule existed would sail past it.
// The lookalike hosts are the cases that matter: each one would send someone
// to a convincing page to pay somebody else.
// ---------------------------------------------------------------------------
const LINKS: [string, boolean][] = [
  ["https://www.paypal.com/ncp/payment/ABC123", true],
  ["https://paypal.me/egypteye/25", true],
  ["https://www.paypal.me/egypteye", true],
  ["http://www.paypal.com/ncp/payment/ABC", false],   // not https
  ["https://notpaypal.com/pay", false],               // lookalike prefix
  ["https://paypal.com.evil.net/pay", false],         // lookalike suffix
  ["https://evil.net/?x=paypal.com", false],          // in the query string
  ["", false],
  ["not a url", false],
];
for (const [value, allowed] of LINKS) {
  ok(
    `payPalLink should ${allowed ? "allow" : "block"} ${JSON.stringify(value)}`,
    (payPalLink(value) !== null) === allowed
  );
}
ok(
  "a non-PayPal link survives into a product's pay button",
  payPalLink("https://evil.net/pay") === null
);

// ---------------------------------------------------------------------------
// 4. The deposit flow never publishes a price.
//
// Egypt Eye does not show prices on the public site — PriceTag renders
// "Enquire for Pricing" everywhere, deliberately, while every product still
// carries a real `price` for admin and reservations. The booking page once
// showed "Total $75 · Deposit $25 · Remaining $50", which published exactly
// the figures the rest of the site withholds, at the moment a customer is
// deciding.
//
// The deposit is a figure Egypt Eye is genuinely asking for, so it is shown.
// Nothing else is.
// ---------------------------------------------------------------------------
// 4. What a price reveals, and where.
//
// The site does not publish prices: PriceTag renders "Enquire for Pricing"
// over a real figure on every card and product page. Instant Booking is the
// deliberate exception — the popup shows "$200 × 2 = $400, 25% = $100", and a
// page that refuses to name a price beside a popup that names one reads as a
// trick. So the exception is opt-in per surface rather than global, and the
// surfaces that take it are the ones with backend pricing.
// ---------------------------------------------------------------------------
const priceTag = await readFile("src/components/PriceTag.tsx", "utf8");
ok("PriceTag reveals a price by default — the rest of the site does not publish prices",
   /reveal = false/.test(priceTag));
ok("PriceTag reveals a figure that is not set, instead of falling back",
   /amount > 0/.test(priceTag) && /Enquire for Pricing/.test(priceTag));

const tourPage = await readFile("src/app/[locale]/(site)/tours/[slug]/page.tsx", "utf8");
ok("a tour page started publishing its price — only the backend-priced types do",
   /<PriceTag price=\{tour\.price\} \/>/.test(tourPage));

// ---------------------------------------------------------------------------
// 5. The payment adapter.
//
// The default provider must fail honestly. A stub that pretended to succeed
// would put "deposit held" in front of someone who has paid nothing, which is
// the exact lie the design exists to prevent.
// ---------------------------------------------------------------------------
ok("the default provider is not enabled", disabledProvider.enabled === false);

const hold = await disabledProvider.createHold({
  reference: "EE-TEST",
  amountUsd: 50,
  description: "test",
  returnUrl: "https://example.com/r",
  cancelUrl: "https://example.com/c",
});
ok("the disabled provider refuses to create a hold", hold.ok === false);
ok("a capture with no provider fails", (await disabledProvider.capture("auth")).ok === false);
ok("a release with no provider fails", (await disabledProvider.release("auth")).ok === false);

// The important one: with no configured secret there is no way to tell a real
// event from a forged one, so an unverified webhook must be refused. Accepting
// it would let anyone mark any booking as paid.
ok(
  "an unconfigured provider refuses every webhook",
  (await disabledProvider.verifyWebhook(new Headers(), "{}")) === false
);
// The selection rule, asserted on the pure function rather than on the live
// one: with no configured provider, the booking flow must land on the
// disabled one and degrade to a request, never on something that pretends.
ok("with no configured provider the disabled one is chosen", chooseProvider(null) === disabledProvider);
ok("a configured provider is used when there is one", chooseProvider({ ...disabledProvider, name: "x", enabled: true }).enabled === true);

// ---------------------------------------------------------------------------
// 6. The customer-facing sentences.
//
// Shared by the secure page, the acknowledgement email and the account page,
// so they are asserted once, here, against the real strings. The email module
// itself cannot be imported from a script — it is `server-only` — which is
// exactly why the sentences live in their own module rather than inline.
// ---------------------------------------------------------------------------
// The sentence that carries the whole honesty requirement. What it must do is
// name the human step; what it must not do is claim the date is confirmed.
//
// It used to be asserted to contain the words "not an instant booking" and to
// name a 48-hour reply window. Both assertions are gone, for different
// reasons. The window was a promise nobody at Egypt Eye had made, which the
// site was making on their behalf on every booking — a deadline is only worth
// printing if somebody is accountable for it. And "not an instant booking"
// became false as a description of the flow: a customer really can finish in
// one step now, with no account and no email. What is not instant is narrower,
// so that is what is asserted.
ok("the notice says a person confirms the date", /member of our team|a person does/i.test(HUMAN_CONFIRMS));
ok("the notice does not claim a confirmation", !claimsConfirmation(HUMAN_CONFIRMS));
ok(
  "the notice promises a reply window again — nobody at Egypt Eye committed to one",
  !/\b\d+\s*(hours?|days?)\b/i.test(HUMAN_CONFIRMS)
);

const withDeposit = moneyState("$50");
ok("a held deposit is described as held, not charged", /held, not charged/i.test(withDeposit));
ok("a held deposit says what happens if we cannot confirm", /released|not charged at all/i.test(withDeposit));
ok("a held deposit sentence does not claim a confirmation", !claimsConfirmation(withDeposit));

const withoutDeposit = moneyState(null);
ok("with no deposit the customer is told nothing was charged", /nothing has been charged/i.test(withoutDeposit));
ok("with no deposit no hold is mentioned", !/hold/i.test(withoutDeposit));

ok(
  "the reply promise names a deadline again — that promise was removed deliberately",
  !/\b\d+\s*(hours?|days?)\b/i.test(replyPromise())
);
ok("the reply promise offers alternatives", /nearest dates/i.test(replyPromise()));

// The whole customer-facing surface, swept for the window in any wording. The
// number came back twice during this change in copy that had been edited by
// hand, which is why it is asserted against the strings rather than trusted.
for (const [label, text] of [
  ["the human-step notice", HUMAN_CONFIRMS],
  ["the reply promise", replyPromise()],
  ["the paid-mode money sentence", moneyState("$25", "paid")],
  ["the hold-mode money sentence", moneyState("$25", "hold")],
  ["the no-deposit money sentence", moneyState(null)],
  ...ALL.map((state) => [`the ${state} message`, stateCopy(state).message] as [string, string]),
  ...ALL.map((state) => [`the ${state} paid-mode message`, stateCopy(state, "paid").message] as [string, string]),
] as [string, string][]) {
  ok(`${label} promises a reply within a fixed time`, !/within \d+\s*(hours?|days?)/i.test(text));
}

// The detector itself has to work, or every assertion above is vacuous. The
// line it draws is between an assertion ("your booking is confirmed") and a
// condition ("once your date is confirmed") — the second is a sentence the
// customer needs, and a blunt search for the word would ban it.
const DETECTOR_CASES: [string, boolean][] = [
  ["Your booking is confirmed.", true],
  ["Your date is confirmed.", true],
  ["Your dates are confirmed.", true],
  ["This booking has been confirmed.", true],
  ["We only take it once your date is confirmed.", false],
  ["Nothing is charged until your date is confirmed.", false],
  ["We will email you when your booking is confirmed.", false],
  ["If your date is confirmed we will charge the deposit.", false],
  ["We are confirming your date.", false],
  ["Our team confirms it personally.", false],
];
for (const [text, expected] of DETECTOR_CASES) {
  ok(
    `claimsConfirmation(${JSON.stringify(text)}) should be ${expected}`,
    claimsConfirmation(text) === expected
  );
}

// ---------------------------------------------------------------------------
// 7. The admin decision.
//
// Confirm and decline are the two moments a person decides, and the
// transitions are what stop a second click, a stale tab or a replayed form
// from charging someone twice or reviving a declined booking.
// ---------------------------------------------------------------------------
ok("a held booking can be marked as being checked", canTransition("held", "checking"));
ok("an unpaid booking cannot be marked as being checked", !canTransition("awaitingDeposit", "checking"));
ok("a booking being checked can still be confirmed", canTransition("checking", "confirmed"));
ok("a booking being checked can still be declined", canTransition("checking", "declined"));

// The double-click cases: every terminal state must refuse every decision.
for (const terminal of ["confirmed", "declined", "cancelled"] as BookingState[]) {
  for (const decision of ["confirmed", "declined", "checking"] as BookingState[]) {
    ok(
      `a ${terminal} booking must refuse a second "${decision}"`,
      !canTransition(terminal, decision)
    );
  }
}

// Cancelling is the customer's withdrawal and stays available after
// confirmation — a confirmed booking can still be called off.
ok("a confirmed booking can be cancelled", canTransition("confirmed", "cancelled"));

// ---------------------------------------------------------------------------
// 8. Reading a database row.
//
// The admin panel, the account page and the return page all read the same two
// columns and must agree about what they mean. A disagreement here shows a
// customer one thing while the desk sees another, which is worse than either
// being wrong on its own.
// ---------------------------------------------------------------------------
const ROWS: [{ status: string; deposit_status?: string | null }, BookingState][] = [
  [{ status: "requested", deposit_status: "awaiting" }, "awaitingDeposit"],
  [{ status: "requested", deposit_status: "authorized" }, "held"],
  // A paid payment-link deposit means the same thing to the customer as a
  // hold: the money side is done, the date is not.
  [{ status: "requested", deposit_status: "captured" }, "held"],
  [{ status: "checking", deposit_status: "authorized" }, "checking"],
  [{ status: "confirmed", deposit_status: "captured" }, "confirmed"],
  [{ status: "declined", deposit_status: "voided" }, "declined"],
  [{ status: "cancelled", deposit_status: "voided" }, "cancelled"],
  // A booking with no payment at all — the flow with deposits switched off.
  [{ status: "requested", deposit_status: "not_required" }, "awaitingDeposit"],
  [{ status: "confirmed", deposit_status: "not_required" }, "confirmed"],
  [{ status: "requested", deposit_status: null }, "awaitingDeposit"],
  [{ status: "requested" }, "awaitingDeposit"],
];
for (const [row, expected] of ROWS) {
  ok(
    `a row ${JSON.stringify(row)} should read as "${expected}"`,
    bookingStateFromRow(row) === expected
  );
}

// The decisive one: a captured payment on a booking nobody confirmed is still
// not a confirmation. If this ever flips, the return page and the account page
// both start congratulating customers on bookings that were never checked.
ok(
  "a captured deposit on an unconfirmed booking does not read as confirmed",
  bookingStateFromRow({ status: "requested", deposit_status: "captured" }) !== "confirmed"
);
ok(
  "a declined booking whose hold could not be released still reads as declined",
  bookingStateFromRow({ status: "declined", deposit_status: "failed" }) === "declined"
);

// ---------------------------------------------------------------------------
// 9. A product sold in two places must not be bookable in both.
//
// Pyramids Proposal Romance Setup is listed as a photoshoot and as an
// experience, deliberately, so either browsing path finds it — with the
// photoshoot named as the canonical page. That is fine for reading, but it is
// not fine for booking: two deposit buttons for one thing means two product
// records, two references, and a desk trying to work out whether a customer
// booked the same hour twice.
//
// The rule that falls out of it: the copy that points somewhere else as its
// canonical is not the place to take money.
// ---------------------------------------------------------------------------
const photoSlugs = new Map(photoshoots.map((p) => [p.slug, p]));
for (const experience of experiences) {
  const twin = photoSlugs.get(experience.slug);
  if (!twin) continue;

  ok(
    `"${experience.slug}" is listed as both a photoshoot and an experience, so one of them must name the ` +
      `other as canonical — otherwise two identical pages compete and Google picks the winner`,
    Boolean(experience.seo?.canonicalUrl) || Boolean(twin.seo?.canonicalUrl)
  );

  const duplicate = experience.seo?.canonicalUrl ? experience : twin;
  ok(
    `"${experience.slug}" takes deposits on the copy that points elsewhere as canonical — ` +
      `book it on the canonical page only, or one experience can be booked twice`,
    duplicate.bookable !== true
  );
}

// ---------------------------------------------------------------------------
// 10. A configured payment link must make the deposit live.
//
// This is a bug that already happened. The surfaces asked `depositsEnabled()`,
// which reports only whether the PayPal API provider is configured — so a
// product with a perfectly good payment link rendered "online deposits are not
// switched on yet", and the button said "Send my request". The deposit was
// configured, paid for, and invisible.
//
// The root cause was a boolean standing in for three states. These assertions
// are on the rule that replaced it.
// ---------------------------------------------------------------------------
const LINK = "https://www.paypal.com/ncp/payment/ABC123";
// resolveDeposit is gone — the deposit comes from the quote now — so the rail
// is exercised through the shape it actually takes: can this product be
// booked at all, and is there a link.
type Rail = { bookable: boolean; paymentLink: string | null };
const railFor = (product: QuotableProduct, link?: string): Rail => ({
  bookable: isInstantBookable(product),
  paymentLink: payPalLink(link),
});
const modeFor = (d: Rail, providerEnabled: boolean) =>
  !d.bookable ? "none" : d.paymentLink ? "paid" : providerEnabled ? "hold" : "none";

const linked = railFor({ ...base, bookable: true }, LINK);
ok("a product with a payment link resolves one", linked.bookable && linked.paymentLink === LINK);
ok(
  "a payment link makes the deposit live even with no API provider",
  modeFor(linked, false) === "paid"
);
ok(
  "a link is preferred over the API when both are available",
  modeFor(linked, true) === "paid"
);

const noLink = railFor({ ...base, bookable: true });
ok("with no link and no provider there is no deposit", modeFor(noLink, false) === "none");
ok("with no link but a live provider the deposit is a hold", modeFor(noLink, true) === "hold");

// ---------------------------------------------------------------------------
// 10b. The rail is decided once.
//
// A second bug of exactly the same shape as the one above, caught the same
// way. Three surfaces each worked out what happens to the customer's money —
// the product page, the secure page and the booking route — and all three
// asked "is there a payment link?". That question answered it only while a
// link was the only way money could move. The moment a PayPal API order with
// CAPTURE intent existed, the pages said "your deposit is held, not charged"
// about money the route had already taken.
//
// resolveRail is now the single answer. These assertions are on the ordering
// and on the one property that matters: what the customer is told matches what
// is done.
// ---------------------------------------------------------------------------
const CAPTURING: RailProvider = { enabled: true, moneyMode: "paid" };
const HOLDING: RailProvider = { enabled: true, moneyMode: "hold" };
const OFF: RailProvider = { enabled: false, moneyMode: "none" };

// Availability comes from the quote now, not from resolveDeposit — that
// split is what hid a bookable product behind a "Request your date" button.
const avail = (product: Partial<QuotableProduct>, paymentLink: string | null) => ({
  available: depositOffer({ slug: "x", title: "X", price: { amount: 200 }, ...product }, "photoshoot")
    .available,
  paymentLink,
});
const withLink = avail({ bookable: true }, LINK);
const withoutLink = avail({ bookable: true }, null);
const notBookable = avail({}, null);

ok("a capturing API says the money moved", resolveRail(withoutLink, CAPTURING).moneyMode === "paid");
ok("an authorizing API says the money is held", resolveRail(withoutLink, HOLDING).moneyMode === "hold");
ok("a link with no API says the money moved", resolveRail(withLink, OFF).moneyMode === "paid");
ok("no rail at all takes no money", resolveRail(withoutLink, OFF).canTakeMoney === false);
ok("an unbookable product takes no money however the provider is set", resolveRail(notBookable, CAPTURING).canTakeMoney === false);

// The API wins over a link, and the link is dropped rather than offered
// alongside: two ways to pay one deposit is two payments to reconcile and a
// customer who paid twice.
ok("the API rail wins over a configured link", resolveRail(withLink, CAPTURING).paymentLink === null);
ok("the API rail's own mode is used, not the link's", resolveRail(withLink, HOLDING).moneyMode === "hold");
ok("the link survives when the API is off", resolveRail(withLink, OFF).paymentLink === LINK);
ok("no link is offered when there is none", resolveRail(withoutLink, OFF).paymentLink === null);

// The property the whole function exists for: a rail that takes money must
// always say what happened to it, and a rail that takes none must never claim
// anything did.
for (const [label, dep, prov] of [
  ["a capturing API", withoutLink, CAPTURING],
  ["an authorizing API", withoutLink, HOLDING],
  ["a payment link", withLink, OFF],
  ["no rail", withoutLink, OFF],
  ["an unbookable product", notBookable, CAPTURING],
] as [string, { available: boolean; paymentLink: string | null }, RailProvider][]) {
  const resolved = resolveRail(dep, prov);
  ok(
    `${label} takes money while telling the customer nothing happens to it`,
    resolved.canTakeMoney === (resolved.moneyMode !== "none")
  );
}

const badLink = railFor({ ...base, bookable: true }, "https://evil.net/pay");
ok(
  "a rejected link does not leave the deposit looking live",
  modeFor(badLink, false) === "none"
);

// ---------------------------------------------------------------------------
// 11. Extras are priced by the product, never by the request.
//
// This is the same rule the deposit amount already follows and it exists for
// the same reason: a figure that arrives in a POST body is a price the
// customer set themselves. The browser sends labels; the server looks them up.
// If selectExtras ever starts trusting a price off the wire, a $60 horse ride
// becomes a $0 one and nothing anywhere else would notice.
// ---------------------------------------------------------------------------
const CATALOGUE = normaliseExtras([
  { label: "Camel Ride", priceUsd: 25 },
  { label: "Running Horse Ride", priceUsd: 60 },
  { label: "Jumping Horse", priceUsd: 25 },
  { label: "Egyptian Scarf", priceUsd: 20 },
  { label: "Video Reels", priceUsd: 25 },
]);
ok("the catalogue survives normalising", CATALOGUE.length === 5);

// The attack, stated plainly: the customer sends a price and it buys nothing,
// because selectExtras reads labels and nothing else. A priced object is not a
// label, so it is not a selection at all.
const forgedAlone = selectExtras(CATALOGUE, [
  { label: "Running Horse Ride", priceUsd: 0 } as unknown as string,
]);
ok("a price sent from the browser is not a selection", forgedAlone.length === 0);
ok("a forged selection costs nothing", extrasTotal(forgedAlone) === 0);

// And when the same extra is named honestly alongside it, the product's price
// is the one that applies.
const forgedMixed = selectExtras(CATALOGUE, [
  { label: "Running Horse Ride", priceUsd: 0 } as unknown as string,
  "Running Horse Ride",
]);
ok(
  "the product's price wins over one sent with the request",
  forgedMixed.length === 1 && forgedMixed[0].priceUsd === 60 && extrasTotal(forgedMixed) === 60
);
ok(
  "a forged label that is not on the product buys nothing",
  selectExtras(CATALOGUE, [{ label: "Private Jet", priceUsd: 1 } as unknown as string]).length === 0
);

ok("an extra that is not on the product is ignored", selectExtras(CATALOGUE, ["Private Jet"]).length === 0);
ok(
  "selecting the same extra twice bills it once",
  extrasTotal(selectExtras(CATALOGUE, ["Camel Ride", "Camel Ride"])) === 25
);
ok(
  "matching is not case-sensitive, so a label typed differently still resolves",
  extrasTotal(selectExtras(CATALOGUE, ["camel ride"])) === 25
);
ok("nothing chosen costs nothing", extrasTotal(selectExtras(CATALOGUE, [])) === 0);
ok("a non-array selection costs nothing", extrasTotal(selectExtras(CATALOGUE, "Camel Ride")) === 0);
ok(
  "every extra selected adds up",
  extrasTotal(selectExtras(CATALOGUE, CATALOGUE.map((e) => e.label))) === 155
);

// An extra with no usable price must not be offered. Showing it as free is the
// failure mode: somebody selects it and then argues about the bill.
const JUNK: [unknown, number][] = [
  [{ label: "Free thing", priceUsd: 0 }, 0],
  [{ label: "Negative", priceUsd: -10 }, 0],
  [{ label: "Unpriced" }, 0],
  [{ label: "", priceUsd: 25 }, 0],
  [{ label: "   ", priceUsd: 25 }, 0],
  [{ label: "NaN", priceUsd: Number.NaN }, 0],
  [{ label: "Text price", priceUsd: "25" }, 0],
  [{ label: "Good", priceUsd: 25 }, 1],
];
for (const [entry, kept] of JUNK) {
  ok(
    `normaliseExtras should ${kept ? "keep" : "drop"} ${JSON.stringify(entry)}`,
    normaliseExtras([entry]).length === kept
  );
}
ok("a duplicate label is kept once", normaliseExtras([
  { label: "Camel Ride", priceUsd: 25 },
  { label: "camel ride", priceUsd: 99 },
]).length === 1);
ok("extras from a null field are an empty list, not a crash", normaliseExtras(null).length === 0);

// Extras are inside the deposit base now, which is a change of promise and
// therefore a change of wording. What must stay true is the other half: the
// amount charged is the percentage, never the booking total.
const withExtra = quoteDeposit(
  { ...base, bookable: true, extras: [{ label: "Camel Ride", priceUsd: 100 }] },
  "photoshoot",
  { people: 1, extras: [{ label: "Camel Ride", quantity: 2 }] }
);
ok("an extra does not reach the booking total", withExtra.ok && withExtra.quote.bookingTotalCents === 40000);
ok("the extra is not inside the percentage", withExtra.ok && withExtra.quote.totalCents === 10000);
ok(
  "the charge grew to the whole booking once extras were added",
  withExtra.ok && withExtra.quote.totalCents < withExtra.quote.bookingTotalCents
);
ok("formatUsd prints whole dollars without decimals", formatUsd(25) === "$25");
ok("formatUsd keeps cents when there are any", formatUsd(25.5) === "$25.50");

// ---------------------------------------------------------------------------
// 12. The phone number.
//
// It carries more weight than it used to. An email address is optional now, so
// for a guest booking this is the only way back to the customer — and a
// booking nobody can reach is a row holding somebody's money that no one can
// act on. The country code is mandatory for the same reason: a bare 010… is
// undialable from outside Egypt, and a bare 1012… could be two countries.
// ---------------------------------------------------------------------------
ok("Egypt is the first country offered", DIAL_CODES[0].iso === "EG" && DIAL_CODES[0].dial === "+20");
ok("every dial code is a + and digits", DIAL_CODES.every((c) => /^\+\d{1,4}$/.test(c.dial)));
ok("every country has a two-letter code", DIAL_CODES.every((c) => /^[A-Z]{2}$/.test(c.iso)));
ok(
  "no country appears twice",
  new Set(DIAL_CODES.map((c) => c.iso)).size === DIAL_CODES.length
);
ok("the flag is derived from the code", flagFor("EG") === "🇪🇬" && flagFor("GB") === "🇬🇧");
ok("a bad code produces no flag rather than mojibake", flagFor("XYZ") === "");
ok("an unknown country resolves to nothing", dialCodeFor("ZZ") === null);

// ---------------------------------------------------------------------------
// ONE LIST, AND IT COVERS EVERYBODY.
//
// There are two dial-code modules in this repository and they used to
// disagree. src/content/countryCodes.ts carries all 204 countries for the
// Customize form; this one carried 105, curated down to the markets Egypt Eye
// sells to, which was fine while it served only the booking popup.
//
// Then the country code became mandatory on every form on both brands, all
// reading THIS list, and the shortfall became a wall: a traveller from
// Zimbabwe or Venezuela had no row to pick and, on the forms where the field
// is required, could not submit at all. The 99 missing countries were filled
// in behind the curated head.
//
// They also disagreed about the Dominican Republic: +1809 here against +1
// there. +1809 doubles the area code the moment a customer types their own
// full number, and it contradicted US and Canada sitting at +1 in this very
// file. Corrected to +1.
//
// PROVEN by deleting Zimbabwe from CODES (coverage goes red) and by setting
// the Dominican Republic back to +1809 (agreement goes red). Then restored.
// ---------------------------------------------------------------------------
{
  const booking = new Map(DIAL_CODES.map((c) => [c.iso, c.dial]));
  const uncovered = countryDialCodes.filter((c) => !booking.has(c.iso));
  ok(
    `the booking dial codes no longer cover every country the Customize form offers — ` +
      `missing ${uncovered.length}: ${uncovered.map((c) => c.iso).join(", ")}`,
    uncovered.length === 0
  );
  const disagree = countryDialCodes.filter(
    (c) => booking.has(c.iso) && booking.get(c.iso) !== c.dial
  );
  ok(
    `the two dial-code lists disagree about ` +
      disagree.map((c) => `${c.iso} (${booking.get(c.iso)} here, ${c.dial} in src/content)`).join("; "),
    disagree.length === 0
  );
}

// An Egyptian mobile as Egyptians write it. The leading zero is national
// notation and makes the number undialable once a country code is in front of
// it, so it is dropped rather than rejected — this is the single most common
// way a real number arrives broken.
const egyptian = composePhone("EG", "010 1234 5678");
ok("an Egyptian mobile composes", egyptian.ok && egyptian.e164 === "+201012345678");
ok("the display keeps the code readable", egyptian.ok && egyptian.display === "+20 1012345678");

const spaced = composePhone("US", "(555) 010-9999");
ok("brackets, spaces and dashes are accepted", spaced.ok && spaced.e164 === "+15550109999");

const PHONES: [unknown, unknown, boolean][] = [
  ["EG", "01012345678", true],
  ["GB", "7700 900123", true],
  ["EG", "", false],          // nothing typed
  ["EG", "0", false],         // only a leading zero
  ["EG", "12345", false],     // too short to be anybody's number
  ["EG", "1234567890123456", false], // past the E.164 ceiling
  [null, "01012345678", false],      // no country code chosen
  ["", "01012345678", false],
  ["ZZ", "01012345678", false],      // a country we do not offer
  ["EG", null, false],
];
for (const [iso, national, allowed] of PHONES) {
  const result = composePhone(iso, national);
  ok(
    `composePhone(${JSON.stringify(iso)}, ${JSON.stringify(national)}) should ${allowed ? "pass" : "fail"}`,
    result.ok === allowed
  );
  if (!allowed && !result.ok) {
    ok(
      `the rejection for ${JSON.stringify(national)} tells the customer what to do`,
      result.message.trim().length > 10
    );
  }
}

// ---------------------------------------------------------------------------
// 13. The product the pilot actually runs on.
//
// Exclusive Pyramids Photoshoot is the one product live on this flow, and its
// time slots and extras are defined in the content file so the popup is
// complete before anybody edits the Studio. If the content ever stops carrying
// them, the popup silently loses its dropdown and its extras list and nothing
// else fails — which is the kind of regression that ships.
// ---------------------------------------------------------------------------
const pilot = photoshoots.find((p) => p.slug === "exclusive-pyramids-photoshoot");
ok("the pilot photoshoot still exists", Boolean(pilot));
if (pilot) {
  ok("it offers start times", (pilot.timeSlots ?? []).length > 0);
  ok(
    "its extras all carry a usable price",
    normaliseExtras(pilot.extras).length === (pilot.extras ?? []).length &&
      (pilot.extras ?? []).length > 0
  );
}

// ---------------------------------------------------------------------------
// 14. Attempt states.
//
// An attempt's state decides whether anything may still act on it, and the
// two directions fail differently. Treat a settled attempt as open and a late
// webhook re-captures money or re-sends a receipt; treat an open attempt as
// settled and a real payment is never collected.
//
// The subtle one is `mismatch`: it is terminal not because nothing more will
// happen, but because what happens next must be a person. Marking it paid
// would be wrong and marking it failed would hide real money.
// ---------------------------------------------------------------------------
for (const state of ["captured", "failed", "cancelled", "expired", "refunded", "reversed", "mismatch"]) {
  ok(`"${state}" must be terminal — nothing may act on it automatically`, isTerminal(state));
}
for (const state of ["created", "approved", "pending"]) {
  ok(`"${state}" must stay open, or a real payment is never collected`, !isTerminal(state));
}
ok("an unknown state is not treated as settled", !isTerminal("something-new"));

// ---------------------------------------------------------------------------
// The reply window, asserted against the SOURCE and not just the sentence.
//
// The promised "48 hours" was removed from wording.ts and the check above
// pinned it there — and it then sat untouched for weeks in the secure page,
// which writes its own copy inline instead of reading HUMAN_CONFIRMS. A check
// that guards one module does not guard a hardcoded string in a page, so this
// one reads the files a customer actually sees.
//
// It looks for a duration next to a reply or confirmation, not for every
// number: "within 48 hours" is a promise, "a 3-hour session" is a fact about
// the product.
const copySurfaces = [
  "src/app/[locale]/(site)/secure/[type]/[slug]/page.tsx",
  "src/app/[locale]/(site)/secure/[type]/[slug]/SecureBookingForm.tsx",
  "src/components/SecureDateButton.tsx",
  "src/lib/booking/wording.ts",
  "src/lib/booking/states.ts",
];
for (const file of copySurfaces) {
  const text = await readFile(file, "utf8").catch(() => "");
  if (text === "") {
    ok(`${file} could not be read, so its copy is unchecked`, false);
    continue;
  }
  // Comments explain why the promise was removed and must be allowed to name
  // it; only what a customer can read is in scope.
  const visible = text
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/(^|[^:])\/\/[^\n]*/g, "$1 ");
  const promise = visible.match(
    /\b(?:within|in|under|takes?|usually)\s+(?:about\s+)?\d+\s*(?:-|\s)?\s*(?:hours?|hrs?|days?|minutes?|mins?)\b/i
  );
  ok(
    `${file} promises a reply window a customer can hold us to${promise ? `: "${promise[0]}"` : ""}`,
    promise === null
  );
}

// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// Weekly Trips: the seat hold, which is the one place a payment can cost
// somebody else a booking.
//
// Every other product is unlimited — two people can book the same photoshoot
// slot and the worst case is a conversation. A departure has a van. Seats are
// claimed by book_departure_seats the moment a booking is made, under a row
// lock, so it cannot oversell; adding a deposit means the seat is claimed
// before the money arrives and has to go back if it never does.
//
// These assert the properties of migration 0023 that are not visible from the
// TypeScript: it is SQL, so what is checked is that the file says what the
// system depends on it saying.
// ---------------------------------------------------------------------------
const seatSql = await readFile("supabase/migrations/0023_departure_instant_booking.sql", "utf8");

ok(
  "the release function does not exist",
  /create or replace function public\.release_departure_seats/.test(seatSql)
);
// The single most dangerous mistake available here. trip_departures_seat_sync
// (0018) already decrements seats_taken when a reservation leaves a
// seat-taking status, so releasing by hand as well would give every seat back
// twice and quietly under-count a departure until a van turned up full.
ok(
  "the release function touches seats_taken itself — the 0018 trigger already does, and both would double-release",
  !/update public\.trip_departures\s+set seats_taken/.test(seatSql)
);
ok(
  "the release function does not give the seat back by setting the status, which is what fires the trigger",
  /set status = 'cancelled'/.test(seatSql)
);
// Releasing a seat somebody paid for is far worse than holding one nobody did.
for (const guarded of ["captured", "pending", "refunded", "reversed", "mismatch"]) {
  ok(
    `a '${guarded}' attempt does not stop the seats being released`,
    new RegExp(`'${guarded}'`).test(seatSql)
  );
}
ok(
  "the release function is callable by anon — it must be service_role only",
  /revoke execute on function public\.release_departure_seats\(uuid\) from public/.test(seatSql)
);
ok(
  "the booking is deleted rather than kept — an abandoned checkout is still a lead",
  !/delete from public\.reservations/.test(seatSql)
);
ok("the switch is on by default — a price must not put a departure on sale",
   /instant_booking boolean not null default false/.test(seatSql));

// The sweep must hold seats for far less time than it waits to abandon a
// payment: three days of a van held by a closed tab is not a recovery policy.
const sweep = await readFile("src/lib/booking/reconcile.ts", "utf8");
const holdMinutes = Number(sweep.match(/SEAT_HOLD_MINUTES = (\d+)/)?.[1] ?? 0);
const abandonHours = Number(sweep.match(/ABANDON_HOURS = (\d+)/)?.[1] ?? 0);
ok("the sweep no longer releases seat holds at all", holdMinutes > 0);
ok(
  `seats are held for ${holdMinutes} minutes, which is not shorter than the ${abandonHours}h payment abandon window`,
  holdMinutes < abandonHours * 60
);
ok("the sweep decides for itself whether a release is safe — that belongs in the locked function",
   sweep.includes("release_departure_seats"));


// And the route must not confirm a seat it is still waiting to be paid for.
const seatRoute = await readFile("src/app/api/trip-seats/route.ts", "utf8");
ok(
  "the seat route sends its confirmation email even when a deposit is pending",
  /if \(!payment\) \{\s*await sendIdempotentEmail/.test(seatRoute)
);
ok("the seat route does not set a hold expiry, so an abandoned checkout keeps the seat",
   seatRoute.includes("seat_hold_expires_at"));
ok("the seat route prices the deposit itself instead of asking the quote engine",
   seatRoute.includes("quoteDeposit("));

// The cron alone cannot keep a thirty-minute policy. /api/bookings/reconcile
// is scheduled daily, so a seat abandoned at 09:00 would read as taken until
// 04:00 the next morning — nineteen hours against a thirty-minute promise.
// The booking route releases lapsed holds for the departure it is about to
// claim from, which is the one moment a stale hold actually matters.
ok(
  "the booking route does not release lapsed holds before claiming a seat — the daily cron cannot keep a 30-minute hold",
  seatRoute.includes("releaseExpiredSeatHolds(departureId)")
);
const releaseIdx = seatRoute.indexOf("releaseExpiredSeatHolds(departureId)");
const claimIdx = seatRoute.indexOf('rpc("book_departure_seats"');
ok(
  "the release runs AFTER the seat is claimed, which is too late to free anything for this booking",
  releaseIdx > 0 && claimIdx > 0 && releaseIdx < claimIdx
);
// Releasing reads nothing but our own database. Gating it on PayPal being
// configured would strand every outstanding hold the moment the provider is
// switched off.
ok(
  "releasing seats is gated behind the payment provider being enabled",
  /if \(!provider\.enabled\) \{\s*report\.seatsReleased \+= await releaseExpiredSeatHolds\(\);/.test(sweep)
);
ok(
  "a failure to release is allowed to fail the booking it was only tidying up for",
  /try \{\s*await releaseExpiredSeatHolds\(departureId\);\s*\} catch/.test(seatRoute)
);

// ---------------------------------------------------------------------------
// Going live: no test configuration reachable, one wording on every CTA.
// ---------------------------------------------------------------------------
const active = await readFile("src/lib/booking/activeProvider.ts", "utf8");

// Sandbox on the real domain is refused to EVERYONE by default. It used to be
// offered to signed-in admins, which was right while PayPal was being set up
// and wrong the moment real money moves: a test credential on the live site is
// a payment that looks real, moves nothing, and leaves a booking marked paid.
ok(
  "sandbox on a public site is still allowed for admins by default — a live site must carry no test rail",
  /PAYPAL_SANDBOX_ADMIN_PREVIEW === "1" && viewer\.isAdmin/.test(active)
);
ok(
  "the admin carve-out is no longer gated on an explicit opt-in",
  active.includes("const previewing") && active.includes("if (!previewing) return disabledProvider;")
);
// And the escape hatch must be visible, or it gets left on.
const cfg = await readFile("src/lib/booking/paypalConfig.ts", "utf8");
ok(
  "PAYPAL_SANDBOX_ADMIN_PREVIEW can be left enabled with nothing reporting it",
  cfg.includes('warnings.push("sandbox-preview-enabled")')
);
ok(
  "the sandbox-on-public-site warning still claims admins get the buttons, which is no longer true",
  /NOBODY is offered the buttons/.test(cfg)
);

// One wording wherever a customer can book and pay on the spot. A badge that
// says "Instant Booking" over a button that says "Reserve my seat" is two
// features as far as a customer is concerned.
const ctas: [string, string][] = [
  ["src/components/SecureDateButton.tsx", "the photoshoot and experience dialog"],
  ["src/components/TripDepartures.tsx", "the weekly trip seat form"],
  ["src/components/WeeklyTripsCalendar.tsx", "the weekly trip calendar card"],
  // The secure PAGE used to be listed here with its own literal. It no longer
  // owns one: two brands render that page now, and the label moved into the
  // shared copy module so they cannot disagree about it. The assertion moved
  // with it, which is strictly better — one file to read rather than two to
  // keep in step.
  ["src/lib/booking/secureResultCopy.ts", "the shared secure-page result copy"],
];
for (const [file, where] of ctas) {
  const text = await readFile(file, "utf8");
  ok(`${where} does not say "Instant Booking" on its booking CTA`, text.includes("Instant Booking"));
}

// AND NEITHER BRAND'S FORM MAY WRITE ITS OWN.
//
// The assertion above would pass while a brand component quietly rendered a
// hardcoded button beside the shared one, which is exactly the drift the
// module was created to stop. So each form is checked for the opposite: it
// reads the label out of the copy object and contains no literal of its own.
const secureForms: [string, string][] = [
  ["src/app/[locale]/(site)/secure/[type]/[slug]/SecureBookingForm.tsx", "Egypt Eye's secure form"],
  ["src/app/flying-dresses/_components/SecureBookingFields.tsx", "Flying Dresses' secure form"],
];
for (const [file, where] of secureForms) {
  const text = await readFile(file, "utf8");
  ok(`${where} renders the shared action label`, text.includes("copy.action.label"));
  ok(
    `${where} writes its own "Instant Booking" literal instead of reading the shared copy`,
    !text.includes('"Instant Booking"') && !text.includes(">Instant Booking<")
  );
  ok(`${where} maps the result itself instead of calling resultCopy()`, text.includes("resultCopy("));
}
// The old wordings must be gone from the instant path, but must survive on the
// request path — a departure with the switch off really is a request, and
// calling that "Instant Booking" would promise a payment that never happens.
const trip = await readFile("src/components/TripDepartures.tsx", "utf8");
ok(
  "the weekly trip form lost its request-path wording — a non-instant departure is still a request",
  trip.includes('tr("Reserve my seat")') && trip.includes('tr("Join the waitlist")')
);
ok(
  "the weekly trip CTA does not choose its wording from the departure's own switch",
  /selected\.instantBooking\s*\n?\s*\?\s*tr\("Instant Booking"\)/.test(trip)
);
const dialog2 = await readFile("src/components/SecureDateButton.tsx", "utf8");
ok(
  'the dialog still says "Book and pay $X" — the amount is already above the button',
  !dialog2.includes("Book and pay")
);

// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// Every team email template must have a caller.
//
// This is here because of a real outage. abe106f moved the booking emails
// behind the PayPal capture — correct for the customer, who must never get a
// message that reads as a confirmation before the money moves, and wrong for
// the desk, which then heard nothing at all about a booking nobody paid for.
// bookingRequestTeamEmail was left in templates.ts with no caller anywhere.
//
// Nothing failed. No test went red, no log line appeared, and the gap stayed
// invisible for as long as no product had Instant Booking switched on, because
// every visitor used the enquiry button instead. The day twelve products were
// made bookable, the booking button took over the page and a day of requests
// reached nobody.
//
// A template nobody calls is the shape that bug takes, so it is asserted.
const templateSrc = readFileSync("src/lib/email/templates.ts", "utf8");
const teamTemplates = [...templateSrc.matchAll(/^export function (\w*(?:Team|Admin)\w*)\(/gm)].map((m) => m[1]);

ok("no team email templates were found, so this check is blind", teamTemplates.length > 0);

const sources: string[] = [];
const walk = (dir: string) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = `${dir}/${entry.name}`;
    if (entry.isDirectory()) walk(full);
    else if (/\.tsx?$/.test(entry.name) && full !== "src/lib/email/templates.ts") {
      sources.push(readFileSync(full, "utf8"));
    }
  }
};
walk("src");

// Matched as a CALL, not a mention. The first version of this check looked for
// the bare name and passed on the comment above the restored call site, which
// is the same class of mistake it exists to catch.
for (const name of teamTemplates) {
  ok(
    `${name} exists but nothing calls it — a desk notification that reaches nobody`,
    sources.some((src) => new RegExp(`\\b${name}\\s*\\(`).test(src))
  );
}

// ---------------------------------------------------------------------------
// What a paying customer is told about their money.
//
// The breakdown used to list the priced lines and then jump straight to
// "Deposit paid", so a $443 booking showed $398 and $45 and then $110.75 with
// no total, no percentage and no balance. The figures were all in the stored
// quote; QuoteFacts simply did not expose them.
//
// Rendered here rather than eyeballed, because both emails are built from the
// same two functions and the whole point is that they cannot disagree.
const sample = quoteDeposit(
  {
    slug: "check",
    title: "Check Product",
    bookable: true,
    price: { amount: 199 },
    depositPercent: null,
    extras: [{ label: "Full Makeup", priceUsd: 45 }],
  } as unknown as QuotableProduct,
  "photoshoot",
  { people: 2, extras: [{ label: "Full Makeup", quantity: 1 }] }
);
ok("the breakdown sample cannot be quoted", sample.ok);

if (sample.ok) {
  const q = sample.quote;
  const f = financials(q);

  // The arithmetic the customer can do themselves.
  ok(
    "the priced lines do not sum to the booking total",
    q.lines.reduce((sum, l) => sum + l.amountCents, 0) === f.bookingTotalCents
  );
  ok("deposit plus balance is not the booking total", f.depositCents + f.balanceCents === f.bookingTotalCents);
  ok("the deposit is not a share of the booking", f.depositCents < f.bookingTotalCents);

  // Both renderings must state all four figures, or the email is the old one.
  const html = breakdownRows(q);
  const text = breakdownText(q);
  for (const [what, needle] of [
    ["the booking total", "$443"],
    ["what was paid", "$110.75"],
    ["the balance left", "$332.25"],
    ["the percentage taken", "25%"],
  ] as const) {
    ok(`the HTML breakdown does not state ${what}`, html.includes(needle));
    ok(`the text breakdown does not state ${what}`, text.includes(needle));
  }

  // Extras are inside the deposit base, so no email may say otherwise. The
  // old wording told a customer the full $45 was still owed when $11.25 of it
  // was already paid.
  const emailSrc = readFileSync("src/lib/email/templates.ts", "utf8")
    .split("\n")
    .filter((line) => !line.trim().startsWith("//") && !line.trim().startsWith("*"))
    .join("\n");
  ok(
    "an email still claims extras are settled with the balance, which the percentage model made false",
    !/settled with the balance/.test(emailSrc)
  );
}

// ---------------------------------------------------------------------------
// 9. Outfit selection.
//
// The rule this guards is the one that makes outfit selection safe to ship at
// all: an outfit CANNOT move the price. There is no price field on an Outfit,
// outfits are never quote lines, and a paid option must go through `extras`,
// which has a server-side quote behind it. If a price ever appears here, a
// customer's own browser starts contributing to a total.
//
// Asserted on the source because the alternative is a live database and a
// browser. The booking route's own validation is exercised by the pure
// functions below.
// ---------------------------------------------------------------------------
const outfitsSource = readFileSync("src/lib/booking/outfits.ts", "utf8");
const outfitSchema = readFileSync("src/sanity/schemaTypes/objects.ts", "utf8");

ok(
  "an Outfit carries no price field — a paid option must go through extras",
  !/\bpriceUsd\b|\bprice\s*[?:]/.test(outfitsSource.slice(outfitsSource.indexOf("export type Outfit ="), outfitsSource.indexOf("export type OutfitChoice"))),
);
ok(
  "the Studio outfit object defines no price field either",
  !/name:\s*"price/i.test(outfitSchema.slice(outfitSchema.indexOf('name: "outfit"'))),
);

// Server-side validation: a request cannot invent an outfit, its name, or
// more of them than the booking allows.
const collection = [
  { id: "cherry", name: "Cherry", category: "womens-dress" as const },
  { id: "emerald", name: "Emerald", category: "womens-dress" as const },
  { id: "retired", name: "Retired", category: "womens-dress" as const, active: false },
  { id: "linen", name: "Linen", category: "mens-outfit" as const },
];

ok(
  "an outfit that is not on the product is dropped",
  selectOutfits(collection, [{ id: "not-a-dress", quantity: 1 }], 4).length === 0,
);
ok(
  "a retired outfit cannot be selected",
  selectOutfits(collection, [{ id: "retired", quantity: 1 }], 4).length === 0,
);
ok(
  "the NAME comes from the product, never from the request",
  selectOutfits(collection, [{ id: "cherry", name: "Cherry (free upgrade)", quantity: 1 }] as never, 4)[0]?.name ===
    "Cherry",
);
ok(
  "a request cannot choose more outfits than the booking allows",
  totalOutfitsChosen(selectOutfits(collection, [{ id: "cherry", quantity: 9 }], 2)) === 2,
);
ok(
  "two outfits are trimmed to the allowance in the order chosen",
  totalOutfitsChosen(
    selectOutfits(collection, [{ id: "cherry", quantity: 1 }, { id: "emerald", quantity: 5 }], 2),
  ) === 2,
);
ok("the allowance is the headcount", outfitAllowance(3) === 3);
ok(
  "buying an extra dress raises the allowance by one",
  outfitAllowance(2, [{ label: "Extra Dress", quantity: 1 }]) === 3,
);
ok(
  "an unrelated extra does not raise the allowance",
  outfitAllowance(2, [{ label: "Full Makeup", quantity: 1 }]) === 2,
);
ok("a booking with no outfit chosen is still valid", selectOutfits(collection, [], 2).length === 0);

// The emails are the only written record the customer gets of their choice.
const bookingRoute = readFileSync("src/app/api/bookings/route.ts", "utf8");
const fulfilment = readFileSync("src/lib/booking/fulfilment.ts", "utf8");
ok("the booking route resolves outfits server-side", /selectOutfits\s*\(/.test(bookingRoute));
// Anchored to each of the three places it has to appear, rather than counted.
// The first version matched `outfits: chosenOutfits` anywhere, and that
// string occurs three times — the journey snapshot, the reservation row and
// the team email — so deleting the row column left the check green. Reverting
// the fix is how that was found. Anchoring also survives a legitimate fourth
// use, which a count would not.
ok(
  "the reservation row stores the outfits",
  /addons_total:[\s\S]{0,240}?outfits:\s*chosenOutfits/.test(bookingRoute),
);
ok(
  "the journey snapshot stores them too",
  /journey_snapshot:[\s\S]{0,420}?outfits:\s*chosenOutfits/.test(bookingRoute),
);
ok(
  "the team email is told about them",
  /bookingRequestTeamEmail\([\s\S]{0,900}?outfits:\s*chosenOutfits/.test(bookingRoute),
);ok("fulfilment SELECTs the outfits column", /addons_total, outfits,/.test(fulfilment));
ok("fulfilment passes them to the emails", /outfits:\s*reservation\.outfits/.test(fulfilment));

const emails = readFileSync("src/lib/email/templates.ts", "utf8");
ok("both paid emails show the outfits in HTML", (emails.match(/outfitFactsRow\(booking\)/g) ?? []).length === 2);
ok("both paid emails show them in plain text", (emails.match(/outfitTextLine\(booking\)/g) ?? []).length === 2);

// ===========================================================================
// The Egyptologist tour guide.
//
// The money assertions come first because they are the ones that cost real
// money if they drift: the fee is once per BOOKING, and it is priced from
// one constant on the server rather than from anything the browser sends.
// ===========================================================================
const CAMEL = {
  slug: "camel-ride-giza-pyramids",
  title: "Camel Ride",
  bookable: true,
  price: { amount: 125 },
  extras: [{ label: "Photos", priceUsd: 20 }],
};
const FELUCCA = { slug: "quiet-nile-felucca-tour", title: "Felucca", bookable: true, price: { amount: 40 }, extras: [] };
const guideQuote = (product: typeof CAMEL | typeof FELUCCA, selection: Record<string, unknown>) => {
  const r = quoteDeposit(product, "experience", selection as never, 25);
  return r.ok ? r.quote : null;
};

const plain = guideQuote(CAMEL, { people: 2, extras: [] })!;
const withGuide = guideQuote(CAMEL, { people: 2, extras: [], guide: { selected: true } })!;
ok("a guide adds exactly $40 to the booking total", withGuide.bookingTotalCents - plain.bookingTotalCents === 4000);
ok("no guide means no change at all", guideQuote(CAMEL, { people: 2, extras: [], guide: { selected: false } })!.bookingTotalCents === plain.bookingTotalCents);
ok("an absent guide key means no change", guideQuote(CAMEL, { people: 2, extras: [] })!.bookingTotalCents === plain.bookingTotalCents);

// The whole point of the flag: one guide walks the group.
const five = guideQuote(CAMEL, { people: 5, extras: [], guide: { selected: true } })!;
const fivePlain = guideQuote(CAMEL, { people: 5, extras: [] })!;
ok("the fee is once per booking, not per guest", five.bookingTotalCents - fivePlain.bookingTotalCents === 4000);
const guideLine = withGuide.lines.find((l) => l.label === GUIDE_LABEL);
ok("the guide line exists", guideLine !== undefined);
ok("the guide line is quantity 1", guideLine?.quantity === 1);
ok("the guide line is $40", guideLine?.amountCents === 4000);

// A forged request cannot buy more guide, cheaper guide, or any guide at all
// on a product that does not offer one.
ok(
  "a forged quantity cannot multiply the fee",
  guideQuote(CAMEL, { people: 2, extras: [], guide: { selected: true, quantity: 9 } })!.bookingTotalCents === withGuide.bookingTotalCents,
);
ok(
  "a forged price in the request is ignored",
  guideQuote(CAMEL, { people: 2, extras: [], guide: { selected: true, priceUsd: 0 } })!.bookingTotalCents === withGuide.bookingTotalCents,
);
ok(
  "an ineligible product refuses the guide",
  guideQuote(FELUCCA, { people: 2, extras: [], guide: { selected: true } })!.bookingTotalCents ===
    guideQuote(FELUCCA, { people: 2, extras: [] })!.bookingTotalCents,
);
ok("the guide is recorded in the quote's evidence", withGuide.rules.extras.some((e) => e.label === GUIDE_LABEL));
ok("the deposit grows with it", withGuide.totalCents > plain.totalCents);

// The language. English is the default and needs no confirmation; anything
// else is a REQUEST, which is the distinction the customer is promised.
ok("selecting a guide defaults to English", readGuideSelection({ selected: true }).language === DEFAULT_GUIDE_LANGUAGE);
ok("English needs no confirming", readGuideSelection({ selected: true }).status === "included");
ok(
  "another language is stored as a request",
  readGuideSelection({ selected: true, language: "other", otherLanguage: "Spanish" }).status === "requested",
);
ok(
  "a request keeps the language asked for",
  readGuideSelection({ selected: true, language: "other", otherLanguage: "Spanish" }).language === "Spanish",
);
ok("an unticked guide is never selected", readGuideSelection({ selected: false }).selected === false);
ok("a non-boolean selected is refused", readGuideSelection({ selected: "yes" }).selected === false);
ok(
  "a blank requested language falls back to English rather than a request nobody can confirm",
  readGuideSelection({ selected: true, language: "other", otherLanguage: "   " }).status === "included",
);
ok(
  "a language is length-capped",
  readGuideSelection({ selected: true, language: "other", otherLanguage: "x".repeat(400) }).language.length <= 60,
);

// The price is stated in one place. A second copy is a second answer.
const guideModule = readFileSync("src/lib/booking/guide.ts", "utf8");
ok("the fee is a named constant", /GUIDE_PRICE_USD = 40/.test(guideModule));
ok(
  "the quote reads the constant rather than a literal",
  /GUIDE_PRICE_USD/.test(readFileSync("src/lib/booking/quote.ts", "utf8")),
);
const sheet = readFileSync("src/components/SecureDateButton.tsx", "utf8");
ok("the sheet shows the fee from the same constant", /GUIDE_PRICE_USD/.test(sheet));
ok("the sheet sends no price", !/guide:\s*\{[^}]*price/i.test(sheet));
ok("the sheet re-checks eligibility before offering it", /guideEligible\(productSlug\)/.test(sheet));

// It has to survive to the people who act on it.
ok("the booking route quotes with the guide", /guide: body\.guide/.test(bookingRoute));
ok("the booking route re-checks eligibility server side", /guideEligible\(productSlug\)/.test(bookingRoute));
ok("the guide is persisted on the booking", /guide: guideChoice\.selected \? guideChoice : null/.test(bookingRoute));
ok("fulfilment reads the snapshot back", /journey_snapshot/.test(fulfilment));
ok("fulfilment passes the guide to the emails", /guide: reservation\.journey_snapshot/.test(fulfilment));
ok("the paid emails can show a guide", /booking\.guide/.test(emails));
ok(
  "a requested language is flagged to the team as needing confirmation",
  /REQUESTED, needs confirming/.test(emails),
);
ok(
  "the customer is told a non-English guide is not yet promised",
  /confirm that language before the day|will confirm whether we can cover it/.test(emails),
);

// ---------------------------------------------------------------------------
// NO PHONE BOX WITHOUT A COUNTRY BESIDE IT.
//
// Asked for directly: "a separate required dropdown to add country code
// anywhere the client is typing his phone number." Anywhere is the load-
// bearing word — there were sixteen phone inputs across the two brands and
// only two of them had a country code, so enquiries kept arriving as
// "01285343630": dialable inside Egypt, dialable nowhere else, and invisible
// to WhatsApp, which identifies an account by its full international number.
//
// This sweeps the tree rather than listing the files, because the failure
// mode is a NEW form written next year with a bare <input type="tel">. A list
// would still be green on the day that happened.
//
// src/app/admin is excluded on purpose: those pages are the desk's own, not a
// customer's, and staff transcribing a number the customer already gave have
// no country to choose.
//
// PROVEN by adding a bare tel input to TransferBookingForm: red, naming it.
// Then removed.
// ---------------------------------------------------------------------------
{
  const telFiles = execSync(
    "grep -rl 'type=\"tel\"' src/ --include=*.tsx | grep -v '^src/app/admin/' || true",
    { encoding: "utf8" }
  )
    .trim()
    .split("\n")
    .filter(Boolean)
    .sort();

  const naked = telFiles.filter((file) => {
    // COMMENTS STRIPPED FIRST. Caught while proving this guard red: the
    // mutated file still said "PhoneField" in a comment explaining the phone
    // handling, so the marker matched the prose and the guard stayed green on
    // a form with a bare tel input. Same failure CLAUDE.md §4 records, and the
    // second time it bit in this one change.
    const body = readFileSync(file, "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, " ")
      .replace(/(^|[^:])\/\/[^\n]*/g, "$1 ");
    // Either it renders the shared field, or it builds the pair itself — the
    // booking dialog and the Customize form both predate PhoneField and do
    // the same job with their own markup.
    return !/PhoneField|CountryCode|dialIso/.test(body);
  });

  ok(
    `a phone box with no country code beside it: ${naked.join(", ")} — ` +
      "a number typed without one is undialable from outside its own country " +
      "and cannot be resolved by WhatsApp at all",
    naked.length === 0
  );
  // And the sweep itself has to be finding things, or it guards nothing.
  ok(
    "the phone-field sweep found no phone inputs at all, so it is no longer checking anything",
    telFiles.length >= 3
  );
}


// ---------------------------------------------------------------------------
// TWO BRANDS TAKE DEPOSITS, AND THE DANGEROUS PART IS THE RETURN URL.
//
// Flying Dresses Egypt now has its own checkout at
// app/flying-dresses/secure/[type]/[slug], posting to the same /api/bookings
// behind the same single PayPal app. The markup is per-brand; the behaviour,
// the sentences and the return URL are not.
//
// The return URL is the one that can be a security bug rather than a styling
// one. The obvious implementation reads the Host header and builds the URL
// from it, which is an open redirect with PayPal doing the redirecting — from
// inside a payment flow the victim already trusts, so the attacker never has
// to get anyone to click anything.
//
// PROVEN by changing bookingReturnOrigin to `return `https://${host}`` — the
// crafted-host assertions below went red. Then reverted.
// ---------------------------------------------------------------------------
const EE = "https://egypteyetravel.com";

// The brand's own hostnames, apex and www, and the Vercel names that caused
// the incident written up in lib/brand/flyingDressesHost.ts.
for (const host of [
  "flyingdressesegypt.com",
  "www.flyingdressesegypt.com",
  "FlyingDressesEgypt.com",
  "flyingdressesegypt.com:443",
  "flying-dresses-egypt.vercel.app",
  "flying-dresses-egypt-git-main-team.vercel.app",
]) {
  ok(
    `a booking made on ${host} returns to the Egypt Eye site, which is another company as far as the ` +
      "customer is concerned",
    bookingReturnOrigin(host, EE) === FLYING_DRESSES_ORIGIN
  );
}

// Everything else falls through to Egypt Eye. That is the fail-safe direction:
// the wrong brand's chrome is recoverable, an unknown domain is not.
for (const host of [
  "egypteyetravel.com",
  "www.egypteyetravel.com",
  "egypt-eye.vercel.app",
  "egypt-eye-git-flying-dresses-production-team.vercel.app",
  "localhost:3000",
  "",
]) {
  ok(
    `a booking made on ${host || "(no host)"} does not return to the Egypt Eye site`,
    bookingReturnOrigin(host, EE) === EE
  );
}

// THE ASSERTION THAT MATTERS MOST. A crafted Host must never reach the URL.
for (const host of [
  "evil.example.com",
  "flyingdressesegypt.com.evil.example.com",
  "evil.example.com#flyingdressesegypt.com",
  "flyingdressesegypt.com@evil.example.com",
  "flying-dresses-egypt.evil.example.com",
]) {
  const origin = bookingReturnOrigin(host, EE);
  ok(
    `a crafted Host header reaches the return URL: ${host}`,
    origin === EE || origin === FLYING_DRESSES_ORIGIN
  );
  const { returnUrl, cancelUrl } = bookingRedirects({
    host,
    egyptEyeOrigin: EE,
    reference: "EE-1234",
    productType: "photoshoot",
    productSlug: "rooftop",
  });
  ok(
    `a crafted Host header is echoed into the URLs PayPal is given: ${host}`,
    !returnUrl.includes("evil.example.com") && !cancelUrl.includes("evil.example.com")
  );
}

// A host missing entirely is the null case Next hands over, not an error.
ok(
  "a request with no Host header throws instead of falling back",
  bookingReturnOrigin(null, EE) === EE && bookingReturnOrigin(undefined, EE) === EE
);

// Return and cancel must agree about the origin, or completing and abandoning
// a payment put the customer on different brands' sites.
for (const host of ["flyingdressesegypt.com", "egypteyetravel.com"]) {
  const { returnUrl, cancelUrl } = bookingRedirects({
    host,
    egyptEyeOrigin: EE,
    reference: "EE-1234",
    productType: "photoshoot",
    productSlug: "rooftop",
  });
  const origin = bookingReturnOrigin(host, EE);
  ok(
    `return and cancel disagree about the origin on ${host}`,
    returnUrl.startsWith(origin) && cancelUrl.startsWith(origin)
  );
  ok(
    `the ${host} return URL does not carry the reference, so the page it lands on has nothing to look up`,
    returnUrl.includes("ref=EE-1234")
  );
}

// And the route must actually use it rather than keeping its constant.
const bookingsRoute = await readFile("src/app/api/bookings/route.ts", "utf8");
ok(
  "the bookings route still builds the return URL from the Egypt Eye site URL, so a Flying Dresses " +
    "customer is handed to another brand after paying",
  bookingsRoute.includes("bookingRedirects({") &&
    !/returnUrl: `\$\{siteUrl\}/.test(bookingsRoute)
);
ok(
  "the bookings route interpolates the request host into a URL, which is the open redirect this is all for",
  !/\$\{\s*(request\.headers\.get\("host"\)|host)\s*\}/.test(bookingsRoute)
);

// ---------------------------------------------------------------------------
// THE SENTENCES AFTER THE BUTTON, WHICH BOTH BRANDS NOW SHARE.
//
// This is the screen a customer reads immediately after money has moved, when
// they are most primed to read "done" into whatever is on it. Every sentence
// it can produce goes through claimsConfirmation.
//
// PROVEN by changing payDepositCopy's heading to "Your date is confirmed" —
// red. And by deleting the `action` from payLinkCopy — the paying-kinds
// assertion went red, which is the dormant bug this module was written to
// make impossible. Then reverted.
// ---------------------------------------------------------------------------
const everyResult = allResultCopy();
ok(
  "the result-copy list is empty, so the assertions below are checking nothing",
  everyResult.length >= 4
);
for (const copy of everyResult) {
  ok(
    `a secure-page result screen claims a confirmation: ${copy.heading}`,
    !resultCopyClaimsConfirmation(copy)
  );
  ok(`a secure-page result screen has no footnote: ${copy.heading}`, copy.footnote.length > 0);
  ok(`a secure-page result screen has no body: ${copy.heading}`, copy.body.length > 0);
  for (const sentence of copy.body) {
    ok(
      `a secure-page result screen says a booking is confirmed: ${sentence}`,
      !claimsConfirmation(sentence)
    );
  }
}

// ---------------------------------------------------------------------------
// EVERY VALUE THE ROUTE CAN SEND MUST BE HANDLED BY THE HOOK.
//
// THIS IS THE ASSERTION THAT WOULD HAVE CAUGHT THE WORST BUG IN THIS FILE'S
// HISTORY, and it did not exist until after that bug reached a customer.
//
// /api/bookings answers with a `next` field. The form's hook branches on it.
// Nothing tied the two together, so the form could branch on a value the
// route never sends while silently missing the one it does — and that is
// exactly what happened. The hook handled "payDeposit", which the route has
// never returned, and had no case for "payPal", which is the SUCCESS answer.
// Every successful booking fell through the final else and told the customer
// "your request is with our team. Nothing has been charged", on a booking
// where a real PayPal order had just been created.
//
// It reached production on Egypt Eye's /secure page, went unnoticed because
// the dialog on the product pages handles payPal correctly and is the path
// almost everyone uses, and was then copied into Flying Dresses. Found on
// 7 December 2026 by the owner's first live test: EE-09A7C71C, PayPal order
// 108160489P543715A, $49.75, no way to pay.
//
// So the route's own literals are read out of its source and every one of
// them must appear in the hook. Adding a `next` value to the route now fails
// this until the hook handles it.
//
// Proven by adding `next: "somethingNew" as const` to the route (red) and by
// deleting the payPal branch from the hook (red).
// ---------------------------------------------------------------------------
{
  const routeSource = await readFile("src/app/api/bookings/route.ts", "utf8");
  const hookSource = await readFile("src/lib/booking/useSecureBooking.ts", "utf8");
  const sent = [...routeSource.matchAll(/next: "([a-zA-Z]+)" as const/g)].map((m) => m[1]!);
  ok("the bookings route sends no next value at all, so this guard reads nothing", sent.length >= 3);
  for (const value of [...new Set(sent)]) {
    ok(
      `/api/bookings can answer next:"${value}" and lib/booking/useSecureBooking.ts does not handle it, ` +
        "so that answer falls through to \"nothing has been charged\"",
      hookSource.includes(`data.next === "${value}"`) || value === "awaitingTeam"
    );
  }
  // awaitingTeam is the else, so it is exempt above — but only because it IS
  // the else. If the fallback ever stops being awaitingTeam this is wrong.
  ok(
    "the hook's fallback is no longer the awaiting-team result, so an unknown answer now means something else",
    /else \{\s*setResult\(\{ kind: "awaitingTeam"/.test(hookSource)
  );
  // And nothing may branch on a value the route cannot send. A dead branch is
  // what disguised the missing one.
  for (const dead of ["payDeposit"]) {
    ok(
      `the hook still branches on next:"${dead}", which /api/bookings never sends — a branch for an ` +
        "answer that cannot arrive is what made the page look like it handled success",
      !hookSource.includes(`"${dead}"`)
    );
  }
}

// EVERY RESULT THAT WANTS MONEY MUST OFFER SOMEWHERE TO PAY.
//
// "Somewhere" is not the same thing for both. payLink hands over a URL, so it
// needs an action. payPal mounts PayPal's own buttons under the copy, so it
// must NOT have an action: a button of ours beside PayPal's would be a second
// thing to press that does nothing.
const payLink = resultCopy(
  { kind: "payLink", reference: "EE-1", paymentLink: "https://paypal.test/b", amountUsd: 50 },
  { productTitle: "a shoot" }
);
const payPal = resultCopy(
  {
    kind: "payPal",
    reference: "EE-1",
    orderId: "ORDER1",
    clientId: "CLIENT1",
    amountUsd: 50,
    moneyMode: "paid",
    sandbox: false,
  },
  { productTitle: "a shoot" }
);
ok(
  "the paying-result list no longer covers every paying kind",
  PAYING_RESULT_KINDS.length === 2 &&
    PAYING_RESULT_KINDS.includes("payPal") &&
    PAYING_RESULT_KINDS.includes("payLink")
);
ok(
  "the payment-link result offers no link to pay",
  payLink.action !== undefined && payLink.action.href.startsWith("https://")
);
ok("the payment-link result's button has no label", (payLink.action?.label ?? "").length > 0);
ok(
  "the PayPal result carries an action link beside PayPal's own buttons, which is a second thing to " +
    "press that does nothing",
  payPal.action === undefined
);
ok(
  "the PayPal result does not say what the deposit is, so the amount is only inside PayPal's button",
  payPal.body.some((line) => line.includes("50"))
);
// A sandbox payment must say so, or a test is indistinguishable from a real one.
const sandboxCopy = resultCopy(
  {
    kind: "payPal",
    reference: "EE-1",
    orderId: "ORDER1",
    clientId: "CLIENT1",
    amountUsd: 50,
    moneyMode: "paid",
    sandbox: true,
  },
  { productTitle: "a shoot" }
);
ok(
  "a sandbox PayPal result reads exactly like a live one, so a test payment can be mistaken for a real one",
  sandboxCopy.body.some((line) => /TEST/i.test(line)) && !payPal.body.some((line) => /TEST/i.test(line))
);
// And the one that is NOT a payment must not grow a button.
ok(
  "the awaiting-team result offers a button, which implies a payment that is not happening",
  resultCopy({ kind: "awaitingTeam", reference: "EE-1" }, { productTitle: "a shoot" })
    .action === undefined
);

// ---------------------------------------------------------------------------
// THE PAGE PAYPAL SENDS THEM BACK TO, ALSO SHARED.
//
// Nothing about payment state comes from the URL: the row decides. So the
// heading is asserted against the row, state by state, and the only state
// allowed to congratulate is the one a person put the booking into.
//
// PROVEN by changing the heading to a constant "Your date is confirmed" — red
// on every non-confirmed state. Then reverted.
// ---------------------------------------------------------------------------
const returnRows: [string, string | null][] = [
  ["confirmed", "captured"],
  ["held", "authorized"],
  ["checking", "authorized"],
  ["awaitingDeposit", null],
  ["declined", null],
  ["cancelled", null],
];
for (const [status, depositStatus] of returnRows) {
  const view = shapeReturnView({
    reference: "EE-1234",
    status,
    deposit_status: depositStatus,
    deposit_amount: 50,
    starts_at: null,
    slot_label: null,
    journey_snapshot: [{ title: "Rooftop shoot" }],
  });
  ok(
    `the return page congratulates a ${status} booking`,
    view.copy.isConfirmed || !claimsConfirmation(view.heading)
  );
  ok(
    `the return page's heading claims a confirmation a ${status} row does not support`,
    view.heading.includes("confirmed") === view.copy.isConfirmed
  );
  // And "charged" must follow the state rather than the redirect.
  ok(
    `the return page says a ${status} deposit was charged when the state says otherwise`,
    view.depositStatusLabel === (view.copy.charged ? "charged" : "not charged")
  );
}
// A row with no deposit figure says nothing about a deposit at all.
ok(
  "a booking with no deposit figure still gets a deposit line on the return page",
  shapeReturnView({ reference: "EE-1", status: "checking", deposit_amount: null }).depositStatusLabel === null
);
// A snapshot that is not an array, or carries no title, must not crash or
// invent a product name.
ok(
  "a malformed journey snapshot breaks the return page",
  shapeReturnView({ reference: "EE-1", status: "checking", journey_snapshot: "nonsense" }).title ===
    "Your booking"
);
ok(
  "the missing-booking copy claims a confirmation",
  !claimsConfirmation(missingBookingCopy("EE-1234").body.join(" ")) &&
    missingBookingCopy("EE-1234").body.some((line) => line.includes("EE-1234"))
);

// Both brands' return pages must read the shared shaping rather than the row.
for (const file of [
  "src/app/[locale]/(site)/secure/return/page.tsx",
  "src/app/flying-dresses/secure/return/page.tsx",
]) {
  const text = await readFile(file, "utf8");
  ok(`${file} does not use the shared return-view loader`, text.includes("loadReturnView("));
  ok(
    `${file} queries the reservations table itself instead of going through the shared loader`,
    !text.includes('.from("reservations")')
  );
  ok(
    `${file} writes its own confirmation heading instead of reading the shared one`,
    text.includes("booking.heading")
  );
}

// ---------------------------------------------------------------------------
// N. The time on a booking says whether it is a slot or an ask.
//
// THE BUG THIS REPLACES. Both brands' forms used to compute:
//
//     slotLabel = choice === OTHER_TIME ? otherTime.trim() : choice
//
// so a customer who typed "7:30 AM" because none of the listed times suited
// them produced a booking whose time field read "7:30 AM" — indistinguishable
// from a booking that had picked 7:30 AM off the page, which no product
// offers. The desk cannot confirm what it cannot tell apart.
//
// Every assertion below was watched fail against that version.
// ---------------------------------------------------------------------------
{
  const slots = ["6:00 AM", "9:00 AM", "1:00 PM"];

  // A listed slot goes through untouched: it IS what the business offered.
  ok(
    "a listed slot is rewritten instead of passed through",
    slotLabelFor({ slots, choice: "9:00 AM", customTime: "ignored" }) === "9:00 AM"
  );

  // The one that matters. A typed time must not read like a listed one.
  const asked = slotLabelFor({ slots, choice: CUSTOM_TIME, customTime: " 7:30 AM " });
  ok("a time we do not offer is recorded as though we offered it", asked !== "7:30 AM");
  ok("a requested time does not say it is a request", /request/i.test(asked));
  ok("a requested time loses the time that was asked for", asked.includes("7:30 AM"));
  ok("markCustomTime and slotLabelFor disagree", asked === markCustomTime("7:30 AM"));

  // A product listing no times has nothing for a preference to be "other"
  // than, so the preference is not marked as a request against an empty list.
  ok(
    "a free-text preference on a product with no slots is marked as a refused request",
    slotLabelFor({ slots: [], choice: "", customTime: "sunset" }) === "sunset"
  );

  // An empty ask produces an empty label, not the suffix on its own.
  ok(
    "an unanswered custom time still writes the request suffix",
    slotLabelFor({ slots, choice: CUSTOM_TIME, customTime: "   " }) === ""
  );

  // The gate: a product that lists times needs one answered.
  ok("a product with slots lets an unanswered time through", !slotReady({ slots, choice: "", customTime: "" }));
  ok(
    "choosing 'another time' without typing one is accepted",
    !slotReady({ slots, choice: CUSTOM_TIME, customTime: " " })
  );
  ok("a listed slot is refused by the gate", slotReady({ slots, choice: "6:00 AM", customTime: "" }));
  ok("a product with no slots is blocked by the gate", slotReady({ slots: [], choice: "", customTime: "" }));

  // The live rooftop product really does hold all three times in ONE Studio
  // row, tab included. A filter passed that through as a single button.
  ok(
    "a comma-pasted Studio row is not split into separate times",
    normaliseSlots(["\t6:00 AM, 9:00 AM, 1:00 PM"]).join("|") === "6:00 AM|9:00 AM|1:00 PM"
  );
  ok("normaliseSlots keeps a duplicate time", normaliseSlots(["9:00 AM", "9:00 am"]).length === 1);
  ok("normaliseSlots trusts a non-array", normaliseSlots("6:00 AM").length === 0);
  ok("normaliseSlots keeps an empty entry", normaliseSlots(["", "  ", "6:00 AM"]).length === 1);
}

// ---------------------------------------------------------------------------
// N+1. NO SLOT IS EVER SHOWN UNAVAILABLE FOR A REASON WE CANNOT NAME.
//
// There is no capacity, booking-limit or availability system in this
// codebase: `timeSlots` is a list of strings and nothing counts against it.
// So the only honest unavailable state is a time that has already gone in
// Cairo today. These assertions exist because the tempting next commit is a
// `disabled` that means "probably busy", which costs a real booking and tells
// a customer something nobody knows.
// ---------------------------------------------------------------------------
{
  ok("slotMinutes misreads a morning time", slotMinutes("6:00 AM") === 360);
  ok("slotMinutes misreads an afternoon time", slotMinutes("1:00 PM") === 780);
  ok("slotMinutes misreads noon", slotMinutes("12:00 PM") === 720);
  ok("slotMinutes misreads midnight", slotMinutes("12:00 AM") === 0);
  ok("slotMinutes misreads a 24-hour time", slotMinutes("17:30") === 1050);
  // The business writes "Sunrise" and "Golden hour" into this field. An
  // unreadable label must never be hidden, at any hour of the day.
  ok("slotMinutes invents a time for a worded slot", slotMinutes("Sunrise") === null);

  const now = new Date("2026-12-08T12:00:00Z"); // 14:00 in Cairo
  ok("cairoToday reads the wrong day", cairoToday(now) === "2026-12-08");

  ok(
    "a time already past today is still offered",
    slotHasPassed({ slot: "6:00 AM", dateIso: "2026-12-08", now })
  );
  ok(
    "a time still to come today is hidden",
    !slotHasPassed({ slot: "6:00 PM", dateIso: "2026-12-08", now })
  );
  // The grace window: at 14:00 Cairo the 1:00 PM slot is 30 minutes gone and
  // is the boundary case, so it is asserted rather than assumed.
  ok(
    "the grace window does not expire",
    slotHasPassed({ slot: "1:00 PM", dateIso: "2026-12-08", now })
  );
  ok(
    "a slot inside the grace window is already withdrawn",
    !slotHasPassed({ slot: "1:45 PM", dateIso: "2026-12-08", now })
  );
  // The three that would each silently cost bookings.
  ok(
    "a slot on a FUTURE date is disabled",
    !slotHasPassed({ slot: "6:00 AM", dateIso: "2026-12-09", now })
  );
  ok(
    "a slot is disabled before a date is even chosen",
    !slotHasPassed({ slot: "6:00 AM", dateIso: "", now })
  );
  ok(
    "a worded slot is disabled by the clock",
    !slotHasPassed({ slot: "Sunrise", dateIso: "2026-12-08", now })
  );
}

{
  // The booking summary prints the date back to the customer. Parsing a
  // date-only string gives midnight UTC, so formatting it in any timezone
  // west of Greenwich prints the DAY BEFORE the one in the date field — for
  // every customer in the Americas, on the screen where they check their
  // booking before paying.
  ok("a date is printed back as the raw input", formatBookingDate("2027-01-20") === "20 January 2027");
  ok("the first of a month is printed with a leading zero", formatBookingDate("2027-03-01") === "1 March 2027");
  ok("an unset date is printed as Invalid Date", formatBookingDate("") === "");
  ok("a malformed date is printed as Invalid Date", formatBookingDate("not-a-date") === "");
  ok("an impossible date is accepted", formatBookingDate("2027-13-45") === "");
}

// ---------------------------------------------------------------------------
// N+2. Both brands derive the time the same way, and the form sends no money.
// ---------------------------------------------------------------------------
{
  const hook = readFileSync("src/lib/booking/useSecureBooking.ts", "utf8");
  const dialog = readFileSync("src/components/SecureDateButton.tsx", "utf8");
  const fdForm = readFileSync("src/app/flying-dresses/_components/SecureBookingFields.tsx", "utf8");

  for (const [file, text] of [
    ["useSecureBooking.ts", hook],
    ["SecureDateButton.tsx", dialog],
  ] as const) {
    ok(`${file} computes its own slot label instead of using slotLabelFor`, text.includes("slotLabelFor("));
    ok(`${file} has its own readiness rule for the time`, text.includes("slotReady("));
  }

  // The request carries WHICH extra and WHICH dress, never what they cost.
  // A price in the body is a price a crafted request could change.
  //
  // Asserted first: that the slice reaches the END of the body. Without this
  // the loop below reads whatever prefix bodyOf happened to return and finds
  // nothing wrong in it, which is how it passed on a body containing
  // amountCents. "extras" is the last field in the object.
  const requestBody = bodyOf(hook);
  ok("the request-body slice stops before the end of the body", requestBody.includes("extras:"));
  ok("the request-body slice stops before the guest fields", requestBody.includes("guestEmail:"));
  for (const field of ["amountCents", "priceUsd", "totalCents", "bookingTotalCents"]) {
    ok(
      `the booking request body carries ${field}, which the server must own`,
      !new RegExp(`${field}\\s*[:,]`).test(requestBody)
    );
  }

  // The honest-availability rule, as text. If a later change wants to say one
  // of these, it needs a real availability system first — and this guard is
  // where it should fail until there is one.
  // withoutComments, because the first version of this guard failed on the
  // comment at the top of that file EXPLAINING that no slot is ever shown as
  // booked out. A guard that reads prose about the rule rather than the code
  // implementing it is the trap CLAUDE.md section 4 describes, pointing the
  // other way: it must read what a visitor could actually be shown.
  const fdVisible = withoutComments(fdForm);
  ok("stripping comments left nothing to check", fdVisible.includes("fd-swatch"));
  ok(
    "stripping comments did not remove the explanatory prose",
    !fdVisible.includes("WHY NO SLOT IS EVER SHOWN")
  );
  for (const claim of ["sold out", "fully booked", "booked out", "no longer available"]) {
    ok(
      `the Flying Dresses form claims "${claim}", which nothing in this codebase knows`,
      !fdVisible.toLowerCase().includes(claim)
    );
  }
}

/**
 * Source with its comments removed, so a guard reads code and not the note
 * above it. Crude on purpose: a "//" inside a string literal would be cut
 * too, which costs nothing here because every assertion using this checks for
 * the ABSENCE of a phrase, and cutting more can only make it pass. The two
 * assertions beside the call prove the stripping did something and did not
 * strip everything.
 */
function withoutComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/^\s*\/\/.*$/gm, " ");
}

/**
 * The request body literal, found by MATCHING BRACES rather than by hunting
 * for the first "})," after it.
 *
 * The first version did the latter, and the first "})," in that body is
 * inside `slotLabelFor({ ... })` on its fourth line — so it read three fields
 * and declared the other nine clean. It passed with `amountCents: 4975`
 * sitting in the middle of the body, which is the precise failure CLAUDE.md
 * section 4 is about: a check that passes on the broken code checks nothing.
 * It was found by breaking the code on purpose and noticing the check did not
 * care.
 *
 * Returning "" rather than a sentinel on failure would make every caller pass
 * vacuously, so a missing body is itself reported.
 */
function bodyOf(hookSource: string): string {
  const marker = "body: JSON.stringify(";
  const start = hookSource.indexOf(marker);
  ok("the booking hook no longer posts a JSON body this guard can read", start !== -1);
  if (start === -1) return "amountCents:";

  const open = hookSource.indexOf("{", start + marker.length);
  ok("the booking request body is not an object literal", open !== -1);
  if (open === -1) return "amountCents:";

  let depth = 0;
  for (let i = open; i < hookSource.length; i += 1) {
    const ch = hookSource[i];
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) return hookSource.slice(open, i + 1);
    }
  }
  ok("the booking request body has unbalanced braces", false);
  return "amountCents:";
}

if (errors.length > 0) {
  console.error(`\ncheck-booking: ${errors.length} problem(s)\n`);
  for (const e of errors) console.error(`  ✗ ${e}`);
  console.error("");
  process.exit(1);
}
console.log(
  "check-booking: ok — no payment event can confirm a booking, every pre-capture state says nothing is charged, " +
    "a product with no deposit figure shows no button, no booking surface promises a reply window, " +
    "an outfit can neither carry a price nor be invented by a request, " +
    "and the Egyptologist guide costs $40 once per booking \u2014 never per guest, never from the browser, " +
    "never on a product that does not offer one \u2014 with any language but English stored as a request."
);
