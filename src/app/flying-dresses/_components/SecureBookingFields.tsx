"use client";

import { useMemo } from "react";
import { PhoneField } from "@/components/PhoneField";
import { useSecureBooking } from "@/lib/booking/useSecureBooking";
import { resultCopy } from "@/lib/booking/secureResultCopy";
import { PayPalDepositButtons } from "@/components/PayPalDepositButtons";
import type { PaymentMode } from "@/lib/booking/wording";
import {
  CUSTOM_TIME,
  CUSTOM_TIME_NOTE,
  cairoToday,
  formatBookingDate,
  slotHasPassed,
} from "@/lib/booking/slots";
import { formatUsd, type BookingExtra } from "@/lib/booking/extras";
import { formatCents, quoteDeposit, MAX_EXTRA_QUANTITY, type QuotableProduct } from "@/lib/booking/quote";
import {
  OUTFIT_INCLUDED_NOTE,
  outfitAllowance,
  womensDresses,
  type Outfit,
} from "@/lib/booking/outfits";
import { urgentCall, whatsappHref } from "@/content/flyingDresses";

/**
 * THE DEPOSIT FORM, IN THIS BRAND'S CHROME.
 *
 * =========================================================================
 * WHAT IS SHARED AND WHAT IS NOT
 * =========================================================================
 * Everything that decides anything is shared with Egypt Eye's form:
 *
 *   lib/booking/useSecureBooking.ts   the state, the gate, the POST, the
 *                                     reading of what came back
 *   lib/booking/secureResultCopy.ts   every sentence the customer reads
 *                                     afterwards, and which result gets a
 *                                     link on it
 *   lib/booking/slots.ts              what time goes on the booking, and how
 *                                     a time we do not offer is marked
 *   lib/booking/quote.ts              every figure below the fold
 *   lib/booking/outfits.ts            which dresses may be picked, how many
 *
 * What is not shared is this file: `fd-` classes instead of Tailwind
 * utilities, because Flying Dresses loads brand.css and no Tailwind at all.
 * That is the entire reason two components exist. If this file ever grows a
 * second opinion about what a booking means, the split has failed and the
 * opinion belongs upstream in one of the modules above.
 *
 * =========================================================================
 * THE TOTAL ON THIS PAGE IS A DISPLAY, NOT A PRICE
 * =========================================================================
 * quoteDeposit() runs here so the figure moves as the headcount and the
 * extras change — a customer deciding between two extras should not have to
 * submit to find out what they cost. It runs again on the server in
 * /api/bookings, from the Sanity product rather than from anything this form
 * sends, and THAT run is the price. The request carries which extras by
 * label and which dresses by id, never an amount, so there is no number in
 * the body for anyone to tamper with. CLAUDE.md section 5: one authority,
 * and no second answer computed beside it.
 *
 * =========================================================================
 * WHY NO SLOT IS EVER SHOWN AS "BOOKED OUT"
 * =========================================================================
 * Because nothing in this codebase knows that. `timeSlots` is a list of
 * strings on the product; no capacity, limit or ledger counts against it.
 * The only honest unavailable state is a time that has already passed in
 * Cairo today, which is what slotHasPassed() reports and all this renders.
 * Greying out a slot for any other reason would be the site inventing a
 * constraint — a lie to the customer and a booking lost for nothing.
 *
 * =========================================================================
 * THE WAY OUT, WHICH THIS BRAND ALREADY HAS A HOUSE STYLE FOR
 * =========================================================================
 * The enquiry form offers WhatsApp and a plain-text phone number when the
 * POST fails, on the reasoning that somebody whose form just failed has least
 * patience for a second route that might also fail. A checkout deserves that
 * more, not less: this is the screen where a visitor was ready to pay.
 */

type Props = {
  productType: "photoshoot" | "experience";
  productSlug: string;
  productTitle: string;
  /** The share taken online, so this page and the result screen agree. */
  depositPercent: number;
  /** How the deposit is taken — see lib/booking/wording.ts. */
  paymentMode: PaymentMode;
  /** The product's listed times, already normalised by the page. */
  slots: readonly string[];
  /** Priced extras, already normalised by the page. */
  extras: readonly BookingExtra[];
  /** The dresses this product can actually put someone in. */
  outfits: readonly Outfit[];
  /** Enough of the product for quoteDeposit to run. Prices only. */
  quotable: QuotableProduct;
  /** The site-wide deposit percentage, for the same reason. */
  sitePercent?: number | null;
};

export function SecureBookingFields({
  productType,
  productSlug,
  productTitle,
  depositPercent,
  paymentMode,
  slots,
  extras,
  outfits,
  quotable,
  sitePercent,
}: Props) {
  const {
    form,
    set,
    setCount,
    toggleCount,
    slotLabel,
    submitting,
    error,
    phoneProblem,
    setPhoneProblem,
    result,
    settled,
    markSettled,
    ready,
    submit,
  } = useSecureBooking({ productType, productSlug, slots });

  // Today in Cairo, not in the visitor's timezone. Someone booking from Los
  // Angeles at 23:00 is looking at tomorrow in Egypt, and their own clock
  // would offer them a date that has already gone.
  const today = useMemo(() => cairoToday(), []);
  const dresses = useMemo(() => womensDresses(outfits), [outfits]);

  const chosenExtras = useMemo(
    () =>
      Object.entries(form.extras)
        .filter(([, n]) => n > 0)
        .map(([label, quantity]) => ({ label, quantity })),
    [form.extras]
  );

  // The same function the server runs, on the same product. If it refuses,
  // the summary shows the selections and no money — never a guessed figure.
  const quote = useMemo(() => {
    const result = quoteDeposit(quotable, productType, { people: form.people, extras: chosenExtras }, sitePercent);
    return result.ok ? result.quote : null;
  }, [quotable, productType, form.people, chosenExtras, sitePercent]);

  // outfitAllowance reads the extras, so buying an extra dress immediately
  // makes room for another colour. Same call as the server's.
  const allowance = outfitAllowance(form.people, chosenExtras);
  const dressesChosen = Object.values(form.outfits).reduce((sum, n) => sum + (n > 0 ? n : 0), 0);
  const room = Math.max(0, allowance - dressesChosen);

  if (result) {
    const copy = resultCopy(result, { productTitle });
    return (
      <div className="fd-form-status" role="status">
        <p className="fd-display fd-h4" style={{ margin: "0 0 0.5rem" }}>
          {copy.heading}
        </p>
        {copy.body.map((paragraph) => (
          <p key={paragraph} style={{ margin: "0 0 0.75rem" }}>
            {paragraph}
          </p>
        ))}
        {copy.action ? (
          <a className="fd-btn" href={copy.action.href}>
            {copy.action.label}
          </a>
        ) : null}

        {/* PayPal's own buttons. The component is shared with Egypt Eye and
            only its furniture is restyled: the buttons themselves are an
            iframe PayPal controls, so there is nothing of this brand's to
            apply to them. Forking it to restyle three status messages would
            fork the code that talks to a payment SDK. */}
        {result.kind === "payPal" ? (
          settled ? (
            <p style={{ margin: "1.25rem 0 0" }} aria-live="polite">
              {settled.message}
            </p>
          ) : (
            <div style={{ marginTop: "1.25rem" }}>
              <PayPalDepositButtons
                orderId={result.orderId}
                clientId={result.clientId}
                reference={result.reference}
                amountUsd={result.amountUsd}
                onSettled={markSettled}
                noticeClassName="fd-note"
                noticeTitleClassName="fd-display fd-h4"
                mutedClassName="fd-muted"
                buttonClassName="fd-btn fd-btn-block"
                errorClassName="fd-error"
              />
            </div>
          )
        ) : null}
        <p className="fd-muted" style={{ margin: "0.75rem 0 0", fontSize: "var(--fd-step--1)" }}>
          {copy.footnote}
        </p>
      </div>
    );
  }

  return (
    // The top margin is the form's own: fd-form is a bare grid, so without it
    // the first label sat flush against whatever the page put above it.
    <form className="fd-form" style={{ marginTop: "2rem" }} onSubmit={submit} noValidate>
      {error ? (
        <div className="fd-form-status" data-tone="error" role="alert" tabIndex={-1}>
          <p style={{ margin: "0 0 0.75rem" }}>{error}</p>
          <a
            className="fd-btn fd-btn-ghost"
            href={whatsappHref(
              `Hello, I would like to book ${productTitle}. The form on your site would not send.`
            )}
            target="_blank"
            rel="noopener noreferrer"
          >
            Send it on WhatsApp instead
            <span className="fd-sr"> (opens in a new tab)</span>
          </a>
          <p style={{ margin: "0.75rem 0 0" }}>
            Or call us on{" "}
            <a href={`tel:${urgentCall.fallback.tel}`} className="fd-link">
              {urgentCall.fallback.display}
            </a>
            .
          </p>
        </div>
      ) : null}

      <div className="fd-form fd-form-2">
        <Field id="fd-secure-date" label="Your date" required>
          <input
            id="fd-secure-date"
            name="startsAt"
            type="date"
            // Cairo's today, so a date that has already passed where the
            // shoot happens cannot be picked at all.
            min={today}
            value={form.startsAt}
            onChange={(e) => set("startsAt", e.target.value)}
            required
          />
        </Field>

        <Field id="fd-secure-people" label="How many people" required>
          <input
            id="fd-secure-people"
            name="people"
            type="number"
            min={1}
            max={20}
            value={form.people}
            onChange={(e) => set("people", Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
          />
        </Field>
      </div>

      {/* ===================================================================
          THE TIME
          =================================================================== */}
      {slots.length > 0 ? (
        <fieldset className="fd-intent" style={{ marginTop: "1.75rem" }}>
          <legend className="fd-intent-legend">Choose your time</legend>

          <div className="fd-swatch-row">
            {slots.map((slot) => {
              const passed = slotHasPassed({ slot, dateIso: form.startsAt });
              const selected = form.slotChoice === slot;
              return (
                <button
                  key={slot}
                  type="button"
                  className="fd-swatch"
                  // aria-pressed, not a radio: these are toggle buttons and a
                  // screen reader should say "9:00 AM, pressed".
                  aria-pressed={selected}
                  disabled={passed}
                  onClick={() => set("slotChoice", selected ? "" : slot)}
                >
                  {slot}
                  {passed ? <span className="fd-sr"> (this time has passed today)</span> : null}
                </button>
              );
            })}

            <button
              type="button"
              className="fd-swatch"
              aria-pressed={form.slotChoice === CUSTOM_TIME}
              onClick={() => set("slotChoice", form.slotChoice === CUSTOM_TIME ? "" : CUSTOM_TIME)}
            >
              Need a different time?
            </button>
          </div>

          {/* Only the times that have actually gone are mentioned, and only
              when some have. Saying nothing is better than explaining a
              state nobody is looking at. */}
          {slots.some((slot) => slotHasPassed({ slot, dateIso: form.startsAt })) ? (
            <p className="fd-hint" style={{ marginTop: "0.6rem" }}>
              The greyed times have already passed today in Egypt. Pick another date for those.
            </p>
          ) : null}

          {form.slotChoice === CUSTOM_TIME ? (
            <div style={{ marginTop: "1rem" }}>
              <Field id="fd-secure-custom-time" label="The time you would like" hint={CUSTOM_TIME_NOTE} required>
                <input
                  id="fd-secure-custom-time"
                  name="customTime"
                  type="text"
                  inputMode="text"
                  placeholder="For example, 7:30 AM"
                  maxLength={60}
                  value={form.customTime}
                  onChange={(e) => set("customTime", e.target.value)}
                  required
                />
              </Field>
            </div>
          ) : null}
        </fieldset>
      ) : (
        // No times listed on this product, so the only honest question is an
        // open one. The same field, bound the same way.
        <div className="fd-form" style={{ marginTop: "1.75rem" }}>
          <Field
            id="fd-secure-custom-time"
            label="Time of day"
            hint="Sunrise, morning, sunset, if you have a preference."
          >
            <input
              id="fd-secure-custom-time"
              name="customTime"
              type="text"
              maxLength={60}
              value={form.customTime}
              onChange={(e) => set("customTime", e.target.value)}
            />
          </Field>
        </div>
      )}

      {/* ===================================================================
          THE DRESS
          =================================================================== */}
      {dresses.length > 0 ? (
        <fieldset className="fd-intent" style={{ marginTop: "1.75rem" }}>
          <legend className="fd-intent-legend">
            Choose your dress colour
            {allowance > 1 ? (
              <span className="fd-muted" style={{ textTransform: "none", letterSpacing: 0 }}>
                {" "}
                ({dressesChosen} of {allowance} chosen)
              </span>
            ) : null}
          </legend>

          <div className="fd-swatch-row">
            {dresses.map((dress) => {
              const quantity = form.outfits[dress.id] ?? 0;
              const selected = quantity > 0;
              const full = !selected && room === 0;
              return (
                <button
                  key={dress.id}
                  type="button"
                  className="fd-swatch"
                  aria-pressed={selected}
                  disabled={full}
                  onClick={() => toggleCount("outfits", dress.id)}
                >
                  {/* The dot is a swatch until a photograph exists, and the
                      wardrobe pages are where the garment is actually shown.
                      A dress with no hex gets its name alone rather than a
                      circle in a colour nobody measured. */}
                  {dress.hex ? (
                    <span
                      className="fd-swatch-dot"
                      style={{ backgroundColor: dress.hex }}
                      aria-hidden="true"
                    />
                  ) : null}
                  {dress.name}
                  {quantity > 1 ? ` ×${quantity}` : ""}
                </button>
              );
            })}
          </div>

          <p className="fd-hint" style={{ marginTop: "0.6rem" }}>{OUTFIT_INCLUDED_NOTE}</p>
          {room === 0 && dressesChosen > 0 && allowance > 1 ? (
            <p className="fd-hint">That is one for each guest. Remove one to swap it for another colour.</p>
          ) : null}
        </fieldset>
      ) : null}

      {/* ===================================================================
          THE EXTRAS
          =================================================================== */}
      {extras.length > 0 ? (
        <fieldset className="fd-intent" style={{ marginTop: "1.75rem" }}>
          <legend className="fd-intent-legend">Enhance your experience</legend>

          <div className="fd-intent-grid">
            {extras.map((extra) => {
              const quantity = form.extras[extra.label] ?? 0;
              const selected = quantity > 0;
              const inputId = `fd-extra-${slugifyLabel(extra.label)}`;
              // The quote's own line for this extra, when it is chosen.
              const line = quote?.lines.find((l) => l.kind === "extra" && l.label === extra.label);
              return (
                <div key={extra.label} className="fd-intent-option" data-selected={selected}>
                  <input
                    id={inputId}
                    type="checkbox"
                    checked={selected}
                    onChange={() => toggleCount("extras", extra.label)}
                  />
                  <span style={{ flex: 1 }}>
                    <label htmlFor={inputId} className="fd-intent-label" style={{ cursor: "pointer" }}>
                      {extra.label}
                    </label>
                    <span className="fd-intent-blurb">
                      {formatUsd(extra.priceUsd)}
                      {/* The figure for a chosen quantity is READ OFF THE
                          QUOTE, not multiplied here. priceUsd × quantity in a
                          component is a second answer about money, and the
                          note in check-quote.mts says so in as many words. */}
                      {line && quantity > 1 ? ` each · ${formatCents(line.amountCents)} for ${quantity}` : ""}
                      {" · settled with the balance, not charged by the deposit"}
                    </span>

                    {/* A stepper only on something already chosen. One under
                        every row on a solo booking is noise. */}
                    {selected ? (
                      <span style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginTop: "0.5rem" }}>
                        <button
                          type="button"
                          className="fd-btn fd-btn-ghost fd-btn-sm"
                          aria-label={`One fewer ${extra.label}`}
                          onClick={() => setCount("extras", extra.label, quantity - 1)}
                        >
                          −
                        </button>
                        <span aria-live="polite" style={{ minWidth: "1.5rem", textAlign: "center" }}>
                          {quantity}
                        </span>
                        <button
                          type="button"
                          className="fd-btn fd-btn-ghost fd-btn-sm"
                          aria-label={`One more ${extra.label}`}
                          disabled={quantity >= MAX_EXTRA_QUANTITY}
                          onClick={() => setCount("extras", extra.label, quantity + 1)}
                        >
                          +
                        </button>
                      </span>
                    ) : null}
                  </span>
                </div>
              );
            })}
          </div>
        </fieldset>
      ) : null}

      {/* ===================================================================
          WHO YOU ARE
          =================================================================== */}
      <div className="fd-form fd-form-2" style={{ marginTop: "1.75rem" }}>
        <Field id="fd-secure-name" label="Your name" required>
          <input
            id="fd-secure-name"
            name="guestName"
            autoComplete="name"
            maxLength={200}
            value={form.guestName}
            onChange={(e) => set("guestName", e.target.value)}
            required
          />
        </Field>

        <Field id="fd-secure-email" label="Email" required>
          <input
            id="fd-secure-email"
            name="guestEmail"
            type="email"
            inputMode="email"
            autoComplete="email"
            value={form.guestEmail}
            onChange={(e) => set("guestEmail", e.target.value)}
            required
          />
        </Field>

        <Field
          id="fd-secure-phone"
          label="Phone or WhatsApp"
          error={phoneProblem ?? undefined}
          hint="So we can reach you quickly if the date needs a conversation."
        >
          <PhoneField
            id="fd-secure-phone"
            showInlineError={false}
            value={form.guestPhone}
            onChange={(next, problem) => {
              set("guestPhone", next);
              setPhoneProblem(problem);
            }}
            inputLabel="Phone number"
          />
        </Field>

        <Field id="fd-secure-notes" label="Anything we should know" full>
          <textarea
            id="fd-secure-notes"
            name="notes"
            rows={3}
            maxLength={2000}
            value={form.notes}
            onChange={(e) => set("notes", e.target.value)}
          />
        </Field>
      </div>

      {/* ===================================================================
          THE SUMMARY
          =================================================================== */}
      <div className="fd-note" style={{ marginTop: "1.75rem" }} aria-live="polite">
        <p className="fd-display fd-h4" style={{ margin: "0 0 0.75rem" }}>
          Your booking so far
        </p>

        <ul className="fd-rate-row" style={{ marginBottom: quote ? "1rem" : 0 }}>
          <li>
            <span className="fd-rate-label">What</span>
            <span className="fd-rate-figure">{productTitle}</span>
          </li>
          <li>
            <span className="fd-rate-label">When</span>
            <span className="fd-rate-figure">
              {formatBookingDate(form.startsAt) || "Not chosen yet"}
              {slotLabel === "" ? "" : `, ${slotLabel}`}
            </span>
          </li>
          <li>
            <span className="fd-rate-label">Who</span>
            <span className="fd-rate-figure">
              {form.people} {form.people === 1 ? "person" : "people"}
            </span>
          </li>
        </ul>

        {/* Every figure is a quoteDeposit line. Nothing is added up here. */}
        {quote ? (
          <>
            <ul className="fd-rate-row">
              {quote.lines.map((line) => (
                <li key={`${line.kind}-${line.label}`}>
                  <span className="fd-rate-label">
                    {line.label}
                    {line.quantity > 1 ? ` × ${line.quantity}` : ""}
                  </span>
                  <span className="fd-rate-figure">{formatCents(line.amountCents)}</span>
                </li>
              ))}
              <li>
                <span className="fd-rate-label">Booking total</span>
                <span className="fd-rate-figure">{formatCents(quote.bookingTotalCents)}</span>
              </li>
              <li>
                <span className="fd-rate-label">
                  {quote.depositPercent}% deposit{paymentMode === "none" ? "" : ", paid online now"}
                </span>
                <span className="fd-rate-figure">{formatCents(quote.totalCents)}</span>
              </li>
            </ul>
            {quote.balanceCents > 0 ? (
              <p className="fd-muted" style={{ margin: "0.75rem 0 0", fontSize: "var(--fd-step--1)" }}>
                The remaining {formatCents(quote.balanceCents)} is settled with us directly and is never charged
                online.
              </p>
            ) : null}
          </>
        ) : null}

        {/* The dresses are listed by the name shown above, so the summary and
            the swatches cannot disagree about what was picked. */}
        {dressesChosen > 0 ? (
          <p className="fd-muted" style={{ margin: "0.75rem 0 0", fontSize: "var(--fd-step--1)" }}>
            Dresses:{" "}
            {dresses
              .filter((d) => (form.outfits[d.id] ?? 0) > 0)
              .map((d) => {
                const n = form.outfits[d.id] ?? 0;
                return n > 1 ? `${d.name} ×${n}` : d.name;
              })
              .join(", ")}
            .
          </p>
        ) : null}

        {form.slotChoice === CUSTOM_TIME && form.customTime.trim() !== "" ? (
          <p className="fd-muted" style={{ margin: "0.75rem 0 0", fontSize: "var(--fd-step--1)" }}>
            You have asked for a time we do not list. We will come back to you on whether we can do it.
          </p>
        ) : null}
      </div>

      <div className="fd-actions">
        <button className="fd-btn" type="submit" disabled={!ready || submitting}>
          {submitting ? "Sending…" : "Continue"}
        </button>
      </div>

      {/* Restated at the button, because this is the moment of commitment and
          it is the last thing read before pressing it. */}
      <p className="fd-hint" style={{ marginTop: "0.75rem" }}>
        {paymentMode === "none"
          ? "Pressing this does not charge you. It sends your request to our team."
          : `Pressing this does not charge you. The next step takes you to PayPal for the ${depositPercent}% deposit.`}
      </p>
    </form>
  );
}

/** A label as something that can be an id. Display never reads this. */
function slugifyLabel(label: string): string {
  return label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function Field({
  id,
  label,
  hint,
  error,
  required = false,
  full = false,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  full?: boolean;
  children: React.ReactNode;
}) {
  return (
    // alignContent: start, because .fd-field is a grid and a two-column row is
    // as tall as its tallest cell. Email sits beside the phone field, which
    // carries a hint, so without this the email input stretched to roughly
    // twice the height of every other input on the page.
    <div
      className={`fd-field${full ? " fd-field-full" : ""}`}
      style={{ alignContent: "start" }}
    >
      <label htmlFor={id}>
        {label}
        {required ? (
          <>
            {" "}
            <span aria-hidden="true">*</span>
            <span className="fd-sr"> (required)</span>
          </>
        ) : null}
      </label>
      {children}
      {hint ? <p className="fd-hint">{hint}</p> : null}
      {error ? (
        <p className="fd-error" id={`${id}-error`}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
