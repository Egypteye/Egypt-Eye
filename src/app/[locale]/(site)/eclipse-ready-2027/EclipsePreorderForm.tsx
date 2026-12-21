"use client";

import { useEffect, useId, useState } from "react";
import { PhoneField } from "@/components/PhoneField";
import { trackEvent } from "@/lib/analytics/track";
import { ECLIPSE_PRODUCTS, ECLIPSE_CAMPAIGN, type EclipseProduct } from "@/content/eclipseReady2027";

// The ECLIPSE READY 2027 pre-order form.
//
// It sends a product id, never a name or price. The route looks the rest up
// from the same config this component renders.
//
// Nothing here takes payment or holds stock. The success state says a pre-order
// has been received and that the team will confirm availability and airport
// delivery before anything is settled.

type Props = { open: boolean };

export function EclipsePreorderForm({ open }: Props) {
  const ids = useId();
  const [productId, setProductId] = useState<EclipseProduct["id"]>(ECLIPSE_PRODUCTS[0].id);
  const [airport, setAirport] = useState<"cairo" | "luxor" | "other">("cairo");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState<{ productName: string; quantity: number } | null>(null);

  // Deep links from the product cards, e.g. #preorder-eye-protection.
  useEffect(() => {
    function fromHash() {
      const match = /^#preorder-(.+)$/.exec(window.location.hash);
      if (!match) return;
      const found = ECLIPSE_PRODUCTS.find((p) => p.id === match[1]);
      if (found) setProductId(found.id);
    }
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    const form = new FormData(event.currentTarget);
    try {
      const res = await fetch("/api/eclipse-preorder", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          packageId: productId,
          quantity: form.get("quantity"),
          name: form.get("name"),
          email: form.get("email"),
          phone: form.get("phone"),
          arrivalDate: form.get("arrivalDate"),
          airport: form.get("airport"),
          airportOther: form.get("airportOther"),
          flightNumber: form.get("flightNumber"),
          notes: form.get("notes"),
          company: form.get("company"),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || "Something went wrong. Please try again.");
        return;
      }
      const product = ECLIPSE_PRODUCTS.find((p) => p.id === productId);
      // Only which product and how many. Never a name, phone or email.
      trackEvent("eclipse_preorder_submit", { campaign: "eclipse-ready-2027", product_id: productId });
      setSent({
        productName: product?.name ?? "your kit",
        quantity: Number(form.get("quantity")) || 1,
      });
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <div role="status" className="rounded-3xl border border-gold/40 bg-white/5 p-8 text-center">
        <p className="font-display text-xl font-semibold text-white">Your pre-order has been received</p>
        <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-white/80">
          Thank you. We have your pre-order for {sent.quantity} × {sent.productName}.
        </p>
        <ul className="mx-auto mt-5 max-w-md space-y-2 text-left text-sm leading-relaxed text-white/80">
          <li>• The team will confirm availability and delivery arrangements with you.</li>
          <li>• Your package is intended for collection or delivery when you arrive in Egypt.</li>
          <li>• Final airport delivery arrangements will be confirmed individually.</li>
        </ul>
        <p className="mt-5 text-xs leading-relaxed text-white/60">
          Nothing is paid or confirmed yet. You will hear from us before anything is settled.
        </p>
      </div>
    );
  }

  const label = "block text-sm font-semibold text-white";
  const field =
    "mt-1.5 w-full rounded-xl border border-white/15 bg-black/40 px-4 py-2.5 text-sm text-white outline-none transition placeholder:text-white/35 focus:border-gold/60 focus:ring-2 focus:ring-gold/25";

  if (!open) {
    return (
      <p className="rounded-2xl border border-white/15 p-6 text-center text-sm text-white/80">
        Pre-orders are closed. Email {ECLIPSE_CAMPAIGN.preorderEmail} and we will reply.
      </p>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      <input
        type="text"
        name="company"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden
        className="absolute left-[-9999px] h-0 w-0 opacity-0"
      />

      <fieldset>
        <legend className={label}>Which kit?</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {ECLIPSE_PRODUCTS.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={productId === p.id}
              onClick={() => setProductId(p.id)}
              className={`rounded-xl border px-4 py-3 text-left transition ${
                productId === p.id ? "border-gold/60 bg-gold/15" : "border-white/15 bg-black/40 hover:border-gold/40"
              }`}
            >
              <span className="block text-sm font-semibold text-white">
                {p.number} — {p.name}
              </span>
            </button>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className={label} htmlFor={`${ids}-quantity`}>
            Quantity
          </label>
          <select id={`${ids}-quantity`} name="quantity" defaultValue="1" className={field}>
            {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={label} htmlFor={`${ids}-arrival`}>
            Arrival date in Egypt
          </label>
          <input id={`${ids}-arrival`} name="arrivalDate" type="date" required className={field} />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className={label} htmlFor={`${ids}-name`}>
            Full name
          </label>
          <input id={`${ids}-name`} name="name" required autoComplete="name" className={field} />
        </div>
        <div>
          <label className={label} htmlFor={`${ids}-email`}>
            Email
          </label>
          <input id={`${ids}-email`} name="email" type="email" required autoComplete="email" className={field} />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className={label} htmlFor={`${ids}-phone`}>
            WhatsApp / phone number
          </label>
          {/* Uncontrolled, as on the other forms: PhoneField writes the composed
              number into a hidden field named "phone", which FormData reads. */}
          <PhoneField
            id={`${ids}-phone`}
            errorClassName="text-sm font-semibold text-red-300"
            selectClassName={field}
            inputClassName={field}
          />
        </div>
        <div>
          <label className={label} htmlFor={`${ids}-airport`}>
            Arrival airport
          </label>
          <select
            id={`${ids}-airport`}
            name="airport"
            value={airport}
            onChange={(e) => setAirport(e.target.value as "cairo" | "luxor" | "other")}
            className={field}
          >
            <option value="cairo">Cairo</option>
            <option value="luxor">Luxor</option>
            <option value="other">Other airport</option>
          </select>
        </div>
      </div>

      {airport === "other" && (
        <div>
          <label className={label} htmlFor={`${ids}-airport-other`}>
            Which airport?
          </label>
          <input id={`${ids}-airport-other`} name="airportOther" required className={field} />
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className={label} htmlFor={`${ids}-flight`}>
            Flight number <span className="font-normal text-white/60">(optional)</span>
          </label>
          <input id={`${ids}-flight`} name="flightNumber" placeholder="e.g. MS 777" className={field} />
        </div>
        <div>
          <label className={label} htmlFor={`${ids}-notes`}>
            Anything else? <span className="font-normal text-white/60">(optional)</span>
          </label>
          <input id={`${ids}-notes`} name="notes" className={field} />
        </div>
      </div>

      {error && (
        <p role="alert" className="rounded-xl bg-red-950/60 px-4 py-3 text-sm text-red-200">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={busy}
        className="w-full rounded-full bg-gold px-6 py-4 text-sm font-semibold uppercase tracking-[0.15em] text-black transition hover:bg-gold-light disabled:opacity-60"
      >
        {busy ? "Sending your pre-order…" : "Pre-order now"}
      </button>

      <p className="text-center text-xs leading-relaxed text-white/60">
        No payment is taken here. A pre-order is a request, and we confirm availability and airport delivery with you
        before anything is settled.
      </p>
    </form>
  );
}
