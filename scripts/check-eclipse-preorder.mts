/**
 * Guards the ECLIPSE READY 2027 pre-order.
 *
 * This page takes requests for a product that protects people's eyes, so the
 * failures that matter here are facts and wording, not errors. Four ways it
 * goes wrong, none of which fails a build:
 *
 *   1. A PRICE IS INVENTED. Prices are supplied by the owner, never guessed.
 *      A price typed into the config without being agreed is a commitment on a
 *      live site, so the config is checked for values that are not real prices.
 *
 *   2. A CERTIFICATION IS CLAIMED BEFORE THE DOCUMENTS ARE IN. A product may
 *      show certification details only when its record is "verified", and then
 *      every field must be filled in. A "pending" record must carry no detail,
 *      so nothing half-typed can leak onto the page.
 *
 *   3. THE PRODUCT COPY SAYS "CERTIFIED". Until supplier documentation has been
 *      checked, the glasses are not described as certified, approved or tested.
 *
 *   4. A PRE-ORDER IS CONFIRMED IN WORDS OR ORDER. The route must store the
 *      request before it sends the email, and it must not return an order
 *      number, a "confirmed" message or a payment reference.
 *
 * Plus the validator: the product comes from the config, the quantity is capped,
 * the arrival date must be in the future and the airport must be a real choice.
 */
import { readFileSync } from "node:fs";
import { validatePreorder, MAX_QUANTITY } from "../src/lib/eclipse/preorder";
import { ECLIPSE_PRODUCTS, ECLIPSE_CAMPAIGN, type CertificationRecord } from "../src/content/eclipseReady2027";

const errors: string[] = [];
const ok = (label: string, condition: boolean) => {
  if (!condition) errors.push(label);
};
const read = (path: string) => readFileSync(path, "utf8");

const TODAY = "2026-12-21";

// ---------------------------------------------------------------------------
// 1. The config: two products, real prices only, certification rules.

ok("exactly two products are offered", ECLIPSE_PRODUCTS.length === 2);
ok("the two products are the complete kit and eye protection only", ECLIPSE_PRODUCTS.map((p) => p.id).join(",") === "complete-kit,eye-protection");

const complete = ECLIPSE_PRODUCTS.find((p) => p.id === "complete-kit");
const eyes = ECLIPSE_PRODUCTS.find((p) => p.id === "eye-protection");
ok("the complete kit has the glasses, the smartphone filter and the attachment", complete?.includes.length === 3);
ok("eye protection is the glasses only", eyes?.includes.length === 1 && /glasses/i.test(eyes.includes[0]));

for (const p of ECLIPSE_PRODUCTS) {
  const amount = p.price.amount;
  // null = not yet agreed. A number must be a positive whole amount, never a
  // placeholder such as 0, a decimal typed in error or a negative value.
  ok(`${p.id}: price is unset or a real positive amount`, amount === null || (Number.isInteger(amount) && amount > 0));
}

const CERT_FIELDS: (keyof CertificationRecord)[] = [
  "manufacturer",
  "model",
  "applicableStandard",
  "testingLaboratory",
  "documentationReference",
];
for (const p of ECLIPSE_PRODUCTS) {
  const records: [string, CertificationRecord | null][] = [
    ["glasses", p.certification.glasses],
    ["filter", p.certification.filter],
  ];
  for (const [part, record] of records) {
    if (!record) continue;
    if (record.status === "verified") {
      ok(`${p.id} ${part}: a verified record has every field filled in`, CERT_FIELDS.every((f) => !!record[f]));
    } else {
      ok(`${p.id} ${part}: a pending record carries no certification detail`, CERT_FIELDS.every((f) => record[f] === null));
    }
  }
}

// The glasses are not described as certified in the product copy, until the
// supplier documentation has been checked. "Certified" is allowed only in the
// section heading that the brief itself specifies.
const productCopy = ECLIPSE_PRODUCTS.flatMap((p) => [p.name, p.summary, p.imageAlt, ...p.includes]).join(" \n ");
ok("product copy does not call the glasses certified", !/certified/i.test(productCopy));

ok("the availability note is either unset or a real message", ECLIPSE_CAMPAIGN.availabilityNote === null || ECLIPSE_CAMPAIGN.availabilityNote.length > 10);

// ---------------------------------------------------------------------------
// 2. The validator.

const good = {
  packageId: "complete-kit",
  quantity: 2,
  name: "Test Traveller",
  email: "traveller@example.com",
  phone: "+447700900123",
  arrivalDate: "2027-07-20",
  airport: "cairo",
  flightNumber: "MS 777",
  notes: "Please call before arrival",
};

const accepted = validatePreorder(good, TODAY);
ok("a complete valid pre-order is accepted", accepted.ok);
if (accepted.ok) {
  ok("the product name comes from the config, not the request", accepted.value.packageName === "Complete Eclipse Kit");
  ok("the airport label is resolved", accepted.value.airportLabel === "Cairo");
}

const fails = (label: string, input: Record<string, unknown>) => {
  const result = validatePreorder({ ...good, ...input }, TODAY);
  ok(label, !result.ok);
};

fails("an unknown product id is refused", { packageId: "camera-filter-pack" });
fails("a product name sent in place of an id is refused", { packageId: "Complete Eclipse Kit" });
fails("quantity 0 is refused", { quantity: 0 });
fails(`quantity ${MAX_QUANTITY + 1} is refused`, { quantity: MAX_QUANTITY + 1 });
fails("a fractional quantity is refused", { quantity: 1.5 });
fails("a blank name is refused", { name: "   " });
fails("a malformed email is refused", { email: "not-an-email" });
fails("a phone number that is too short is refused", { phone: "12345" });
fails("an arrival date that is not a real date is refused", { arrivalDate: "2027-02-30" });
fails("an arrival date in the past is refused", { arrivalDate: "2026-11-01" });
fails("an arrival date today is refused", { arrivalDate: TODAY });
fails("an arrival date far in the future is refused", { arrivalDate: "2030-01-01" });
fails("an unknown airport is refused", { airport: "hurghada" });
fails("'other airport' without a name is refused", { airport: "other", airportOther: "" });
fails("a flight number with symbols is refused", { flightNumber: "MS<777>" });

const other = validatePreorder({ ...good, airport: "other", airportOther: "Sharm El Sheikh" }, TODAY);
ok("'other airport' with a name is accepted", other.ok && other.value.airportLabel === "Sharm El Sheikh");

const noFlight = validatePreorder({ ...good, flightNumber: undefined, notes: undefined }, TODAY);
ok("flight number and notes are optional", noFlight.ok);

// ---------------------------------------------------------------------------
// 3. The route: refusal first, store before send, no confirmation wording.

const route = read("src/app/api/eclipse-preorder/route.ts");
ok("the route checks the honeypot", /body\.company/.test(route));
ok("the route is rate limited", /checkRateLimit\(/.test(route));
ok("the route refuses when pre-orders are closed", /preorderOpen/.test(route));
ok("the route validates before anything is stored or sent", route.indexOf("validatePreorder(") < route.indexOf("recordEnquiry("));
const storeAt = route.indexOf("recordEnquiry(");
const sendAt = route.indexOf("sendEmail(");
ok("the route stores the pre-order before sending the email", storeAt > 0 && sendAt > storeAt);
// Comments are stripped first, so an explanation of what the route must not say
// does not trip the check.
const routeCode = route.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
ok("the route does not return an order number, confirmation or payment reference", !/orderNumber|order_id|confirmed|paymentId|captureId/i.test(routeCode));

// The meta description is public search copy. It must not call the glasses certified.
const pageSource = read("src/app/[locale]/(site)/eclipse-ready-2027/page.tsx");
ok("the search description does not call the glasses certified", !/certified solar eclipse glasses/i.test(pageSource));

// The storage check must also list this route, so a future edit cannot drop
// the store-first rule for it without the check failing.
const storageCheck = read("scripts/check-enquiry-storage.mts");
ok("the enquiry storage check covers the eclipse route", /"eclipse-preorder"/.test(storageCheck));

if (errors.length > 0) {
  console.error(`check-eclipse-preorder: ${errors.length} problem(s)\n`);
  for (const e of errors) console.error(`  ✗ ${e}`);
  process.exit(1);
}
console.log(
  "check-eclipse-preorder: ok — two products, real prices only, certification shown only when verified, no product copy calls the glasses certified, the validator refuses bad input, and the route stores before it sends."
);
