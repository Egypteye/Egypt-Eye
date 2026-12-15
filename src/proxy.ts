import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  canonicalFlyingDressPath,
  legacyFlyingDressRedirect,
} from "@/content/flyingDressRedirects";
import { RETIRED_STORY_SLUGS } from "@/content/retiredStories";
import { DEFAULT_LOCALE, LOCALE_CODES } from "@/i18n/locales";
// The single authority for "is this request for the other brand?". Kept in
// its own import-free file so a check script can run it over real hostnames
// — see the incident note at the top of that file.
import {
  FLYING_DRESSES_HOST,
  hostname,
  isFlyingDressesHost,
} from "@/lib/brand/flyingDressesHost";

// Hardcoded rather than derived from NEXT_PUBLIC_SITE_URL: this decides
// whether to issue a redirect, and a misconfigured env var would otherwise
// turn that into a loop.
const CANONICAL_HOST = "egypteyetravel.com";

// ---------------------------------------------------------------------------
// FLYING DRESSES EGYPT — a second brand, on a second domain, in this one app.
//
// Its pages live at /flying-dresses/* (src/app/flying-dresses) under their own
// root layout. Every internal link uses that prefix, so the site works
// identically on any host and stays statically prerendered — see the note in
// src/app/flying-dresses/_lib/seo.ts for why the prefix is kept rather than
// stripped at render time.
//
// What this proxy adds is the SHORT form on the brand's own domain:
// flyingdressesegypt.com/wardrobe reaches the wardrobe, which is what someone
// typing or sharing a URL will write. It is a rewrite, not a redirect, so
// there is no extra round trip.
// ---------------------------------------------------------------------------
const FLYING_DRESSES_BASE = "/flying-dresses";

/**
 * THE ALLOW-LIST. Everything the Flying Dresses domain may serve that is not
 * inside its own page tree.
 *
 * =========================================================================
 * THIS IS AN ALLOW-LIST BECAUSE A DENY-LIST WAS WRONG
 * =========================================================================
 * It used to exempt `/api/`, `/auth/` and `/studio` wholesale, on the
 * reasoning that route handlers should reach their real handler. That is
 * correct for one site and dangerous for two.
 *
 * This repository builds ONE application. If a second Vercel project is
 * created from it to serve flyingdressesegypt.com, that deployment contains
 * the entire Egypt Eye app — all 34 API routes, the embedded Sanity Studio,
 * the admin pages, the account pages and the PayPal capture and webhook
 * endpoints. A separate Vercel project does NOT isolate any of that, because
 * the isolation people assume they are buying is of the DEPLOYMENT, and what
 * actually matters is which URLs the HOSTNAME answers.
 *
 * So the brand's domain answers its own pages, its own two form endpoints,
 * the one booking route its own checkout posts to, the PayPal webhook for
 * its own PayPal app, and static assets. Everything else is 404 — including
 * /admin, /account, /api/migrate, /api/bookings/reconcile and the purge
 * routes. Those
 * are guarded by their own secrets and by Sanity's login as well, but a URL
 * that should not exist on this domain should not answer on this domain,
 * secret or no secret. Defence in depth, and one less domain to think about
 * when a credential is next rotated.
 *
 * Deliberately NOT allowed, and why each one matters:
 *   /auth/*         Egypt Eye's Supabase auth callback
 *   /api/* (others) reconcile, CMS writes, admin
 *
 * /studio is allowed, decided separately and further down this file; the
 * three booking routes are allowed and argued for inside the function.
 */
function isFlyingDressesAllowed(pathname: string): boolean {
  return (
    // Its own two form endpoints, and nothing else under /api. Each one is
    // listed individually on purpose: a prefix match like
    // `startsWith("/api/flying-dresses")` would silently admit every future
    // route that happens to begin with those words, which is how an
    // allow-list becomes a deny-list without anybody deciding to change it.
    pathname === "/api/flying-dresses-enquiry" ||
    pathname === "/api/flying-dresses-collaborate" ||
    // ---------------------------------------------------------------------
    // ONE BOOKING ROUTE, BECAUSE THIS BRAND NOW TAKES ITS OWN DEPOSITS.
    //
    // /api/bookings was listed once before and taken back out, correctly: at
    // the time nothing on this domain called it, because the deposit button
    // handed off to the Egypt Eye checkout, and an allow-list entry for a
    // feature that is not shipped is a quiet widening nobody decided to make.
    // The note that removed it said it would return in the change that
    // presented the checkout in this brand's chrome. That change is done —
    // app/flying-dresses/secure/[type]/[slug] — and the form there posts
    // here, through lib/booking/useSecureBooking.ts.
    //
    // IT IS ONE ROUTE AND NOT THREE, WHICH IS A CORRECTION.
    //
    // /api/bookings/rail and /api/bookings/paypal/capture went in alongside
    // it, under a comment claiming each had a caller on this domain. Neither
    // did. Grep says so plainly:
    //
    //   /api/bookings/rail           fetched only by SecureDateButton.tsx
    //   /api/bookings/paypal/capture fetched only by PayPalDepositButtons.tsx
    //
    // Both are Tailwind components that are NOT mounted on this brand — the
    // whole reason this checkout was written separately, and a fact one of
    // this file's own guards asserts. So two routes were opened on a second
    // public hostname for callers that do not exist there: exactly the quiet
    // widening the original note warned about, committed by the change that
    // quoted that note approvingly.
    //
    // THIS CHECKOUT GENUINELY NEEDS NEITHER, and it is worth saying why so
    // nobody re-adds them on a hunch:
    //
    //   rail exists because Egypt Eye's popup sits on a statically cached
    //   product page and must re-ask for the viewer's own figures. This
    //   brand's checkout is a dynamic server render that already called
    //   productRail() before any HTML was sent, so the figures are in the
    //   props. There is nothing to re-ask.
    //
    //   capture exists for the in-page PayPal buttons, where the browser
    //   finishes the order. This flow is a redirect: the customer leaves for
    //   PayPal and comes back to /secure/return, and the money is settled by
    //   the webhook on the Egypt Eye domain against the shared Supabase.
    //   The browser on this domain never captures anything.
    //
    // /api/webhooks/paypal ANSWERS HERE NOW, AND THIS NOTE USED TO ARGUE THE
    // OPPOSITE. The reversal is deliberate and the reason is a decision the
    // owner made on 7 December 2026, so the old argument is left below rather
    // than quietly deleted.
    //
    // What it said: both brands run on one PayPal app, so an order started on
    // this domain is settled by the webhook already registered on the Egypt
    // Eye domain, because the handler finds the booking by ORDER ID in the
    // shared Supabase and does not care which deployment created it. A second
    // endpoint needed a second registration and a second PAYPAL_WEBHOOK_ID
    // and bought nothing. All of that was true OF ONE APP.
    //
    // The owner has created a second PayPal REST app for this brand, under
    // the same PayPal business account, and asked for it to be used. That
    // changes the settlement path, and not using a second endpoint would
    // strand money:
    //
    //   1. An order is created here with app 2's credentials.
    //   2. PayPal delivers the capture event to the URL registered on APP 2.
    //   3. verifyWebhook (lib/booking/paypalProvider.ts) checks the signature
    //      by calling /v1/notifications/verify-webhook-signature with ONE
    //      webhook id — whichever the answering deployment has — and with
    //      that deployment's own client credentials.
    //   4. Delivered to the Egypt Eye domain, an app 2 event is checked
    //      against app 1's webhook id and app 1's credentials. It does not
    //      verify, and an unverified event is refused outright.
    //   5. PayPal has the customer's money and the booking is never settled.
    //
    // So each app gets the endpoint on its own domain, with its own
    // PAYPAL_WEBHOOK_ID. That is isolation rather than duplication: an
    // endpoint only ever accepts events signed for the webhook id it holds,
    // so neither can act on the other's events even if one were delivered to
    // the wrong place. The old worry about "a second thing that can settle"
    // is answered twice over — by that verification, and by the unique index
    // on payment_events.event_id, which makes a duplicate delivery a no-op.
    //
    // TWO STILL STAY OUT:
    //
    //   /api/bookings/rail and /api/bookings/paypal/capture — above. Still no
    //   caller on this domain, so still shut.
    //
    //   /api/bookings/reconcile — the nightly sweep. It belongs to one
    //   deployment, runs on a schedule with CRON_SECRET, and reconcilePayments
    //   reads EVERY row of payment_attempts with whatever provider the
    //   deployment is configured with. Two deployments sweeping one table
    //   with two different apps' credentials is the one place the two-app
    //   split genuinely bites, and it is not fixed by opening a route. It
    //   stays shut here and is written up in the checkout plan doc.
    // ---------------------------------------------------------------------
    pathname === "/api/bookings" ||
    pathname === "/api/webhooks/paypal" ||
    // Framework and static assets, which carry no authority.
    pathname.startsWith("/_next") ||
    pathname.startsWith("/photos/") ||
    pathname.startsWith("/brand/") ||
    pathname.startsWith("/videos/") ||
    pathname === "/favicon.ico"
  );
}

/**
 * Everything the Flying Dresses domain does.
 *
 * Returns a response and does NOT fall through to the Egypt Eye handling
 * below: no retired-story 410s (those are the journal's URLs, on the other
 * domain), no locale rewrite (this brand is English-only and has no [locale]
 * segment), and no Supabase session refresh (it has no accounts to keep
 * signed in, and touching the session on every request would cost a round
 * trip for nothing).
 */
function flyingDressesProxy(request: NextRequest): NextResponse {
  const host = request.headers.get("host") ?? "";
  const { pathname } = request.nextUrl;

  // One canonical host for this brand too, for the same reason Egypt Eye has
  // one: a site answering on both www and apex is two sites as far as a
  // search engine is concerned.
  //
  // Only the real www domain is redirected. The *.vercel.app and *.localhost
  // review hosts have no www form, and bouncing one of those to a domain whose
  // DNS is not pointed yet would make a working deployment look broken — which
  // is how the owner would first meet this code.
  if (hostname(host) === `www.${FLYING_DRESSES_HOST}`) {
    const url = request.nextUrl.clone();
    url.host = FLYING_DRESSES_HOST;
    url.protocol = "https";
    url.port = "";
    return NextResponse.redirect(url, 308);
  }

  // robots.txt and sitemap.xml are per-brand: the Egypt Eye ones at
  // app/robots.ts and app/sitemap.xml advertise the travel domain's sitemap
  // and would be wrong here. A metadata route cannot vary by host because it
  // is generated at build time, so each brand has its own route handler and
  // this maps the domain-root URL onto it.
  if (pathname === "/robots.txt" || pathname === "/sitemap.xml") {
    const url = request.nextUrl.clone();
    url.pathname = `${FLYING_DRESSES_BASE}${pathname}`;
    return NextResponse.rewrite(url, { request });
  }

  // THE PREVIOUS SITE'S URLS, which still have traffic.
  //
  // Search Console, three months to 1 November 2026: /blog-post1 took 6
  // clicks and 37 impressions, /about-us 2 and 41, /blog-post5 1 and 16.
  // Every one of them lands on this brand's 404 today, because the catch-all
  // at the bottom of this function rewrites an unknown path into the route
  // tree and finds nothing there. Nine clicks a quarter, thrown away.
  //
  // Checked BEFORE the long-form branch below so that an old URL which
  // happens to start with the prefix is still treated as an old URL.
  const legacy = legacyFlyingDressRedirect(pathname);
  if (legacy) {
    const url = request.nextUrl.clone();
    url.pathname = legacy;
    url.search = "";
    return NextResponse.redirect(url, 308);
  }

  // THE LONG FORM IS A DUPLICATE OF THE SHORT FORM, AND IT USED TO BE SERVED.
  //
  // This branch returned NextResponse.next(), on the reasoning that
  // /flying-dresses/* is "the form every internal link uses, so it is the
  // common case". Both halves of that are true and together they were the
  // bug: the internal links are crawlable, so Google indexed the whole site
  // twice, once at each shape, with the two competing.
  //
  // Search Console had at least eight pages in both forms, including
  // /packages (26 impressions) against /flying-dresses/packages (12) and
  // /rentals (53) against /flying-dresses/rentals (2). Every canonical tag on
  // the site already pointed at the short form and had not won, because a
  // canonical is a hint and this domain is new.
  //
  // A 308 settles it. The cost is that every internal link on this domain now
  // takes one redirect hop, because fdPath() emits the long form and the same
  // HTML is also served under egypteyetravel.com/flying-dresses/*, where the
  // long form is the only real address. That is a real regression, it is the
  // cheaper of the two, and docs/FLYING-DRESSES-SEO-AUDIT.md says how to
  // remove it.
  //
  // The rewrites above and below are internal and do not re-enter the proxy,
  // so there is no loop here.
  const canonicalPath = canonicalFlyingDressPath(pathname);
  if (canonicalPath) {
    const url = request.nextUrl.clone();
    url.pathname = canonicalPath;
    return NextResponse.redirect(url, 308);
  }

  if (isFlyingDressesAllowed(pathname)) {
    return NextResponse.next({ request });
  }

  // THE STUDIO ANSWERS HERE, AND IT DID NOT USED TO.
  //
  // This domain refused /studio outright, on the reasoning that an admin
  // surface should not exist on a second public hostname. The owner runs this
  // brand from this domain and asked twice for its backend to live on it, so
  // the refusal moved rather than stayed: /studio is served, and /api/ and
  // /auth/ below are still refused.
  //
  // That split is the point. What the old rule was really protecting was the
  // money and the session: a second origin answering /api/bookings/paypal or
  // /auth/ is a second way to settle an order or mint a session. The Studio
  // is neither. It is a client-side React app that talks to sanity.io
  // directly, never through this origin's /api, and Sanity will not answer it
  // at all unless this exact origin is on the project's CORS allow-list, which
  // is a second lock the owner holds and can revoke without a deploy.
  //
  // /_next is already allowed above, so its chunks load. next.config.ts
  // excludes /studio from the site CSP by path, which covers it on both hosts.
  if (pathname === "/studio" || pathname.startsWith("/studio/")) {
    return NextResponse.next({ request });
  }

  // Anything else addressed at an Egypt Eye route on this domain is refused
  // outright rather than rewritten, so /api/bookings/paypal and /auth/ are a
  // 404 here and not a working endpoint on a second hostname.
  if (pathname.startsWith("/api/") || pathname.startsWith("/auth/")) {
    return new NextResponse("Not found", {
      status: 404,
      headers: { "content-type": "text/plain; charset=utf-8", "x-robots-tag": "noindex" },
    });
  }

  // A file extension that is not one of the asset folders above is not a page
  // either — let it 404 as itself rather than rewriting it into the tree.
  if (/\.[a-z0-9]+$/i.test(pathname)) {
    return NextResponse.next({ request });
  }

  // The short form: / -> /flying-dresses, /wardrobe -> /flying-dresses/wardrobe.
  // An unknown path lands on this brand's own not-found page.
  const url = request.nextUrl.clone();
  url.pathname = pathname === "/" ? FLYING_DRESSES_BASE : `${FLYING_DRESSES_BASE}${pathname}`;
  return NextResponse.rewrite(url, { request });
}

// Refreshes the Supabase auth session cookie on every request so a signed-in
// visitor's session stays valid across Server Component renders (which can
// only read cookies, not write them — see src/lib/supabase/server.ts). A
// no-op whenever Supabase isn't configured yet, so the site keeps working
// exactly as before until real env vars are added.
export async function proxy(request: NextRequest) {
  // Retired stories answer 410 Gone rather than falling through to the
  // catch-all 404. Both stop serving the page; only 410 tells Google the
  // removal was deliberate, which clears it from the index in weeks instead
  // of the months of re-crawling a 404 buys. Handled here because a Server
  // Component can call notFound() but cannot set an arbitrary status code.
  // One canonical host. A site reachable on both www and apex serves every
  // page twice as far as Google is concerned, and splits whatever authority
  // it earns between them. Only the www form of the production domain is
  // redirected — preview and local hosts are left alone so they keep working.
  const host = request.headers.get("host") ?? "";

  // The second brand is handled entirely on its own and never falls through.
  //
  // THE noindex HAS TO BE APPLIED HERE, NOT FURTHER DOWN.
  //
  // Egypt Eye tags its *.vercel.app hostnames `noindex, nofollow` near the
  // bottom of this function, so that a deployment URL serving the identical
  // site cannot become a duplicate of the whole domain. Flying Dresses never
  // reached that line: it returns from this branch first. Measured on
  // 3 December 2026 — https://flying-dresses-egypt.vercel.app/robots.txt
  // answered 200 with `Allow: /` and no x-robots-tag, cached, so the brand's
  // three generated hostnames were a crawlable second copy of a site whose
  // own domain is new and has the least authority to win that contest.
  //
  // Wrapping the branch rather than editing each of its five return paths:
  // the header must be on whatever it produces — redirect, rewrite, 404 or
  // pass-through — and a per-return edit is five chances to miss one.
  if (isFlyingDressesHost(host)) {
    const brandResponse = flyingDressesProxy(request);
    if (hostname(host).endsWith(".vercel.app")) {
      brandResponse.headers.set("x-robots-tag", "noindex, nofollow");
    }
    return brandResponse;
  }

  // THE BRAND HAS ONE HOME NOW.
  //
  // These pages were served here as well, so the owner could review them
  // before flyingdressesegypt.com had DNS. That domain is live and the owner
  // confirmed on 1 November 2026 that this copy is no longer needed, which is
  // what let the brand's internal links move to their short form.
  //
  // So the old address sends people and crawlers to the real one, rather than
  // leaving a second copy of an entire brand on a travel site. Cross-domain
  // and permanent, so whatever authority these URLs hold moves with them.
  //
  // ONLY ON THE REAL PRODUCTION HOST. A preview deployment bounced to
  // production is a preview nobody can review, which is the same reasoning
  // the www redirect below is written with.
  if (host === CANONICAL_HOST) {
    const short = canonicalFlyingDressPath(request.nextUrl.pathname);
    if (short) {
      return NextResponse.redirect(
        `https://${FLYING_DRESSES_HOST}${short}${request.nextUrl.search}`,
        308
      );
    }
  }

  if (host === `www.${CANONICAL_HOST}`) {
    const url = request.nextUrl.clone();
    url.host = CANONICAL_HOST;
    url.protocol = "https";
    url.port = "";
    return NextResponse.redirect(url, 308);
  }

  const retired = retiredStorySlug(request.nextUrl.pathname);
  if (retired) {
    return new NextResponse(GONE_BODY, {
      status: 410,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }

  // Locale routing. Every page lives under app/[locale], but English keeps
  // the bare URLs the site has always had — /tours, not /en/tours — so no
  // existing link, bookmark or indexed URL breaks. A rewrite (not a redirect)
  // maps those onto the English segment while the address bar stays as it was.
  //
  // No Accept-Language auto-redirect on purpose: English is the stated
  // default, and redirecting visitors by browser language hides the other
  // languages from crawlers and surprises anyone who deliberately typed the
  // English URL. The switcher is the way in.
  const { pathname } = request.nextUrl;
  const hasLocalePrefix = LOCALE_CODES.some(
    (code) => pathname === `/${code}` || pathname.startsWith(`/${code}/`)
  );

  let response: NextResponse;
  if (!hasLocalePrefix && !isLocaleExempt(pathname)) {
    const url = request.nextUrl.clone();
    // "/" must become "/en", never "/en/" — a trailing slash is normalised
    // with a 308 that would bounce straight back out of the rewrite.
    url.pathname = pathname === "/" ? `/${DEFAULT_LOCALE}` : `/${DEFAULT_LOCALE}${pathname}`;
    response = NextResponse.rewrite(url, { request });
  } else {
    response = NextResponse.next({ request });
  }

  // Vercel gives every deployment its own *.vercel.app hostname, and those
  // serve the identical site. Indexed, they become a duplicate of the whole
  // domain that can outrank it. A header is the right tool: it applies to
  // every response including XML and JSON, and needs no per-page change.
  if (host.endsWith(".vercel.app")) {
    response.headers.set("x-robots-tag", "noindex, nofollow");
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return response;

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  // Touching the session is what actually triggers the refresh.
  await supabase.auth.getUser();

  return response;
}

// Matches /stories/<slug>, with or without a trailing slash, and nothing
// deeper — so a future /stories/<slug>/something is unaffected.
function retiredStorySlug(pathname: string): string | null {
  const match = /^\/stories\/([^/]+)\/?$/.exec(pathname);
  const slug = match?.[1] ? decodeURIComponent(match[1]) : null;
  return slug && RETIRED_STORY_SLUGS.has(slug) ? slug : null;
}

// A 410 still reaches real people who followed an old link, so it says what
// happened and points them somewhere useful rather than showing a bare
// status code.
const GONE_BODY = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>This article has been retired — Egypt Eye Travel</title>
<style>
 body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;
   background:#fffdf8;color:#1c231d;
   font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;line-height:1.6}
 main{max-width:34rem;text-align:center}
 h1{font-size:1.6rem;margin:0 0 12px}
 p{margin:0 0 24px;color:#4a5c4f}
 a{display:inline-block;margin:0 6px;padding:12px 22px;border-radius:999px;
   background:#c9a227;color:#1c231d;text-decoration:none;font-weight:600}
 a.alt{background:transparent;border:1px solid rgba(0,0,0,.15);color:#4a5c4f}
</style></head>
<body><main>
<h1>This article has been retired</h1>
<p>We&rsquo;ve narrowed the journal to writing about Egypt, and this piece didn&rsquo;t belong there any more.</p>
<a href="/stories">Read the journal</a><a class="alt" href="/tours">Browse tours</a>
</main></body></html>`;

// Paths that must never be rewritten into a locale: API and auth route
// handlers, the CMS, and the files that have to stay at the domain root for
// crawlers and browsers to find them.
function isLocaleExempt(pathname: string): boolean {
  return (
    pathname.startsWith("/api/") ||
    pathname.startsWith("/auth/") ||
    pathname.startsWith("/studio") ||
    // Egypt Eye OS — the internal workspace. It is one tool for one team in
    // one language, so there is nothing to translate and no /en/os to serve.
    // Matched as the exact path OR a path under it, never as a prefix: a bare
    // startsWith("/os") would also exempt a public page like /oasis-tours and
    // drop it out of the locale rewrite, which is how /photoshoots was lost
    // once already (see the matcher note below).
    pathname === "/os" ||
    pathname.startsWith("/os/") ||
    pathname.startsWith("/_next") ||
    // Flying Dresses Egypt is a separate brand with its own root layout and
    // no [locale] segment, so /flying-dresses/x must never become
    // /en/flying-dresses/x — which would 404. It stays reachable on this
    // domain for review before DNS is pointed, and app/robots.ts disallows it
    // so the travel domain never indexes the second brand's pages.
    pathname === "/flying-dresses" ||
    pathname.startsWith("/flying-dresses/") ||
    pathname === "/sitemap.xml" ||
    pathname === "/robots.txt" ||
    pathname === "/favicon.ico" ||
    /\.[a-z0-9]+$/i.test(pathname)
  );
}

export const config = {
  matcher: [
    // Skip static assets and image optimization — no session needed there.
    // The public asset folders are matched WITH their trailing slash on
    // purpose: a bare "photos" also excludes /photoshoots, which silently
    // dropped that page out of the locale rewrite.
    // robots.txt and sitemap.xml ARE matched, unlike the other static files:
    // this deployment answers on two domains that need two different copies
    // of each, and a metadata route is generated at build time and cannot
    // vary by host. isLocaleExempt() still returns them untouched on the
    // Egypt Eye domain, so their behaviour there is unchanged.
    "/((?!_next/static|_next/image|favicon.ico|icon.png|apple-icon.png|photos/|brand/|videos/).*)",
  ],
};
