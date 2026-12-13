// Money is whole cents (USD), end to end. A typed dollar amount is converted
// ONCE, here, and everything after that is an integer, so no total can pick
// up a rounding error. Rejects more than it accepts on purpose: a price like
// 25.005 is a typing mistake, and "probably this" is how somebody ends up
// charged a number nobody chose.

const MAX_CENTS = 2_000_000_000; // the database column is a 32-bit integer

/** Blank means zero (a price not agreed yet). Anything unreadable is null. */
export function parseUsdInput(raw: FormDataEntryValue | null | undefined): number | null {
  if (raw === null || raw === undefined) return 0;
  const text = String(raw).trim().replace(/^\$/, "").replace(/,/g, "").trim();
  if (text === "") return 0;
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  const [whole, frac = ""] = text.split(".");
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  return Number.isSafeInteger(cents) && cents <= MAX_CENTS ? cents : null;
}

/** "$1,250" or "$1,250.50". */
export function formatUsd(cents: number): string {
  const dollars = cents / 100;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(dollars);
}

/** What goes back into a form field when editing: "1250" or "1250.50". */
export function usdInputValue(cents: number): string {
  if (cents % 100 === 0) return String(cents / 100);
  return (cents / 100).toFixed(2);
}
