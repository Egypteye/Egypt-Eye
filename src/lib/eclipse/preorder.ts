/**
 * Validating an ECLIPSE READY 2027 pre-order, away from the route.
 *
 * Pure and free of `server-only`, so scripts/check-eclipse-preorder.mts can run
 * it (CLAUDE.md §6). The route only adds the storage and the email.
 *
 * THE RULE THIS FILE EXISTS FOR. A pre-order names a product by id, never by
 * name or price. The product name, the currency and the price note are all
 * looked up from the config, so a request cannot change what the team is told
 * it is buying.
 */

import { ECLIPSE_PRODUCTS, ECLIPSE_CAMPAIGN } from "@/content/eclipseReady2027";

export const AIRPORTS = ["cairo", "luxor", "other"] as const;
export type Airport = (typeof AIRPORTS)[number];

export const MAX_QUANTITY = 10;

export type PreorderInput = {
  packageId?: unknown;
  quantity?: unknown;
  name?: unknown;
  email?: unknown;
  phone?: unknown;
  arrivalDate?: unknown;
  airport?: unknown;
  airportOther?: unknown;
  flightNumber?: unknown;
  notes?: unknown;
};

export type PreorderResolved = {
  packageId: string;
  packageName: string;
  priceNote: string;
  quantity: number;
  name: string;
  email: string;
  phone: string;
  arrivalDate: string;
  airport: Airport;
  airportLabel: string;
  flightNumber?: string;
  notes?: string;
};

export type PreorderResult = { ok: true; value: PreorderResolved } | { ok: false; error: string };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const FLIGHT_RE = /^[A-Za-z0-9 -]{1,20}$/;

function clean(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/** Returns true when `value` is a real calendar date in YYYY-MM-DD form. */
export function isRealDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/**
 * `today` is passed in, never read from the clock here, so the rule can be
 * tested. Arrival must be after today and before the end of 2028, which covers
 * the eclipse and the trips either side of it.
 */
export function validatePreorder(input: PreorderInput, today: string): PreorderResult {
  const packageId = clean(input.packageId, 60);
  const product = ECLIPSE_PRODUCTS.find((p) => p.id === packageId);
  if (!product) return { ok: false, error: "Choose one of the two protection kits." };

  const quantity = typeof input.quantity === "number" ? input.quantity : Number(clean(input.quantity, 4));
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
    return { ok: false, error: `Choose a quantity between 1 and ${MAX_QUANTITY}.` };
  }

  const name = clean(input.name, 200);
  if (!name) return { ok: false, error: "Please tell us your full name." };

  const email = clean(input.email, 200);
  if (!EMAIL_RE.test(email)) return { ok: false, error: "Please give us a valid email address." };

  const phone = clean(input.phone, 40);
  if (phone.replace(/\D/g, "").length < 8) {
    return { ok: false, error: "Please give us a WhatsApp or phone number with the country code." };
  }

  const arrivalDate = clean(input.arrivalDate, 10);
  if (!isRealDate(arrivalDate)) return { ok: false, error: "Please choose your arrival date in Egypt." };
  if (arrivalDate <= today || arrivalDate > "2028-12-31") {
    return { ok: false, error: "Please choose an arrival date after today, up to the end of 2028." };
  }

  const airport = clean(input.airport, 20) as Airport;
  if (!(AIRPORTS as readonly string[]).includes(airport)) {
    return { ok: false, error: "Please choose your arrival airport." };
  }
  const airportOther = clean(input.airportOther, 120);
  if (airport === "other" && !airportOther) {
    return { ok: false, error: "Please tell us which airport you are arriving at." };
  }
  const airportLabel = airport === "cairo" ? "Cairo" : airport === "luxor" ? "Luxor" : airportOther;

  const flightNumber = clean(input.flightNumber, 20);
  if (flightNumber && !FLIGHT_RE.test(flightNumber)) {
    return { ok: false, error: "Please check the flight number (letters and numbers only)." };
  }

  const notes = clean(input.notes, 1000);

  return {
    ok: true,
    value: {
      packageId: product.id,
      packageName: product.name,
      priceNote: product.price.note ?? "Price confirmed when we reply",
      quantity,
      name,
      email,
      phone,
      arrivalDate,
      airport,
      airportLabel,
      flightNumber: flightNumber || undefined,
      notes: notes || undefined,
    },
  };
}

export { ECLIPSE_CAMPAIGN };
