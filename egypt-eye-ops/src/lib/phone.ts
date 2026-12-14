// Phone numbers arrive typed every way: "+216 20 123 456", "00216-20123456".
// These helpers only ever READ a number; the stored text is never rewritten.

/** Just the digits, with an international "00" prefix treated like "+". */
export function digitsOf(phone: string | null | undefined): string {
  const digits = (phone ?? "").replace(/\D/g, "");
  return digits.startsWith("00") ? digits.slice(2) : digits;
}

/**
 * Are these two the same number? Compares the last 8 digits so "+216 20 123 456"
 * and "20123456" match, and refuses to match anything shorter than 7 digits,
 * where a coincidence would be likelier than a real duplicate.
 */
export function sameNumber(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = digitsOf(a);
  const y = digitsOf(b);
  if (x.length < 7 || y.length < 7) return false;
  return x.slice(-8) === y.slice(-8);
}

/**
 * A tap-to-chat link, only for a number written with its country code ("+" or
 * "00" first). A local number like 0101… has no country, and guessing one would
 * open a chat with a stranger.
 */
export function whatsappLink(phone: string | null | undefined): string | null {
  const raw = (phone ?? "").trim();
  if (!raw.startsWith("+") && !raw.startsWith("00")) return null;
  const digits = digitsOf(raw);
  return digits.length >= 8 && digits.length <= 15 ? `https://wa.me/${digits}` : null;
}

/** A tap-to-call link. Keeps a leading + and digits only, so nothing else can ride along in the link. */
export function telLink(phone: string | null | undefined): string | null {
  const digits = digitsOf(phone);
  if (digits.length < 5) return null;
  return `tel:${(phone ?? "").trim().startsWith("+") ? "+" : ""}${digits}`;
}
