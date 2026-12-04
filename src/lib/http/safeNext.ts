/**
 * Where a `?next=` parameter is allowed to send somebody.
 *
 * =========================================================================
 * THE DEFECT THIS CLOSES
 * =========================================================================
 * Three places took `next` from the query string and used it unchecked:
 *
 *   src/app/auth/callback/route.ts   NextResponse.redirect(`${origin}${next}`)
 *   account/login/LoginForm.tsx      router.push(next)
 *   account/signup/SignupForm.tsx    router.push(next)
 *
 * The server one was the worse of the two shapes, because `origin` carries no
 * trailing slash, so `next` never had to begin with `/` at all. Running the
 * exact concatenation the route performs:
 *
 *   origin + "/account"            → host egypteyetravel.com              ok
 *   origin + ".evil.example.com"   → host egypteyetravel.com.evil.example.com
 *   origin + "@evil.example.com"   → host evil.example.com
 *
 * Both of the last two resolve to a host somebody else controls. The `@` form
 * works because everything before an `@` in an authority is userinfo; the `.`
 * form works because the real domain simply becomes a subdomain label of the
 * attacker's.
 *
 * The client pair needs no `code` and is therefore the better phishing lure:
 *
 *   https://egypteyetravel.com/account/login?next=https://pay.example.com
 *
 * That link shows the real domain, the real certificate and the real login
 * form. The customer types a real password, and Next's app router — which
 * hard-navigates to a foreign origin through location.assign() — lands them
 * on somebody else's page, already in a "just signed in" frame of mind and
 * ready to be asked for card details. For a business that takes deposits from
 * travellers who have never met it, that is the attack that matters.
 *
 * =========================================================================
 * WHY A SHARED PURE MODULE
 * =========================================================================
 * Three call sites, two of them client components and one a route handler, so
 * nothing they already import is common to all three. And per CLAUDE.md §6 a
 * predicate that decides where a signed-in customer is sent has to be
 * executable by a check script rather than read and trusted — the payloads
 * above are in scripts/check-safe-next.mts, run through this function.
 *
 * ALLOW-LIST, NOT A DENY-LIST. The temptation is to reject the shapes that
 * are known to be dangerous, which is how the next encoding gets through.
 * This accepts exactly one shape — a path beginning with a single slash — and
 * sends everything else to the fallback.
 */

/** Where somebody goes when `next` is absent or not allowed. */
export const DEFAULT_NEXT = "/account";

/**
 * Narrows `next` to a path on this site, or returns the fallback.
 *
 * Accepted: "/account", "/account/bookings?tab=past", "/admin/enquiries".
 * Rejected, and why each one has to be named rather than caught by a single
 * test:
 *
 *   ""  / null              nothing was asked for
 *   "account"               no leading slash — appended to an origin with no
 *                           trailing slash it changes the host
 *   ".evil.example.com"     same, as a subdomain label
 *   "@evil.example.com"     same, as userinfo
 *   "//evil.example.com"    protocol-relative; a browser reads the next two
 *                           labels as a host
 *   "/\\evil.example.com"   backslash, which the URL standard normalises to a
 *                           forward slash for http(s), making it "//"
 *   "https://evil..."       absolute, any scheme
 *   "/x\nLocation: ..."     control characters, which can split a header
 *
 * The scheme test is deliberately not a list of schemes: anything with a
 * colon before the first slash is refused, so "javascript:", "data:" and
 * whatever comes next are all covered without being enumerated.
 */
export function safeNextPath(raw: string | null | undefined): string {
  if (!raw) return DEFAULT_NEXT;

  // Control characters first, before any other test can be fooled by one.
  if (/[\u0000-\u001f\u007f]/.test(raw)) return DEFAULT_NEXT;

  // Exactly one leading slash. This single condition rejects the bare,
  // subdomain, userinfo and protocol-relative forms together.
  if (!raw.startsWith("/")) return DEFAULT_NEXT;
  if (raw.startsWith("//")) return DEFAULT_NEXT;

  // A backslash in the second position is "//" once the URL standard has
  // normalised it, so it has to be refused before a parser sees it.
  if (raw.startsWith("/\\")) return DEFAULT_NEXT;

  // A scheme cannot appear in a path, and a colon before the first further
  // slash is how one would. Checked on the remainder so that a legitimate
  // colon deeper in a path or query is left alone.
  const rest = raw.slice(1);
  const firstSlash = rest.indexOf("/");
  const head = firstSlash === -1 ? rest : rest.slice(0, firstSlash);
  if (head.includes(":")) return DEFAULT_NEXT;

  return raw;
}
