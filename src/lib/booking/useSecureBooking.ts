"use client";

import { useState } from "react";
import type { PaymentMode } from "./wording";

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
  slotLabel: string;
  people: number;
  guestName: string;
  guestEmail: string;
  guestPhone: string;
  notes: string;
};

const EMPTY: SecureBookingFields = {
  startsAt: "",
  slotLabel: "",
  people: 1,
  guestName: "",
  guestEmail: "",
  guestPhone: "",
  notes: "",
};

export function useSecureBooking({
  productType,
  productSlug,
}: {
  productType: "photoshoot" | "experience";
  productSlug: string;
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

  // An empty phone is fine: it is offered, not demanded.
  const ready =
    form.startsAt.trim() !== "" &&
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
        body: JSON.stringify({ productType, productSlug, ...form }),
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
