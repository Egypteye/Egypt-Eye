/**
 * Guards the `?next=` redirect target.
 *
 * Three places send a customer wherever `next` says after they sign in, and
 * until 3 December 2026 none of them checked it:
 *
 *   src/app/auth/callback/route.ts   NextResponse.redirect(`${origin}${next}`)
 *   account/login/LoginForm.tsx      router.push(next)
 *   account/signup/SignupForm.tsx    router.push(next)
 *
 * The payloads below are not invented shapes. They were run against the exact
 * concatenation the callback performs, and two of them moved the host off this
 * domain:
 *
 *   origin + ".evil.example.com"  → host egypteyetravel.com.evil.example.com
 *   origin + "@evil.example.com"  → host evil.example.com
 *
 * What that buys an attacker is a link beginning https://egypteyetravel.com,
 * showing this site's real login form, that deposits the customer on somebody
 * else's page the instant they type a real password. This business takes
 * deposits from travellers who have never met it, so that is the attack worth
 * writing a guard for.
 *
 * Two halves, and both are needed. Asserting the function is correct proves
 * nothing if a call site stops calling it, and asserting the call sites import
 * it proves nothing if the function lets "//evil.example.com" through.
 */
import { readFileSync } from "node:fs";
import { DEFAULT_NEXT, safeNextPath } from "../src/lib/http/safeNext";

const errors: string[] = [];
const ok = (label: string, condition: boolean) => {
  if (!condition) errors.push(label);
};
const read = (p: string) => readFileSync(p, "utf8");

// ---------------------------------------------------------------------------
// 1. Every payload that changes the host must be refused.
//
// Each is listed with what it would do, because a bare list of strings is the
// kind of thing that gets trimmed by somebody who cannot see why an entry is
// there.
const MUST_REJECT: [string, string][] = [
  ["account", "no leading slash — appended to an origin it becomes part of the host"],
  [".evil.example.com", "becomes a subdomain of the attacker's domain"],
  ["@evil.example.com", "everything before an @ is userinfo, so the host is theirs"],
  ["//evil.example.com", "protocol-relative: the browser reads a host, not a path"],
  ["/\\evil.example.com", "the URL standard turns the backslash into a slash, making it //"],
  ["https://evil.example.com", "absolute URL"],
  ["http://evil.example.com", "absolute URL, cleartext"],
  ["javascript:alert(1)", "a scheme that is not navigation at all"],
  ["/x\nLocation: https://evil.example.com", "a newline that could split a response header"],
  ["/x\rSet-Cookie: a=b", "a carriage return, same"],
];

for (const [payload, why] of MUST_REJECT) {
  ok(
    `safeNextPath accepted ${JSON.stringify(payload)} — ${why}`,
    safeNextPath(payload) === DEFAULT_NEXT
  );
}

ok("an empty next is not sent to the fallback", safeNextPath("") === DEFAULT_NEXT);
ok("a null next is not sent to the fallback", safeNextPath(null) === DEFAULT_NEXT);

// ---------------------------------------------------------------------------
// 2. The guard must not break the journeys it sits on.
//
// A redirect guard that refuses real destinations is a guard that gets removed
// the first time somebody cannot reach their bookings. These are the paths the
// site actually sends people to.
const MUST_ACCEPT = [
  "/account",
  "/account/bookings",
  "/account/bookings?tab=past",
  "/admin",
  "/admin/enquiries",
  "/os/bookings",
  "/tours/giza-pyramids-sphinx-day-tour",
  "/reservations/abc-123",
];
for (const path of MUST_ACCEPT) {
  ok(`safeNextPath rejected the legitimate destination ${JSON.stringify(path)}`, safeNextPath(path) === path);
}

// A colon deeper in the path is legitimate and must survive; only a colon
// before the first slash could be a scheme.
ok(
  "a colon inside a path segment is treated as a scheme",
  safeNextPath("/account/notes/12:30") === "/account/notes/12:30"
);

// ---------------------------------------------------------------------------
// 3. All three call sites must actually use it.
//
// Matched on the ASSIGNMENT, not on the import. An earlier guard in this
// repository was satisfied by the import line while the call site below it had
// gone back to reading the raw value, so the shape asserted here is the one
// that decides where somebody is sent.
const SINKS: [string, string][] = [
  ["src/app/auth/callback/route.ts", "the auth callback — the server-side redirect"],
  ["src/app/[locale]/(site)/account/login/LoginForm.tsx", "the login form"],
  ["src/app/[locale]/(site)/account/signup/SignupForm.tsx", "the signup form"],
];

for (const [path, label] of SINKS) {
  const src = read(path);
  ok(
    `${label} does not pass next through safeNextPath — an unvalidated value here is a phishing lure wearing this domain`,
    /const\s+next\s*=\s*safeNextPath\(/.test(src)
  );
  // And the raw read must be gone, not merely shadowed further down.
  ok(
    `${label} still assigns next straight from the query string`,
    !/const\s+next\s*=\s*searchParams\.get\(/.test(src)
  );
}

// ---------------------------------------------------------------------------
if (errors.length > 0) {
  console.error(`\ncheck-safe-next: ${errors.length} problem(s)\n`);
  for (const e of errors) console.error(`  ✗ ${e}`);
  console.error("");
  process.exit(1);
}

console.log(
  "check-safe-next: ok — all ten host-changing payloads are refused (including the two that were proven to move " +
    "the host off this domain), the eight real destinations the site uses still work, and all three redirect " +
    "sinks assign next from safeNextPath rather than from the query string."
);
