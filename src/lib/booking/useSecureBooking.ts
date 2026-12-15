"use client";

import { useState } from "react";
import type { PaymentMode } from "./wording";
import { slotLabelFor, slotReady } from "./slots";

/**
 * THE BOOKING FORM'S BEHAVIOUR, WITH NO MARKUP IN IT.
 *
 * =========================================================================
 * WHY THIS EXISTS
 * =========================================================================
 * Two brands now take a deposit, each in its own chrome: Egypt Eye in
 * Tailwind utilities, Flying Dresses in the `fd-` classes of its brand.css,
 * which is the whole reason the hand-off existed for as long as it did.
 *
 * The obvious way to get a second one is to copy the form and restyle it.
 * That would give this codebase two implementations of the one sequence that
 * decides whether a customer is sent to PayPal, sent a payment link, or told
 * a human will come back, and the second copy would drift the first time a
 * field or a branch changed on one side only.
 *
 * So the behaviour lives here, once, and the brands own nothing but their
 * markup. What a presentational component gets is state, a submit, and a
 * verdict. It cannot change what the submit does, because it cannot see it.
 *
 * NOTHING HERE DECIDES MONEY. It posts to /api/bookings and reports what came
 * back. The deposit percentage, the price and whether a product is bookable
 * at all are productRail()'s answers, resolved on the server before this
 * component is ever rendered. CLAUDE.md section 5.
 */

/**
 * WHAT THE BOOKING ROUTE CAN SAY, AND THE BUG THAT COMES FROM GUESSING.
 *
 * /api/bookings returns exactly four `next` values: "payLink",
 * "awaitingTeam" (twice, for two different reasons) and "payPal". That is the
 * whole set, and `payPal` is the SUCCESS case — an order exists at PayPal and
 * the browser is handed the order id and the client id so it can mount
 * PayPal's own buttons.
 *
 * This type used to list a `payDeposit` kind with an approvalUrl, and the
 * hook used to branch on it. The route has never returned that. So the
 * success case fell through the final `else` into "your request is with our
 * team. Nothing has been charged", on a booking where a real PayPal order had
 * just been created for a real amount.
 *
 * It shipped that way on Egypt Eye's /secure/[type]/[slug] page before this
 * hook existed, and I copied the branch faithfully into Flying Dresses, which
 * is how one page's old bug became two. It was found by the owner making a
 * test booking: reference EE-09A7C71C, PayPal order 108160489P543715A,
 * $49.75, order created, customer told nothing had been charged and given no
 * way to pay.
 *
 * `payDeposit` is gone rather than left beside the fix, because a branch for
 * a value that is never sent is what made the page look like it handled
 * success. scripts/check-booking.mts now asserts this union against the
 * route's own `next:` literals, so the next value added there fails until it
 * is handled here.
 */
export type SecureBookingResult =
  | { kind: "payLink"; reference: string; paymentLink: string; amountUsd: number }
  | {
      kind: "payPal";
      reference: string;
      orderId: string;
      clientId: string;
      amountUsd: number;
      /** "paid" or "hold" — chooses the customer's wording. */
      moneyMode: PaymentMode;
      /** So a test payment can never be mistaken for a real one. */
      sandbox: boolean;
    }
  | { kind: "awaitingTeam"; reference: string; notice?: string };

export type SecureBookingFields = {
  startsAt: string;
  /**
   * Which listed slot was picked, or CUSTOM_TIME for "none of these".
   *
   * Empty on a product with no slots, where the only answer possible is the
   * free-text one below.
   */
  slotChoice: string;
  /** A time the customer typed, used when slotChoice is CUSTOM_TIME. */
  customTime: string;
  people: number;
  guestName: string;
  guestEmail: string;
  guestPhone: string;
  notes: string;
  /**
   * Outfit id -> how many, by the SAME contract the Egypt Eye booking dialog
   * already uses. The request carries ids and counts; the names, photographs
   * and availability are read off the product on the server, so a crafted
   * body cannot write its own wording onto a booking. A map rather than a
   * list because a group of three really does order two Cherry and one Navy,
   * and OutfitPicker has been taking that shape since it was written.
   * See lib/booking/outfits.ts.
   */
  outfits: Record<string, number>;
  /**
   * Extra label -> how many. Priced on the server from the product, never
   * from here: route.ts rebuilds every line from the quote rather than from
   * the request, so a tampered price cannot reach a total.
   * CLAUDE.md section 5.
   */
  extras: Record<string, number>;
};

/**
 * A count map as the pairs the wire shape wants, dropping anything zero or
 * negative. Sorted so two identical selections produce an identical body,
 * which makes the request diffable when a booking is being chased down.
 */
function countsToList(counts: Record<string, number>): [string, number][] {
  return Object.entries(counts)
    .filter(([, n]) => Number.isFinite(n) && n > 0)
    .map(([name, n]): [string, number] => [name, Math.floor(n)])
    .sort((a, b) => a[0].localeCompare(b[0]));
}

const EMPTY: SecureBookingFields = {
  startsAt: "",
  slotChoice: "",
  customTime: "",
  people: 1,
  guestName: "",
  guestEmail: "",
  guestPhone: "",
  notes: "",
  outfits: {},
  extras: {},
};

export function useSecureBooking({
  productType,
  productSlug,
  slots = [],
}: {
  productType: "photoshoot" | "experience";
  productSlug: string;
  /**
   * The product's listed times, already normalised by the caller.
   *
   * Defaulted to empty so a form that does not offer slots — Egypt Eye's
   * /secure page, today — keeps its free-text behaviour untouched: with no
   * slots, slotLabelFor returns whatever was typed and slotReady is
   * satisfied, which is exactly what it did before this argument existed.
   */
  slots?: readonly string[];
}) {
  const [form, setForm] = useState<SecureBookingFields>(EMPTY);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /**
   * The phone authority's verdict, held so this gate can refuse an unusable
   * number instead of quietly sending none. A rejected number reaches the
   * parent as the empty string, so without this a booking could be taken with
   * no way to ring the guest about it, which is the one thing that field
   * exists to prevent.
   */
  const [phoneProblem, setPhoneProblem] = useState<string | null>(null);
  const [result, setResult] = useState<SecureBookingResult | null>(null);
  /**
   * What the SERVER said after PayPal reported a payment, held here rather
   * than in either form so both brands say the same thing about money.
   *
   * The message is not composed here and must not be: it comes from
   * stateCopy() via the capture route, which is the one authority on what a
   * booking in a given state may be told, and which check-booking asserts
   * never claims a confirmation. A form inventing its own "paid!" line is
   * exactly the failure docs/booking-deposits.md exists to prevent.
   */
  const [settled, setSettled] = useState<{ message: string; pending: boolean } | null>(null);

  const set = <K extends keyof SecureBookingFields>(key: K, value: SecureBookingFields[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  /**
   * Set one count. Zero removes the key rather than storing a zero, so the
   * wire shape never carries a line nobody ordered.
   *
   * Clamped here rather than trusted from the control, because a negative
   * quantity on an extra is a negative line on a bill.
   */
  const setCount = (key: "outfits" | "extras", name: string, quantity: number) =>
    setForm((f) => {
      const next = { ...f[key] };
      const n = Math.floor(quantity);
      if (!Number.isFinite(n) || n <= 0) delete next[name];
      else next[name] = n;
      return { ...f, [key]: next };
    });

  /** On becomes one, off becomes absent. */
  const toggleCount = (key: "outfits" | "extras", name: string) =>
    setForm((f) => {
      const next = { ...f[key] };
      if ((next[name] ?? 0) > 0) delete next[name];
      else next[name] = 1;
      return { ...f, [key]: next };
    });

  // An empty phone is fine: it is offered, not demanded.
  const ready =
    form.startsAt.trim() !== "" &&
    // A product that lists times needs one of them answered, and "another
    // time" needs the time. Without this the button sends a booking whose
    // only time information is that the customer wanted a different one.
    slotReady({ slots, choice: form.slotChoice, customTime: form.customTime }) &&
    form.guestName.trim() !== "" &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.guestEmail.trim()) &&
    !phoneProblem;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!ready || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const response = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // The wire shape the route already accepts. outfitIds and extraLabels
        // are translated here rather than held in the route's shape, so the
        // form's state stays about what the customer picked and the request
        // stays what the server validates.
        body: JSON.stringify({
          productType,
          productSlug,
          startsAt: form.startsAt,
          // Derived, never typed straight through: slotLabelFor is what marks
          // a time we do not offer as a request rather than a slot.
          slotLabel: slotLabelFor({ slots, choice: form.slotChoice, customTime: form.customTime }),
          people: form.people,
          guestName: form.guestName,
          guestEmail: form.guestEmail,
          guestPhone: form.guestPhone,
          notes: form.notes,
          outfits: countsToList(form.outfits).map(([id, quantity]) => ({ id, quantity })),
          extras: countsToList(form.extras).map(([label, quantity]) => ({ label, quantity })),
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data?.error ?? "Something went wrong. Please try again, or message us on WhatsApp.");
        return;
      }
      if (data.next === "payLink" && data.deposit?.paymentLink) {
        setResult({
          kind: "payLink",
          reference: data.reference,
          paymentLink: data.deposit.paymentLink,
          amountUsd: data.deposit.amountUsd,
        });
        return;
      }
      // THE SUCCESS CASE. An order exists at PayPal; the browser mounts
      // PayPal's buttons against it. Every field is required: without the
      // order id and client id the buttons cannot be built, and falling
      // through to "nothing has been charged" on a live order is the bug
      // this branch exists to end.
      if (data.next === "payPal" && data.deposit?.orderId && data.deposit?.clientId) {
        setResult({
          kind: "payPal",
          reference: data.reference,
          orderId: data.deposit.orderId,
          clientId: data.deposit.clientId,
          amountUsd: data.deposit.amountUsd,
          moneyMode: data.deposit.moneyMode,
          sandbox: Boolean(data.deposit.sandbox),
        });
      } else {
        setResult({ kind: "awaitingTeam", reference: data.reference, notice: data.notice });
      }
    } catch {
      setError("We could not reach the server. Please check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  /** Handed to PayPalDepositButtons as onSettled. */
  const markSettled = (outcome: { state: string; message: string; pending?: boolean }) =>
    setSettled({ message: outcome.message, pending: Boolean(outcome.pending) });

  return {
    form,
    set,
    setCount,
    toggleCount,
    /** The time as it will be written onto the booking, for the summary. */
    slotLabel: slotLabelFor({ slots, choice: form.slotChoice, customTime: form.customTime }),
    submitting,
    error,
    phoneProblem,
    setPhoneProblem,
    result,
    settled,
    markSettled,
    ready,
    submit,
  };
}
