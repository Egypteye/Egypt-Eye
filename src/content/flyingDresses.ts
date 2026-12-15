/**
 * FLYING DRESSES EGYPT — the whole brand, in one file.
 *
 * This is the configuration the owner edits. Prices, locations, inclusions,
 * add-ons, the wardrobe, the rental services and the contact details all live
 * here and nowhere else, so changing a price is one edit in one file rather
 * than a search across components. Every page under src/app/flying-dresses
 * reads from this module.
 *
 * It is a SEPARATE BRAND from Egypt Eye Travel, on its own domain, with its
 * own root layout — so it deliberately does not import content/site.ts. The
 * two businesses share an owner and a wardrobe, not an identity.
 *
 * -------------------------------------------------------------------------
 * WHERE THESE FACTS COME FROM, AND WHAT IS NOT HERE
 * -------------------------------------------------------------------------
 * Source: the "Services and Pricing Packages Of Flying Dresses" brochure, as
 * transcribed into the build brief. The PDF itself was not available in this
 * environment, so the brochure is a second-hand transcription and is treated
 * as such: everything from it carries `confirm` where it needs checking
 * before launch. See docs/FLYING-DRESSES-OWNER-CONFIRMATIONS.md.
 *
 * Corroboration that the brochure is current: egypteyetravel.com/photoshoots
 * — the sister brand, same owner, same thirteen dresses — was fetched live and
 * shows Sand Dunes $179, Rooftop $199 and Fayoum $349, matching the brochure
 * on all three. That is encouraging, not proof. Prices still need a yes.
 *
 * NOT IN THIS FILE, and not to be added without the owner supplying it:
 * rental prices, accessory names, dress sizes, stock or availability
 * promises, testimonials, ratings, review counts, customer numbers, awards,
 * founding dates, or any resolution of the brochure's contradictory
 * cancellation notice periods. The pages render all of those the moment they
 * are real. Until then they say what is known and stop.
 *
 * English only for now. This content is deliberately NOT imported by
 * scripts/i18n-extract.mts: the Egypt Eye site is translated into six
 * languages, and quietly enrolling a second brand's entire copy into that
 * pipeline would spend a translation budget nobody approved. Add the import
 * when the owner asks for it.
 */

import type { Outfit } from "@/lib/booking/outfits";
import {
  FLYING_DRESS_COLLECTION,
  FLYING_DRESS_OUTFITS,
  MENS_OUTFITS,
} from "./outfitCollection";

/**
 * The brand's segment in the app directory, and NOT a link prefix.
 *
 * It used to be both, and that is what put the whole site in the index twice:
 * fdPath() and the nav glued it onto every href, so every internal link
 * pointed at a second crawlable copy of the page it was already on. Links are
 * the short form now; the proxy rewrites them into this segment.
 *
 * Kept exported because it names a real thing, and because the route tree
 * does still live at this path. Do not put it back in front of an href.
 */
export const FLYING_DRESSES_PATH = "/flying-dresses";

/**
 * Where the deposit is actually taken.
 *
 * Instant booking runs on the Egypt Eye deployment — the one that holds the
 * PayPal credentials, writes the reservation and sends the emails. This brand
 * links to it ABSOLUTELY rather than with a relative path, and that is a
 * deliberate isolation decision, not a convenience:
 *
 *   - If Flying Dresses is served from its own Vercel project, a relative
 *     /secure/... would resolve against flyingdressesegypt.com, where
 *     src/proxy.ts now refuses every Egypt Eye route. The link would 404.
 *   - Pointing it at the Egypt Eye origin means the Flying Dresses project
 *     NEVER NEEDS PAYPAL CREDENTIALS. It cannot take a payment, cannot capture
 *     one and cannot receive a webhook, because it has nothing to do it with.
 *     That is the strongest form of isolation available: not a guard, an
 *     absence.
 *   - And it keeps "the same PayPal" literally true — it is not the same
 *     account configured twice, it is the same checkout.
 *
 * Override per deployment with NEXT_PUBLIC_EGYPT_EYE_ORIGIN if the travel
 * site ever moves.
 */
export const EGYPT_EYE_ORIGIN =
  process.env.NEXT_PUBLIC_EGYPT_EYE_ORIGIN || "https://egypteyetravel.com";

// ---------------------------------------------------------------------------
// VERIFICATION MARKERS
//
// Every business fact below is tagged with how well it is known. The UI reads
// these: a `confirm` fact can be shown, but it is never dressed up as
// independently verified, and `missing` renders as absent rather than as a
// guess. scripts/check-flying-dresses.mts asserts the marker is present
// wherever a price is.
// ---------------------------------------------------------------------------

export type Confidence =
  /** Read on a live page in this session, or structurally true in this repo. */
  | "verified"
  /** From the brochure transcription. Plausible, needs an owner yes. */
  | "confirm"
  /** Nobody has supplied this. Renders as absent, never as a placeholder. */
  | "missing";

// ---------------------------------------------------------------------------
// BRAND
// ---------------------------------------------------------------------------

export const brand = {
  name: "Flying Dresses Egypt",
  shortName: "Flying Dresses",
  /**
   * The owner has the domain. It did not resolve from the build environment,
   * which is consistent with a domain that is registered and hosted but not
   * yet pointed at a site — exactly the position a new build is for.
   *
   * Used for canonical URLs and the sitemap. If the site is served from a
   * different host, change it here and set NEXT_PUBLIC_FLYING_DRESSES_URL to
   * match; src/app/flying-dresses/_lib/seo.ts prefers the env var.
   */
  domain: "flyingdressesegypt.com",
  url: "https://flyingdressesegypt.com",

  /**
   * The line in the first viewport.
   *
   * Chosen over "Let the Desert Become Your Runway" from the brief, which is
   * the better-known construction and therefore the more generic one — the
   * desert-as-runway line is used by flying-dress operators in Agafay,
   * Cappadocia and Dubai. "Wear the wind" is the brief's second option and is
   * about the one thing that is physically true of this product and of no
   * other photoshoot: the garment is moved by the air.
   */
  heroHeadline: "Wear the Wind",
  heroHeadlineAccent: "Remember Egypt Forever",

  /**
   * The supporting line, and the most commercially important sentence on the
   * site.
   *
   * It leads with 7am and with the image count because those are the two
   * claims competitors at this price cannot match, and both are checkable.
   * Research: competitors listing $180 for the same hour deliver six to
   * twenty-five retouched photographs. See docs/INSPIRATION-RESEARCH.md §2.
   */
  heroSupport:
    "A flowing dress above Giza an hour before the gates open, or out in the dunes with nobody else in the frame. You leave with more than a hundred colour-graded photographs, not a handful.",

  tagline: "Editorial flying-dress photography in Egypt",

  description:
    "Flying-dress photoshoots in Egypt: a rooftop above the Pyramids of Giza, the sand dunes outside Cairo, and the lakes and white dunes of Fayoum. Thirteen dresses, traditional Egyptian attire for men, door-to-door transport and 100+ colour-graded photographs. Dress rental without a photoshoot is available separately.",
} as const;

// ---------------------------------------------------------------------------
// CONTACT — all owner-confirmed. See the block comment below.
// ---------------------------------------------------------------------------

/** Digits only, for tel: and wa.me. (+20)1097616533 -> 201097616533. */
function digits(phone: string): string {
  return phone.replace(/\D/g, "");
}

/**
 * CONFIRMED BY THE OWNER.
 *
 * The email, the one phone number and all three social URLs were supplied
 * directly by the business, which is why they are marked "verified" rather
 * than "confirm" and why the social accounts are LINKED here where they were
 * previously rendered as plain text.
 *
 * Two things the brochure said that this supersedes, recorded so nobody
 * "restores" either of them:
 *
 *  1. The brochure listed a SECOND number, +20 128 534 3630. The owner named
 *     only this one for calls and WhatsApp, so only this one is published. An
 *     unanswered number on a contact page costs more than a missing one.
 *  2. The brochure gave one handle, "Flying_dresses_egypt", for both Instagram
 *     and TikTok. The real accounts do not match it: TikTok is
 *     @flying.dresses.eg and Facebook is /FlyingDressesEg. The URLs below are
 *     the authority; the handles are derived from them rather than typed
 *     separately, so the two can never disagree.
 */
const PRIMARY_PHONE = "+20 109 761 6533";

export const contact = {
  email: "info@flyingdressesegypt.com",
  emailConfidence: "verified" as Confidence,

  phones: [{ display: PRIMARY_PHONE, tel: `+${digits(PRIMARY_PHONE)}`, primary: true }],
  phoneConfidence: "verified" as Confidence,

  /** The same number. Confirmed by the owner as the WhatsApp line. */
  whatsapp: PRIMARY_PHONE,
  whatsappNumber: digits(PRIMARY_PHONE),
  whatsappConfidence: "verified" as Confidence,

  socials: [
    {
      platform: "Instagram",
      handle: "flying_dresses_egypt",
      profileUrl: "https://www.instagram.com/flying_dresses_egypt/" as string | null,
    },
    {
      platform: "TikTok",
      handle: "flying.dresses.eg",
      profileUrl: "https://www.tiktok.com/@flying.dresses.eg" as string | null,
    },
    {
      platform: "Facebook",
      handle: "FlyingDressesEg",
      profileUrl: "https://www.facebook.com/FlyingDressesEg" as string | null,
    },
  ],

  location: "Cairo, Egypt",
} as const;

/**
 * THE URGENT ROUTE.
 *
 * Asked for directly: urgent and last minute enquiries should ring the line
 * rather than join the queue behind the form.
 *
 * It is the SAME number as contact.phones — there is only one, and the owner
 * confirmed it for both calls and WhatsApp. This block exists to give that
 * number a different JOB, not to add another one: a shoot that needs a dress
 * tomorrow cannot wait for somebody to read an email, so the call comes first
 * and the form is the fallback, which is the reverse of everywhere else on
 * the site.
 *
 * NOTHING HERE PROMISES AN ANSWER. No opening hours, no "we always pick up",
 * no reply window: the owner has not stated any of those and this file does
 * not invent business facts. It says what to do when it is urgent, and the
 * number to do it on.
 */
export const urgentCall = {
  eyebrow: "Urgent or last minute",
  heading: "Call us",
  /** No clock promise, no reply window. Just which route is faster. */
  blurb:
    "If your date is within the next few days, calling reaches us faster than this form does.",
  /** For the places a short label is all that fits. */
  shortLabel: "Urgent? Call",

  /**
   * COPY ONLY, AND THE NUMBER DELIBERATELY ABSENT.
   *
   * The phone number is editable in the Studio, and once a document exists
   * Sanity replaces the content file wholesale (CLAUDE.md §3). A `display`
   * and `tel` frozen in here would go on dialling the old number from this
   * one card for as long as nobody noticed, which is the worst kind of wrong
   * for the route reserved for the people in a hurry.
   *
   * So every surface takes the live number from fdSettings().contact.phones
   * and this supplies the words around it. The fallback, for a surface with
   * no settings to read, is the same contact.phones the rest of the site
   * falls back to.
   */
  fallback: contact.phones.find((phone) => phone.primary) ?? contact.phones[0],
} as const;

/**
 * The WhatsApp deep link.
 *
 * `number` is optional and overrides the value in this file. It exists
 * because the phone number became editable in the Studio: a caller that has
 * already read the settings passes the live number, and a caller that has not
 * — a check script, a test — gets the content file's. One function, so the
 * message encoding cannot differ between the two.
 */
export function whatsappHref(message: string, number?: string): string {
  const to = (number ?? contact.whatsappNumber).replace(/\D/g, "");
  return `https://wa.me/${to}?text=${encodeURIComponent(message)}`;
}

// ---------------------------------------------------------------------------
// THE WARDROBE — thirteen dresses and five men's gawns
// ---------------------------------------------------------------------------

/**
 * The thirteen dresses and the five men's gawns, re-exported under this brand's
 * own names.
 *
 * Imported rather than re-declared: content/outfitCollection.ts is the single
 * authority for the wardrobe, because Egypt Eye Travel's photoshoot products
 * rent out the same physical garments. Two copies of the list would let the
 * sister sites drift until they disagreed about one wardrobe in Cairo. That
 * file carries the reasoning for every value, including why the men's gawns
 * have no colour swatch and what still needs confirming about them.
 */
export const dresses: Outfit[] = FLYING_DRESS_COLLECTION;
export const mensOutfits: Outfit[] = MENS_OUTFITS;
export const wardrobe: Outfit[] = FLYING_DRESS_OUTFITS;

// ---------------------------------------------------------------------------
// WHAT EVERY PHOTOSHOOT PACKAGE INCLUDES
//
// The brochure's list, in the brochure's terms. Shown prominently on every
// package, because research says the inclusions are this brand's strongest
// commercial asset at its price point: competitors listing the same $180 hour
// deliver six to twenty-five photographs. See docs/INSPIRATION-RESEARCH.md §2.
// ---------------------------------------------------------------------------

export type Inclusion = { title: string; detail: string };

export const packageIncludes: Inclusion[] = [
  {
    title: "Door-to-door transportation",
    // QUALIFIED, because the unqualified version could cost a customer money
    // on the day. The October 2026 brief: transport within the designated Giza
    // service area is free; from further out in Cairo, including New Cairo, it
    // "may incur an additional fee", calculated per booking rather than at a
    // flat rate. "Door-to-door transportation" with no conditions attached
    // promised a free pickup from anywhere.
    detail: "Collected from your hotel or address and brought back afterwards. Free within our Giza service area; from further out in Cairo, including New Cairo, there may be a transport charge, which we confirm with you before you book.",
  },
  {
    title: "100+ colour-graded photographs",
    detail: "Not a handful of selects. More than a hundred edited frames from one session.",
  },
  {
    title: "One flying dress, yours for the session",
    detail: "Rented from the collection for the shoot, in the colour you choose. Included in the price. Choosing one does not change what you pay.",
  },
  {
    // "Stylist" is the business's own word for this role, from the October
    // 2026 operating brief, and it is the more accurate one: the job is
    // dressing, fitting, tying and adjusting as well as throwing the fabric.
    title: "A stylist for the dress",
    detail: "One person whose whole job is the garment: dressing and fitting you, then holding the train, throwing it, and keeping it out of the sand between frames.",
  },
  {
    // NO CLOCK IN THIS LINE ANY MORE. It read "A 30 to 45 minute photoshoot"
    // and was printed on five pages for all three products. The October 2026
    // brief says that was right for the rooftop and wrong for everything else:
    // the desert is about an hour and a half, Fayoum four to six hours, the
    // yacht about six. Duration is `durationNote` on each product now.
    title: "A directed session",
    detail: "Directed throughout. You do not need to know how to pose. That is the photographer's job and the dress does the rest.",
  },
  {
    // Confirmed by the October 2026 brief. It was previously sold as a paid
    // extra ("Two Instagram Reels", $25) with nothing saying one came free,
    // so a customer could pay for something they already had.
    title: "A Reel from the session",
    detail: "A short vertical edit is included with every experience. Longer or more involved video is a separate, paid piece of work.",
  },
  {
    title: "Your unedited images, if you want them",
    detail: "Ask and we will send the originals as well, at no charge. They come as compressed JPGs rather than camera RAW files.",
  },
  {
    title: "Delivered in 6 to 10 days",
    detail: "Your edited gallery, within six to ten days of the shoot.",
  },
];

export const packageIncludesConfidence: Confidence = "confirm";

// ---------------------------------------------------------------------------
// LOCATIONS AND PACKAGES
// ---------------------------------------------------------------------------

export type FlyingDressPackage = {
  /**
   * The <meta name="description"> when the intro is the wrong length for one.
   * These intros run 212 to 240 characters because they are editorial openings;
   * a description is read in a result list and Google renders about 110 to 160.
   * Appending the inclusions to the intro produced 334 to 359, so the back half
   * — the part naming the price and what you get — was always cut off.
   */
  metaDescription?: string;
  slug: string;
  /**
   * The Egypt Eye photoshoot document this shoot IS.
   *
   * Flying Dresses Egypt and Egypt Eye Travel sell the same three sessions,
   * run by the same team, from the same wardrobe — so instant booking here is
   * the SAME product being booked, not a second copy of it. This slug is how
   * the booking rail finds it: src/app/flying-dresses/_components/BookingRail.tsx
   * loads that document from Sanity and asks productRail() for the deposit,
   * exactly as the Egypt Eye product page does.
   *
   * That is the whole reason there is no second payment integration here. The
   * price, the deposit percentage, the PayPal credentials and the on/off
   * switch all stay in one place, and nothing in this brand's code can quote a
   * figure the other brand would disagree with. See CLAUDE.md §5 — one
   * authority per answer, and `productRail()` is it.
   *
   * A slug that no longer exists simply makes the deposit unavailable and the
   * page falls back to the enquiry button. scripts/check-flying-dresses.mts
   * asserts all three still resolve, so a rename in the Studio is caught by a
   * check rather than by a customer finding a dead button.
   */
  /**
   * The Egypt Eye photoshoot document this shoot IS, or "" when there is none.
   *
   * EMPTY IS LEGITIMATE. The Ain Sokhna yacht experience has no counterpart on
   * the travel site, so there is nothing to take a deposit against and the
   * page offers an enquiry instead. That is the same graceful path a renamed
   * slug already took; the difference is that this one is deliberate, so the
   * check script verifies the slugs that EXIST rather than asserting there are
   * three of them.
   */
  eyeSlug: string;
  /** Short label for nav and cards. */
  name: string;
  /** Full editorial title. */
  title: string;
  eyebrow: string;
  /**
   * Per person, USD. Integer dollars.
   *
   * NULL MEANS NOBODY HAS SET A PRICE, and that is a real, publishable state
   * rather than a bug. It arrived with the Ain Sokhna yacht experience: the
   * October 2026 operating brief confirms the product, its location and its
   * six-hour duration, and explicitly does not confirm a price. The honest
   * rendering is "price on request", which is what the rental services have
   * always done.
   *
   * It is deliberately NOT 0. A zero is a price, and it means free.
   */
  priceUsd: number | null;
  priceConfidence: Confidence;
  /**
   * PRICED BY THE SIZE OF THE PARTY, not by the head.
   *
   * Four of the five shoots charge one rate per person and `priceUsd` is the
   * whole answer. The White Desert does not: it is $500 for one traveller and
   * $800 for two, which is $400 each. Neither figure can stand in for the
   * other, and a per-person field forced to hold one of them lies about the
   * other, so the tiers live here and `priceUsd` holds the BEST per-person
   * rate, which the phrase helper then renders as a "from".
   *
   * This is the only place those totals may be written. A tier repeated into
   * prose is a second copy of a number that will not move when the first one
   * does, which is the rule the priceStory guard already enforces.
   */
  partyPricing?: { people: number; totalUsd: number }[];
  /**
   * HOW LONG THIS ONE ACTUALLY TAKES.
   *
   * This used to be a single shared inclusion reading "A 30 to 45 minute
   * photoshoot", printed on the home page, the photoshoots index, every shoot
   * page, the pricing page and in an FAQ answer. The October 2026 operating
   * brief says it was right for exactly one of the four:
   *
   *     Giza rooftop      about 45 minutes
   *     Giza desert       about 1.5 hours
   *     Fayoum            4 to 6 hours, several locations
   *     Ain Sokhna yacht  about 6 hours
   *
   * So a visitor comparing the desert shoot against the rooftop was told both
   * take the same time, when one takes twice the other. Duration is per
   * product now, and the shared inclusion no longer mentions a clock.
   */
  durationNote: string;
  /**
   * The brochure's own description of where it is. Reproduced rather than
   * rewritten, because "approximately 45 minutes from central Cairo towards
   * New Cairo" is the kind of sentence that gets silently turned into a named
   * site that is then wrong.
   */
  gettingThere: string;
  gettingThereConfidence: Confidence;
  /** Editorial lead paragraph. Art direction, not a claim about the site. */
  intro: string;
  /** Why this one rather than the other two. */
  whyThis: string[];
  /** What the photography looks like here — art direction for the gallery. */
  visualDirection: string;
  /**
   * THE COVER PHOTOGRAPH FOR THIS SHOOT, WHEN THE STUDIO HAS ONE.
   *
   * null means "the Studio has not been given one", and the page then falls
   * back to the registry entry in _lib/shootArt.ts. It is deliberately NOT a
   * path typed into this file: see coverFor() in _lib/shootArt.ts for why the
   * fallback is a registry lookup rather than a string here.
   *
   * See docs/FLYING-DRESSES-ASSET-CHECKLIST.md.
   */
  image: string | null;
  imageAlt: string;
  /**
   * The cover's real pixel size, when it is known.
   *
   * Only ever set together with `image`, and only from the same source: see
   * mergePackages() in _lib/contentMerge.ts. Describing one photograph with
   * another's dimensions reserves the wrong box and crops the picture to fit
   * it, which is the bug this field exists to avoid rather than cause.
   */
  imageWidth?: number | null;
  imageHeight?: number | null;
  /**
   * Where the subject is, as a CSS object-position, from the Studio hotspot.
   *
   * Read only where a layout has to crop. A cover rendered at its own shape
   * has nothing to crop and ignores this.
   */
  imageFocus?: string;
  /** Marks a stand-in image so a reviewer can see what still needs replacing. */
  imageIsPlaceholder: boolean;
  /** Tone for the gradient shown when `image` is null. */
  tone: "dunes" | "rooftop" | "fayoum";
  faqs: { question: string; answer: string }[];
  /**
   * WHY THIS ONE COSTS WHAT IT COSTS, said where the price is read.
   *
   * Optional, because only a price that looks surprising needs defending.
   * Fayoum is $349 against $179 and $199 and the reason was buried in an FAQ
   * near the foot of the page, which is three screens below the number it
   * explains. A figure a visitor cannot account for reads as a mistake or as
   * greed, and either way they leave before reaching the answer.
   *
   * It may never introduce a new figure. The only price on this page is
   * `priceUsd`, and scripts/check-flying-dresses.mts holds that line.
   */
  priceStory?: { heading: string; body: string[] };
  /**
   * The shoot in order, for the visitor who wants to know what they are
   * actually signing up for before they enquire.
   *
   * Only confirmed facts: the hours come from the brochure and from what the
   * business has stated about its own sessions. Anything unverified belongs in
   * `confirm`, not here.
   */
  timeline?: { when: string; what: string }[];
  /**
   * THE DAY AROUND THE SHOOT, where there is one.
   *
   * Two of these shoots sit inside a whole excursion, and until now the pages
   * sold the photoshoot and said nothing about the hours either side of it.
   * Fayoum can have a nine-hour tour attached for $75 on top; the Ain Sokhna
   * yacht day already contains its activities and charges nothing extra.
   *
   * `supplement` says which, and it is a THREE-state answer rather than the
   * two I first wrote. The first version was `addedPriceUsd: number | null`
   * with null meaning "included", which worked until the owner clarified that
   * the yacht's activities are an upgrade whose price is not set. There was
   * nowhere for that to go: null already meant the opposite of what it needed
   * to mean, and `priceUsd` uses null for "on request", so the same value
   * would have meant "free" here and "ask us" twelve lines up.
   *
   *   { kind: "included" }              no extra charge, it is in the price
   *   { kind: "upgrade", usd: 75 }      an upgrade, and this is what it costs
   *   { kind: "upgrade", usd: null }    an upgrade, and no figure is set yet
   *
   * The renderer says which in words. An absent number is not self-evident,
   * and a reader who sees none must not conclude the day is free.
   *
   * `usd` is the only figure this block may introduce; the prose says what the
   * supplement buys and never repeats the number.
   */
  tourItinerary?: {
    heading: string;
    lede: string;
    supplement: { kind: "included" } | { kind: "upgrade"; usd: number | null };
    durationNote: string;
    steps: string[];
  };
  /** Anything about this package the owner still has to confirm. */
  confirm: string[];
};

export const packages: FlyingDressPackage[] = [
  {
    slug: "sand-dunes",
    metaDescription:
      "A flying dress photoshoot in open dune country outside Cairo, shot at first light. $179 per person, including the dress, transport and 100+ edited photographs.",
    eyeSlug: "flying-dress-photoshoot",
    name: "Sand Dunes",
    title: "Sand Dunes",
    eyebrow: "45 minutes from Cairo",
    priceUsd: 179,
    priceConfidence: "confirm",
    durationNote: "About an hour and a half out in the dunes.",
    gettingThere:
      "Approximately 45 minutes from central Cairo, towards New Cairo.",
    gettingThereConfidence: "confirm",
    intro:
      "Open dune country close enough to Cairo to shoot at first light and be back for breakfast. No skyline, no other people, nothing in the frame that dates the photograph, just sand, wind and whichever colour you chose.",
    whyThis: [
      "The closest of the three to central Cairo, so it costs you a morning rather than a day.",
      "Low sun across open dunes is the light this product was invented for.",
      "Nothing in shot but landscape, which is what makes a bold colour read.",
    ],
    visualDirection:
      "Expansive dunes, low-angle golden light, a saturated dress against neutral sand, and a lot of deliberate empty space.",
    image: null,
    imageAlt:
      "A flowing dress lifted by the wind across open sand dunes outside Cairo in low golden light",
    imageIsPlaceholder: true,
    tone: "dunes",
    faqs: [
      {
        question: "How far out of Cairo is it?",
        answer:
          "The brochure puts it at about forty-five minutes from central Cairo, heading towards New Cairo. Transport is door to door and included, so the drive is ours to manage rather than yours.",
      },
      {
        question: "What time of day do you shoot?",
        answer:
          "Early, for the low sun. The exact start depends on the time of year and we confirm it with you when we confirm the date.",
      },
    ],
    confirm: [
      "Current price: brochure says $179 per person.",
      "The exact shooting area, and whether it is a fixed site or chosen on the day.",
      "The start times actually offered, by season.",
    ],
  },
  {
    slug: "pyramids-rooftop",
    metaDescription:
      "A flying dress photoshoot on a Giza rooftop at seven, before the site opens. $199 per person, including the dress, transport and 100+ edited photographs.",
    eyeSlug: "pyramids-rooftop-flying-dress-photoshoot",
    name: "Pyramids Rooftop",
    title: "The Pyramids Rooftop",
    eyebrow: "An hour before the gates open",
    priceUsd: 199,
    priceConfidence: "verified",
    durationNote: "About forty-five minutes on the roof.",
    gettingThere:
      "A private rooftop with views of the Pyramids of Giza. Door-to-door transport included; no entry ticket to the archaeological site is needed.",
    gettingThereConfidence: "verified",
    intro:
      "The Giza site does not open until eight. From a rooftop there is no gate, so at seven the pyramids are catching the first low sun, the plateau below is still empty, and the only person in your photographs is you.",
    whyThis: [
      "The one hour of the day no photoshoot inside the Giza complex can offer.",
      "No entry ticket and no queue. The shoot is on a private roof, not inside the site.",
      "The pyramids across a skyline, which is a different photograph from standing underneath them.",
    ],
    visualDirection:
      "Monumental pyramids held at a distance, an elevated and composed frame, sunrise tones, dramatic flowing fabric against stone and sky.",
    image: null,
    imageAlt:
      "A flowing dress on a Giza rooftop at first light with the Pyramids of Giza across the skyline",
    imageIsPlaceholder: true,
    tone: "rooftop",
    faqs: [
      {
        question: "Do I need a ticket for the pyramids?",
        answer:
          "No. The shoot is on a private rooftop rather than inside the archaeological site, so there is no entry ticket and no queue.",
      },
      {
        question: "Why so early?",
        answer:
          "Because the site below does not open until 8am, which makes the first hour of the day one that no shoot inside the complex can sell. Between October and February the sun has only been up a few minutes when you start.",
      },
      {
        question: "Can we shoot at sunset instead?",
        answer:
          "Afternoon sessions run, but the roof closes before the earliest sunset of the year, so sunset itself is not something to promise. Ask us for your date and we will tell you what is actually possible.",
      },
    ],
    timeline: [
      {
        when: "Before first light",
        what: "A car collects you from your hotel. Door-to-door is in the price, so there is nothing to arrange and nothing to find in the dark.",
      },
      {
        when: "About an hour before the gates open",
        what: "You arrive on a private roof rather than at the archaeological site, so there is no ticket queue to stand in and no opening time to wait for. The dress is already there, in the colour you chose.",
      },
      {
        when: "The first hour of light",
        what: "The pyramids are catching the low sun and the plateau below is still closed, which is why this hour exists as a product at all. Nobody shooting inside the complex can be there yet.",
      },
      {
        when: "Thirty to forty-five minutes",
        what: "The shoot itself. You are directed the whole way through, so you do not need to know how to pose. An assistant stays out of frame and moves the dress, because a flying dress is not the wind doing it; it is a person throwing several kilos of fabric, over and over, until one throw is the photograph.",
      },
      {
        when: "Six to ten days later",
        what: "More than a hundred colour-graded photographs arrive. Not a handful of favourites, and not proofs you then pay to unlock.",
      },
    ],
    confirm: [
      "Current price: brochure and the live sister-brand page both say $199 per person.",
      "The booking window and last session time for this roof, as they stand now.",
    ],
  },
  {
    slug: "fayoum",
    metaDescription:
      "A flying dress photoshoot on the pale dunes and still lakes of Fayoum. $349 per person, including the dress, door-to-door transport and 100+ photographs.",
    eyeSlug: "fayoum-flying-dress-photoshoot",
    name: "Fayoum",
    title: "Fayoum: the Lakes and the White Dunes",
    eyebrow: "Under two hours from Cairo",
    priceUsd: 349,
    priceConfidence: "confirm",
    durationNote: "Four to six hours, including the driving between the locations.",
    gettingThere:
      "An hour and a half to two hours from Cairo or Giza. The shoot locations out there are Mudawara Mountain, the Wadi El Rayan waterfalls, the Arab Castles sand dunes and the Magic Lake.",
    gettingThereConfidence: "confirm",
    intro:
      "The furthest of the three and the strangest-looking. Pale dunes running down to still water, with a horizon that does not look like anywhere else in Egypt. A full day rather than a morning, and the photographs are the reason people take it.",
    whyThis: [
      "A landscape with water in it, which neither of the other two has.",
      "Pale sand instead of gold, so dark and jewel colours read completely differently here.",
      "The widest panoramas of the three.",
      "Four locations rather than one spot: Mudawara Mountain, the Wadi El Rayan waterfalls, the Arab Castles dunes and the Magic Lake.",
    ],
    visualDirection:
      "Surreal pale formations, luminous sand, water where the real portfolio supports it, strong silhouettes and wide desert panoramas.",
    image: null,
    imageAlt:
      "A flowing dress against pale dunes and still lake water in Fayoum",
    imageIsPlaceholder: true,
    tone: "fayoum",
    faqs: [
      {
        question: "How long does the day take?",
        answer:
          "An hour and a half to two hours each way, so three to four hours of driving across the day. What makes it a day rather than a morning is not only the distance but the moving between locations once you are out there. The photoshoot itself is the same 30 to 45 minutes.",
      },
      {
        question: "Why is it more than the other two?",
        answer:
          "The size of the day. It is the same shoot and the same inclusions, inside a full day that travels further than the other two and moves between four locations rather than staying at one.",
      },
    ],
    priceStory: {
      heading: "Why this one costs more than the pyramids or the dunes",
      body: [
        "It is the same photoshoot. The same dress, the same assistant, the same 30 to 45 minutes in front of the camera, the same hundred-plus colour-graded photographs afterwards. Nothing about the session is larger.",
        "What is larger is the day around it. Fayoum is an hour and a half to two hours from Cairo, so three to four hours of driving, and once you are out there the day moves between locations rather than staying at one: Mudawara Mountain, the waterfalls at Wadi El Rayan, the Arab Castles dunes and the Magic Lake. The car and the driver are yours for all of it. The other two locations give you your afternoon back. This one does not.",
        "What you get for the day is a landscape neither of the others can offer: pale sand instead of gold, and water in the frame. Dark and jewel colours read completely differently against it, and the panoramas are the widest of the three.",
      ],
    },
    tourItinerary: {
      heading: "Add the full day in Fayoum",
      lede:
        "The photoshoot is the reason to come and it is not the only thing out here. For a supplement on top of the shoot, the day becomes a full nine-hour Fayoum excursion with the session inside it, rather than a drive out and a drive back.",
      supplement: { kind: "upgrade", usd: 75 },
      durationNote: "About nine hours, door to door.",
      steps: [
        "Pick-up from your hotel.",
        "Drive to the Fayoum Oasis.",
        "Switch to a 4x4 for the desert.",
        "The prehistoric fossils in the Valley of the Whales.",
        "The Whales Museum and the Open Museum.",
        "Desert safari.",
        "Sandboarding on the dunes.",
        "Time at the camp.",
        "Bedouin lunch, barbecue, or vegan if you ask for it.",
        "Stargazing before the drive back.",
      ],
    },
    confirm: [
      "Current price: brochure says $349 per person.",
      "THE NINE-HOUR TOUR'S OWN INCLUSIONS. The owner confirmed $75 per person and the itinerary (November 2026). What that $75 covers of the 4x4, the museum entries, the lunch and the camp is not itemised, so the page does not itemise it.",
      // RESOLVED, November 2026, and left here as the record of how. This
      // read: "THE NAME. The brochure calls this 'White Desert / Fayoum' and
      // then describes Fayoum... If the product really does run to the White
      // Desert, the distance, the duration and the price all need revisiting."
      //
      // The owner then bought a separate White Desert product into existence,
      // two days with an overnight camp, which read as proof that they were
      // always two trips. It reopened briefly when the owner placed that
      // trip's camp beside the Magic Lake, which is in Fayoum, and it is now
      // CLOSED on the owner's own words rather than on my inference.
      "RESOLVED (3 November 2026), in the owner's words: \"These are two distinct experiences, with different locations, landscapes, and activities. They should be treated as two separate packages, not combined into one.\" The brochure's \"White Desert / Fayoum\" title was conflating them. This is the Fayoum day; the two-day trip runs from Bahariya Oasis. Kept as a note because customers still confuse the two and the copy on both pages is written to separate them.",
      "RESOLVED (3 November 2026): the shoot locations in Fayoum are Mudawara Mountain, the Wadi El Rayan waterfalls, the Arab Castles sand dunes and the Magic Lake. All four are named on the page.",
      "RESOLVED (3 November 2026): the drive is an hour and a half to two hours each way from Cairo or Giza, NOT the three hours the brochure said. The old figure was load-bearing: it was the whole stated reason this day costs more than the other two, on the page and in three articles. The price is unchanged at the owner's figure; what changed is the explanation, which is now the size of the day and the four locations rather than six hours in a car.",
      "HOW MANY OF THE FOUR LOCATIONS ONE BOOKING COVERS. Not stated. The page names the four as the shoot locations out there and says the day moves between locations; it does not promise all four, because nobody has said it does.",
    ],
  },
  // ---------------------------------------------------------------------------
  // THE FOURTH EXPERIENCE, WHICH WAS NOT ON THE SITE AT ALL.
  //
  // Confirmed by the October 2026 operating brief, which lists it alongside the
  // other three in its own comparison table. The brand was selling it and the
  // website did not mention it existed.
  //
  // IT SHIPS WITHOUT A PRICE, on purpose. The brief confirms the location, the
  // format and the six-hour duration, and says in terms that "the precise
  // inclusions, including transportation, yacht arrangements, and other
  // amenities, should be confirmed against the relevant package". So the page
  // says what is known and asks, rather than inventing a figure to fill the
  // slot where the other three have one.
  //
  // `eyeSlug` is empty because there is no Egypt Eye counterpart to take a
  // deposit against. The Book button does not render and the page offers an
  // enquiry, which is the right answer for a product with no confirmed price.
  // ---------------------------------------------------------------------------
  {
    slug: "red-sea-yacht",
    metaDescription:
      "A flying dress photoshoot on a yacht off Ain Sokhna, an hour and a half from Cairo on the Red Sea. $399 per person, about six hours including the drive.",
    eyeSlug: "",
    name: "Red Sea Yacht",
    title: "The Red Sea Yacht Experience",
    eyebrow: "Ain Sokhna, on the Red Sea",
    priceUsd: 399,
    priceConfidence: "confirm",
    durationNote: "About six hours for the whole experience, including the drive.",
    gettingThere:
      "Ain Sokhna, approximately an hour and a half from Cairo depending on where you set off from and the traffic.",
    gettingThereConfidence: "confirm",
    intro:
      "The only one of the four that happens on water. A yacht off Ain Sokhna on the Red Sea, photographed across a day rather than a session, with the sea where the other three have sand or stone.",
    whyThis: [
      "A marine setting, which none of the other three can offer.",
      "A day out rather than a shoot: the experience is the boat as much as the photographs.",
      "The furthest from the desert palette, so colour behaves completely differently.",
    ],
    visualDirection:
      "Open water, a high horizon, and fabric against blue rather than against sand. Light off the sea is harder and more directional than the dunes at dawn.",
    image: null,
    imageAlt:
      "A flying dress photographed on a yacht on the Red Sea at Ain Sokhna",
    imageIsPlaceholder: true,
    tone: "fayoum",
    faqs: [
      {
        question: "How long does the day take?",
        answer:
          "About six hours for the whole experience. Ain Sokhna is roughly an hour and a half from Cairo depending on your starting point and the traffic, so this is a day out rather than a morning.",
      },
      {
        question: "What does it cost?",
        answer:
          "$399 per person. Groups are discounted. Tell us how many of you there are and we will quote it, because the saving depends on the size of the party and the yacht arrangement for your date. Nothing is held until you have the figure in writing.",
      },
      {
        question: "Is transport included?",
        answer:
          "That is one of the things confirmed per booking rather than assumed. Tell us where you are staying and we will tell you what the day includes and what it costs.",
      },
    ],
    tourItinerary: {
      heading: "Make it the full day on the water",
      // CORRECTED BY THE OWNER, 3 November 2026. This first said the
      // activities were already inside the price. They are not: they are an
      // upgrade, and taking them is what turns a six-hour photoshoot into an
      // open-ended day. No figure has been set for it.
      lede:
        "The photoshoot on its own is about six hours. Add the activities and the day becomes the whole thing: fishing, snorkelling and lunch on board, out as long as the water allows.",
      supplement: { kind: "upgrade", usd: null },
      durationNote:
        "With the activities the day runs past six hours, and there is no fixed return time. You come back when the day is done rather than to a timetable.",
      steps: [
        "Pick-up from your hotel at 7:00 in the morning.",
        "Travel to Ain Sokhna, on the Red Sea coast.",
        "Board a private yacht for the day.",
        "A fishing session, with the equipment provided.",
        "Swimming and snorkelling over the reefs.",
        "Lunch on board, with fresh seafood among the options.",
        "Back to your hotel in the evening.",
      ],
    },
    confirm: [
      // RESOLVED 3 November 2026. Both figures were right and described
      // different products: six hours is the photoshoot, the longer day is the
      // photoshoot plus the activities upgrade.
      "THE PRICE OF THE ACTIVITIES UPGRADE. The owner confirmed it is an upgrade rather than included, and that it has no fixed return time. No figure has been given, so the page says it is quoted rather than naming one.",
      "The group discount: at what party size it starts and what it is worth. The $399 per person is confirmed; the saving is not yet a published figure.",
      "Exactly what the package includes: transport to Ain Sokhna, the yacht arrangement, catering, and any other amenity.",
      "Whether the yacht is chartered per booking or a standing arrangement.",
      "The maximum group size on the boat.",
      "Whether the photoshoot portion has its own duration within the six hours.",
    ],
  },
  // -------------------------------------------------------------------------
  // THE WHITE DESERT, added November 2026 from the owner's brief.
  //
  // The fifth shoot, the only overnight one, and the one that finally settles
  // a question this file has carried an open note about since the beginning:
  // the brochure called the Fayoum product "White Desert / Fayoum" and then
  // described Fayoum, three hours from Cairo. They are two different trips and
  // now both exist, so the Fayoum record's naming note can be closed and the
  // stories article that says Fayoum "is not the White Desert" can point here.
  //
  // IT IS PRICED BY PARTY SIZE, which nothing else here is. See partyPricing.
  //
  // IT IS ALL INCLUSIVE, confirmed by the owner on 3 November 2026.
  //
  // The first brief ended "flying dress, photographer, transfers, meals, and
  // accommodation inclusions should be confirmed at the time of booking", so
  // this page shipped naming none of them and carrying the gap in `confirm`.
  // Asked directly, the owner's answer was that the trip is all inclusive
  // with the dress and the photoshoot, which turns that same list from five
  // open questions into five inclusions.
  // -------------------------------------------------------------------------
  {
    metaDescription:
      "A two-day flying dress photoshoot out past Bahariya Oasis, with the Black Desert, Crystal Mountain, the White Desert, sandboarding and a night at a desert camp. From $400 per person.",
    slug: "white-desert",
    // No Egypt Eye counterpart, so no deposit button. The page offers an
    // enquiry, exactly as the yacht day does.
    eyeSlug: "",
    name: "White Desert",
    title: "Bahariya and the White Desert: two days, and a night under the stars",
    eyebrow: "Bahariya Oasis, two days and one night",
    // The better of the two party rates. partyPricing holds both and the
    // phrase helper renders this as a "from" so it cannot be read as the
    // price for travelling alone.
    priceUsd: 400,
    priceConfidence: "confirm",
    partyPricing: [
      { people: 1, totalUsd: 500 },
      { people: 2, totalUsd: 800 },
    ],
    durationNote: "Two days and one night, with the photoshoot on the first afternoon.",
    gettingThere:
      "Four to five hours west of Cairo or Giza to the Bahariya Oasis, then the Black Desert and the White Desert by Land Cruiser, with a night at a desert camp between them. Far enough out that it is a two-day trip rather than a long day.",
    gettingThereConfidence: "confirm",
    intro:
      "The furthest of the shoots and the only one with a night in it. Chalk formations weathered into shapes that look like a sphinx, a rabbit, a chicken, and plenty that look like nothing at all, with a flying dress among them at golden hour and a camp under the stars afterwards.",
    whyThis: [
      "All inclusive: the transfers, every meal, the night at the camp, the dress and the photoshoot are all in the price.",
      "The camp is shared tents, which is worth knowing before you book rather than on arrival.",
      "The only shoot here that includes a night in the desert rather than a drive home.",
      "Two deserts in one trip: volcanic black rock on the way out, white chalk at the end of it.",
      "Formations that exist nowhere else in Egypt, so the photographs do not look like anybody else's desert set.",
    ],
    visualDirection:
      "White chalk against a hard blue sky by day, long shadows off the formations at golden hour, and firelight at the camp after dark. Fabric against rock rather than against dunes.",
    image: null,
    imageAlt:
      "A flying dress among the white chalk formations of Egypt's White Desert at golden hour",
    imageIsPlaceholder: true,
    tone: "fayoum",
    timeline: [
      {
        when: "Day one, morning",
        what: "A Land Cruiser collects you from your hotel and the drive out begins, with a stop at a Bedouin cafeteria for tea on the way.",
      },
      {
        when: "Day one, midday",
        what: "The Black Desert: volcanic mountains, the climb up Panorama Mountain for the view across them, and Jabal Al-Marsous. A natural spring comes up out of the ground nearby.",
      },
      {
        when: "Day one, afternoon",
        what: "Crystal Mountain and its formations, sandboarding down the slopes, and then into the White Desert itself.",
      },
      {
        when: "Day one, golden hour",
        what: "The photoshoot. You choose the dress, and the formations and the low sun do the rest.",
      },
      {
        when: "Day one, evening",
        what: "Dinner at a desert camp, Bedouin style, and the night out there with the stars and very little else. The sleeping is shared tents rather than private rooms.",
      },
      {
        when: "Day two, morning",
        what: "Breakfast at the camp, the drive back out through the Black Desert, and a drop-off at your hotel in Cairo.",
      },
    ],
    faqs: [
      {
        question: "How long is this one?",
        answer:
          "Two days and one night. It is four to five hours out to Bahariya before the deserts even start, which is why it cannot be done in a day. The photoshoot is on the first afternoon, at golden hour, and the rest of the time is the deserts and the camp.",
      },
      {
        question: "How is it priced?",
        answer:
          "By the size of the party rather than per head, which is unusual here and is why two people pay less each than one person travelling alone. Both published rates are above. More than two is quoted rather than published.",
      },
      {
        question: "What is included?",
        answer:
          "It is all inclusive. The transfers from your hotel and back, every meal across the two days, the night in a shared tent at the desert camp, the dress and the photographer are all in the price. You are not paying for the trip and then paying again for the photoshoot inside it.",
      },
      {
        question: "Where do we sleep?",
        answer:
          "In shared tents at the desert camp. It is a Bedouin camp rather than a hotel, so it is comfortable and simple rather than private, and that is the part worth being sure about before you book. The night is included in the price.",
      },
      {
        question: "What if there are more than two of us?",
        answer:
          "The published rates cover one traveller and two. For a larger party we quote it rather than guessing, because what changes is the vehicle and the camp rather than a simple multiple. Tell us how many of you there are when you enquire.",
      },
      {
        question: "Is this the same as the Fayoum shoot?",
        answer:
          "No. They are two separate trips in two different directions and they get confused constantly. Fayoum is a single day, an hour and a half to two hours from Cairo, with lakes, waterfalls and pale dunes. This one is four to five hours out to Bahariya and then further still, takes two days with a night in the desert, and is black volcanic rock and white chalk rather than sand.",
      },
    ],
    confirm: [
      "RESOLVED (3 November 2026): the trip is all inclusive, with the dress and the photoshoot in the price. The five items the first brief left open (dress, photographer, transfers, meals, accommodation) are the inclusions, and the page now says so. What is NOT itemised is the detail of each: which meals, what the sleeping arrangement is. See below.",
      "RESOLVED (3 November 2026): four to five hours from Cairo or Giza to the Bahariya Oasis. On the page in three places, because it is the fact that explains why this cannot be a day trip. The distance in kilometres is still not given and the page does not guess one.",
      "RESOLVED (3 November 2026): parties above two are quoted on request. $500 for one and $800 for two stay the only published rates, and the page says a larger party is quoted rather than implying a per-head multiple.",
      "ANSWERED AND DELIBERATELY NOT PUBLISHED (3 November 2026): asked whether the shoot has a set length inside day one, the owner chose to leave it unstated. The page describes the afternoon and golden hour without committing to a number of hours. This is a decision, not a gap, and it should not be quietly filled in later with a guess.",
      "RESOLVED (3 November 2026): the sleeping arrangement is shared tents, and the meals are included. Both are on the page.",
      "RESOLVED (3 November 2026), and it is worth keeping the whole story because it nearly shipped. Asked whether the camp was a fixed site, the owner answered that it is a fixed site BESIDE THE MAGIC LAKE. The Magic Lake is in Wadi El Rayan, in Fayoum, an hour and a half to two hours southwest of Cairo. This trip runs four to five hours WEST to Bahariya and then on to Farafra, roughly 300km away from it. Both could not be true, so nothing was published and the conflict was put to the owner, who confirmed these are two separate products and that the Magic Lake is one of the FAYOUM shoot locations. The camp belongs to this trip; the Magic Lake does not.",
      "THE CAMP'S OWN LOCATION, still. Withdrawing the Magic Lake did not supply a replacement, so the page says \"a desert camp\" and \"shared tents\" and names no place. Whether it is one fixed Bedouin camp out past Bahariya or arranged per trip is unanswered, and the geography guard in scripts/check-flying-dresses.mts will reject a Fayoum place name if it is answered carelessly again.",
    ],
  },
];

/**
 * HOW A PACKAGE PRICE IS WRITTEN. ONE FUNCTION, EVERYWHERE.
 *
 * `priceUsd` became nullable when the Ain Sokhna yacht arrived with a
 * confirmed product and no confirmed price. Every page that rendered
 * `${pkg.priceUsd}` would have printed the string "$null" — not a crash, not
 * a build error, just a price-shaped lie on a page a customer is reading to
 * decide whether to spend money.
 *
 * There were eleven of those render sites. So there is one function, every
 * page calls it, and scripts/check-flying-dresses.mts fails if any page
 * interpolates the raw field again.
 */
export function packagePriceLabel(
  pkg: Pick<FlyingDressPackage, "priceUsd" | "partyPricing">
): string {
  if (pkg.priceUsd === null) return "Price on request";
  // Same reason as the phrase helper below: on a party-priced shoot this
  // number is the BEST per-person rate, and printed bare in the hero it
  // quotes the two-person price to somebody travelling alone.
  if (pkg.partyPricing && pkg.partyPricing.length > 0) return `from $${pkg.priceUsd}`;
  return `$${pkg.priceUsd}`;
}

/** The same answer for a sentence: "$179 per person" / "priced on request". */
export function packagePricePhrase(
  pkg: Pick<FlyingDressPackage, "priceUsd" | "partyPricing">
): string {
  if (pkg.priceUsd === null) return "priced on request";
  // A party-priced shoot has no single per-person rate: the White Desert is
  // $400 each for two and $500 for one alone. `priceUsd` holds the lower of
  // the two, so the phrase has to say "from" or it quotes the cheaper tier at
  // somebody travelling by themselves.
  if (pkg.partyPricing && pkg.partyPricing.length > 0) {
    return `from $${pkg.priceUsd} per person`;
  }
  return `$${pkg.priceUsd} per person`;
}

export function packageBySlug(slug: string): FlyingDressPackage | undefined {
  return packages.find((p) => p.slug === slug);
}

/**
 * The package sold as a given Egypt Eye photoshoot document, if any.
 *
 * This is the gate on this brand's own checkout page. Without it,
 * /secure/photoshoot/<any-slug> on flyingdressesegypt.com would take a
 * deposit for a desert safari in flying-dress chrome, under this brand's
 * name — the site telling a customer something untrue about who they are
 * buying from.
 *
 * The empty `eyeSlug` is excluded explicitly. Two packages carry one (the
 * creative sessions, which have no Egypt Eye counterpart that takes a
 * deposit), and `find` on an empty string would otherwise match the first of
 * them for a request with no slug at all.
 */
export function packageByEyeSlug(eyeSlug: string): FlyingDressPackage | undefined {
  if (!eyeSlug) return undefined;
  return packages.find((p) => p.eyeSlug === eyeSlug);
}

// ---------------------------------------------------------------------------
// ADD-ONS AND EXTRAS
//
// `fromPrice: true` preserves the brochure's "starts at" qualification. A
// price that is a floor must never be displayed as if it were the price —
// that is how a customer arrives expecting $35 and is quoted $60.
//
// `priceUsd: null` means nobody has supplied a price. It renders as
// "price on request" with a real enquiry path, never as "$0" or "Free".
// ---------------------------------------------------------------------------

export type AddOn = {
  id: string;
  label: string;
  /** null = price on request. Never 0. */
  priceUsd: number | null;
  /** True where the brochure says "starts at". */
  fromPrice: boolean;
  /**
   * The thing the price buys, when it is not the booking.
   *
   * Everything else here is a one-off charge on a session, so the figure needs
   * no unit. Accessories are $5 EACH, and "$5" on its own beside "Accessories"
   * reads as five dollars for the lot of them. Rendered as "$5 per piece".
   */
  priceUnit?: string;
  detail: string;
  /**
   * THE SAME FACT WITH NO FIGURE IN IT, for the home page.
   *
   * `detail` is the pricing page's wording and three of these have a number
   * written into the sentence — "Starts at $35", "Price on request". The home
   * page renders this column, so those numbers were appearing on a page the
   * owner had asked to be free of prices, and no check caught them: the
   * figures are in THIS file, while the guard was reading the page's source.
   *
   * Two fields rather than one stripping routine, because stripping is a
   * guess about where a sentence ends. These are written, and they say the
   * same thing: what the extra is and who it suits, which is what the home
   * page's column is for. The prices are one click away on /packages.
   */
  homeNote: string;
  confidence: Confidence;
};

export const addOns: AddOn[] = [
  {
    id: "light-makeup",
    label: "Light makeup",
    priceUsd: 35,
    fromPrice: true,
    detail: "Starts at $35. The final price depends on what you want, so it is confirmed with you rather than charged up front.",
    homeNote: "Done before the shoot, to whatever level you want. Confirmed with you rather than charged up front.",
    confidence: "confirm",
  },
  {
    id: "full-makeup",
    label: "Full makeup",
    priceUsd: 45,
    fromPrice: false,
    detail: "A full application before the shoot.",
    homeNote: "A full application before the shoot.",
    confidence: "confirm",
  },
  {
    id: "hairdresser",
    label: "Hairdresser",
    priceUsd: 45,
    fromPrice: true,
    detail: "Starts at $45. Worth considering for the dunes and Fayoum, where there is real wind.",
    homeNote: "Worth considering for the dunes and Fayoum, where there is real wind.",
    confidence: "confirm",
  },
  {
    id: "two-reels",
    // ONE REEL IS NOW INCLUDED FREE with every experience (October 2026
    // brief), so this $25 item can no longer be described as "two Reels" with
    // no mention of that: a customer could pay for something they already had.
    // The price is unchanged; what it buys is stated relative to the free one.
    label: "Extra Reels",
    priceUsd: 25,
    fromPrice: false,
    detail: "A short vertical edit is already included with every experience. This adds two more, cut for Reels and TikTok.",
    homeNote: "A Reel comes with every experience. This adds two more.",
    confidence: "confirm",
  },
  {
    // PRICED BY THE OWNER, 2 November 2026. It was "price on request" because
    // the October brief confirmed the service and not a figure.
    id: "professional-video",
    label: "Professional video production",
    priceUsd: 35,
    fromPrice: false,
    detail: "A separate piece of work from the Reel included with your session: a video specialist joins the team for the day and the footage is produced properly.",
    homeNote: "A video specialist joins the team. A different thing from the Reel that comes free.",
    confidence: "confirm",
  },
  {
    // "Customers requesting specific additional edits may select approximately
    // 7-10 preferred photographs. These specialized edits are charged
    // separately." Price not confirmed.
    // PRICED BY THE OWNER, 2 November 2026.
    id: "additional-editing",
    label: "Additional retouching",
    priceUsd: 39,
    fromPrice: false,
    detail: "Basic editing is included on all hundred-plus images. If you want deeper work on a handful, choose roughly seven to ten frames.",
    homeNote: "Deeper retouching on seven to ten frames of your choosing.",
    confidence: "confirm",
  },
  {
    // RESOLVED BY THE OWNER, OCTOBER 2026. It is the Nine Pyramids VIEW,
    // inside the Giza complex — not a lounge.
    //
    // The brochure called it "Nine Pyramids Lounge, within the Giza pyramid
    // area", while an earlier instruction said a Nine Pyramids rooftop
    // "offers pyramid views; it is not inside the archaeological complex".
    // This copy used to say neither, because getting it wrong is not a
    // cosmetic error: a session genuinely inside the archaeological area has
    // ticketing and permit implications a rooftop outside it does not, and
    // this brand's sister site runs a whole article on competitors blurring
    // exactly that line.
    //
    // The owner has now named it: the Nine Pyramids View, in the Giza
    // complex, on request. That is also the vantage point Egypt Eye already
    // sells by name — the one spot where all nine pyramids line up — so the
    // two brands now describe the same place the same way.
    // See docs/FLYING-DRESSES-BRIEF-CONFLICTS.md.
    // RENAMED AND REFRAMED BY THE OWNER, 3 November 2026, which is what
    // finally settles the question this entry has carried since the brochure.
    //
    // It was "Nine Pyramids Lounge" in the brochure, corrected to "Nine
    // Pyramids View, inside the Giza complex" in October, then called the
    // Lounge again in November. Two contradictory descriptions of somewhere
    // with real permit implications, and the price did not settle which.
    //
    // The owner's answer was to drop both: "Private Pyramids photoshoot
    // instead of all that". So the entry no longer describes a named vantage
    // point or claims anything about the archaeological complex, because
    // those were the contested parts and none of them has to be on the page
    // for the thing to sell.
    //
    // WHAT IT IS, in the owner's own framing: a SECOND photoshoot, bought on
    // top of the one already booked, so the client comes away with both
    // locations. That is the whole concept and it is what the copy now says.
    //
    // The id changed with the label. Nothing pins it: no add-on document
    // exists in the dataset, and the enquiry form resolves ids against this
    // same array rather than storing them.
    id: "private-pyramids",
    label: "Private Pyramids photoshoot",
    priceUsd: 99,
    fromPrice: false,
    detail: "A second photoshoot at the pyramids, added to the session you have already booked, so you come away with two locations rather than one. It is private, and the date is confirmed with the rest of your booking.",
    homeNote: "A second photoshoot at the pyramids on top of your session, so you get both locations.",
    confidence: "confirm",
  },
  {
    id: "additional-dress",
    label: "An additional dress",
    priceUsd: 99,
    fromPrice: false,
    detail: "A second look in the same session: a second colour, and the frames to go with it.",
    homeNote: "A second look in the same session: a second colour, and the frames to go with it.",
    confidence: "confirm",
  },
  {
    id: "own-custom-dress",
    label: "Own or customise a special dress",
    priceUsd: 249,
    fromPrice: false,
    detail: "Keep it. A dress made or customised for you rather than rented for the session.",
    homeNote: "Keep it. A dress made or customised for you rather than rented for the session.",
    confidence: "confirm",
  },
  {
    // The collection has been photographed, named and described since this
    // was written, so the sentence no longer has to apologise for a list it
    // cannot show. It still carries no figure, for the same reason as the
    // gawns above: none has been given.
    // PRICED BY THE OWNER, 2 November 2026: $5 PER PIECE, which is why this is
    // the one add-on carrying a unit. "$5" beside "Accessories" would read as
    // five dollars for all thirteen.
    id: "accessories",
    label: "Accessories",
    priceUsd: 5,
    fromPrice: false,
    priceUnit: "piece",
    detail: "Thirteen pieces, for the head, the neck, the ears, the arms and the hands, at $5 each. Pick the ones you want when you enquire, or ask us to suggest what goes with your dress. Charged on top of the shoot.",
    homeNote: "Pieces for the head, neck, ears, arms and hands, chosen before the day rather than on it.",
    confidence: "confirm",
  },
  {
    // CHARGED IN ADDITION, AND THE WORDING HAS TO CARRY THAT ON ITS OWN.
    //
    // This is the extra that gates the gawn picker in the enquiry form, so
    // for a lot of visitors this sentence is the only place they learn that
    // dressing a second person is not part of the shoot they just priced.
    // There is still no figure — the owner has not given one, and inventing
    // one is CLAUDE.md §7 — so what the sentence has to do instead is leave
    // nobody thinking it might be included. "Price on request" alone did
    // not: read quickly it sounds like a formality.
    // PRICED BY THE OWNER, 2 November 2026: "starts with $75 depending on
    // size". A FROM price, and the reason has to travel with it — a figure
    // that moves with size and is printed without that becomes the number
    // somebody expects to pay.
    id: "mens-attire",
    label: "Traditional attire for men",
    priceUsd: 75,
    fromPrice: true,
    detail: "Five styles of gawn, for a partner in the frame. From $75, depending on the size, and charged on top of the shoot rather than included in it. The exact figure is confirmed with you in writing before anything is agreed.",
    homeNote: "Five styles of gawn, for a partner in the frame. Charged on top of the shoot, quoted before you commit.",
    confidence: "confirm",
  },
];

// ---------------------------------------------------------------------------
// THE RENTAL SERVICES — the three new products
//
// Dress rental without a photoshoot, accessories, and men's attire.
//
// RentalService HAS NO PRICE FIELD. Not "price optional" — no field at all,
// exactly as lib/booking/outfits.ts omits it from Outfit, and for the same
// reason: the owner has confirmed no prices for any of these, so there must be
// nowhere in the data for an invented figure to live. Not a promise not to
// invent one — a structure in which one cannot be written.
// scripts/check-flying-dresses.mts asserts it.
//
// When prices arrive they belong in `addOns` above, which is already the
// priced shape, or in a new `priceUsd` field added deliberately with the
// owner's figures in hand.
// ---------------------------------------------------------------------------

/** How the customer gets the garment. Both confirmed by the owner. */
export type RentalDelivery = "hotel-delivery" | "collection";

export const RENTAL_DELIVERY_LABELS: Record<RentalDelivery, string> = {
  "hotel-delivery": "Delivered to your hotel",
  collection: "Collected from us in Cairo",
};

export type RentalService = {
  slug: string;
  name: string;
  title: string;
  eyebrow: string;
  /** One sentence, for cards and metadata. */
  summary: string;
  /** Editorial lead. */
  intro: string;
  /** What the customer actually receives. Only what is known. */
  youGet: string[];
  /** Explicitly what this is NOT, because rental-only is easy to misread. */
  notIncluded: string[];
  howItWorks: { title: string; detail: string }[];
  delivery: RentalDelivery[];
  /**
   * The rental window, if one is set. `null` because the owner has not stated
   * one — the research precedent in Cappadocia is a three-hour window, but
   * that is another company in another country and is not borrowed here.
   */
  durationNote: string | null;
  /** The wardrobe this service draws on. Empty renders as absent. */
  outfits: Outfit[];
  faqs: { question: string; answer: string }[];
  confirm: string[];
};

export const rentalServices: RentalService[] = [
  // -------------------------------------------------------------------------
  {
    slug: "dress-rental",
    name: "Rent a dress",
    title: "Rent a Dress, Without the Photoshoot",
    eyebrow: "Dress only",
    summary:
      "Rent one flying dress from the collection of thirteen and shoot it yourself. Delivered to your hotel in Cairo, or collected from us.",
    intro:
      "Not everyone needs a photographer. If you are travelling with someone who shoots, or you simply want the dress for your own camera and your own morning, this is the dress on its own: the same thirteen garments from the same collection, without the session built around them.",
    youGet: [
      "One flying dress from the collection of thirteen, in the colour you choose.",
      "Delivery to your hotel in Cairo, or collection from us, whichever suits you.",
    ],
    notIncluded: [
      "No photographer. The photographs are yours to take.",
      "No assistant. Someone has to hold and throw the fabric, and on a rental that is your own companion. It is more work than it looks.",
      "No transport to a location, and no access arranged. A rooftop with a pyramid view is a private roof, not a public one.",
      "No edited gallery, since there is no shoot to edit.",
    ],
    howItWorks: [
      {
        title: "Tell us the colour and the dates",
        detail: "Which dress, when you want it, and whether you would rather it came to your hotel or you came to us.",
      },
      {
        title: "We reply with the price and the terms",
        detail:
          "The rental price, how long you have it for, and what happens if it comes back damaged: in writing, before you commit to anything. Nothing is charged on this website.",
      },
      {
        title: "You collect it, or we bring it",
        detail: "Delivery to a Cairo hotel, or collection from us. Agreed in the same reply.",
      },
      {
        title: "Shoot it, and bring it back",
        detail: "The dress comes back to us at the end of the window.",
      },
    ],
    delivery: ["hotel-delivery", "collection"],
    durationNote: null,
    outfits: dresses,
    faqs: [
      {
        question: "How much does it cost?",
        answer:
          "We have not published a rental price, because we would rather quote you one that is right for the dress, the dates and where you are staying than put a number here that turns out not to apply. Ask and you get it in writing before anything is agreed.",
      },
      {
        question: "How long do I have the dress for?",
        answer:
          "That is part of what we confirm when you ask, along with the price. It depends on the dress and on your dates.",
      },
      {
        question: "Can you deliver it to my hotel?",
        answer:
          "Yes, in Cairo. Tell us the hotel and your dates and we will confirm it. You can also collect from us if that is easier.",
      },
      {
        question: "Can I take it to the Pyramids rooftop myself?",
        answer:
          "Not with a rental. That roof is private and the access is part of the photoshoot package, not something a dress comes with. If the rooftop is what you want, the Pyramids Rooftop shoot is the way to it.",
      },
      {
        question: "Do you have a size for me?",
        answer:
          "Ask. We have not published sizes because we would rather check the actual garment against what you tell us than publish a range and have the dress not fit on the day.",
      },
      {
        question: "What if it gets damaged?",
        answer:
          "The terms, including anything held as a deposit, come with your quote in writing. They are not something to find out about afterwards.",
      },
    ],
    confirm: [
      "THE RENTAL PRICE. Nothing is published. Research found rental-only established in Cappadocia at roughly a fifth of a full shoot, and no Egyptian operator selling it at all. The price is a commercial decision, not a figure to copy.",
      "The rental window: how many hours or days one rental runs for.",
      "The security deposit or damage terms, and whether a card or cash hold is taken.",
      "Whether delivery is free, charged, or limited to certain areas of Cairo.",
      "Which of the thirteen dresses are actually available to rent out unaccompanied. The whole collection is listed here, which assumes all thirteen are.",
      "Dress sizes and fit range.",
    ],
  },

  // -------------------------------------------------------------------------
  {
    slug: "accessories",
    name: "Accessories",
    title: "Accessories",
    eyebrow: "With a shoot, or on their own",
    summary:
      "Headpieces, collars, earrings, arm cuffs and rings, to wear with any shoot or any dress rental.",
    intro:
      "Thirteen pieces, photographed, named and grouped the way we group them: on the head, around the neck, earrings, around the arm, on the finger. Each one says where it is worn, because that is the part you cannot tell from a photograph and the part that decides whether it works with your dress. Quote a name, or the reference under it, and we will tell you whether the piece is free for your date and what it costs with your shoot.",
    youGet: [
      "Accessories to wear with a photoshoot or a dress rental.",
      "Pieces chosen before the day, so nothing is decided in a hurry at the location.",
    ],
    notIncluded: [],
    howItWorks: [
      {
        title: "Pick the pieces, or ask us to",
        detail:
          "Quote the reference under any piece below, or tell us the dress and the location and we will suggest what goes with it.",
      },
      {
        title: "We reply with the collection and the price",
        detail: "In writing, before anything is agreed.",
      },
    ],
    delivery: ["hotel-delivery", "collection"],
    durationNote: null,
    // STILL EMPTY, AND NOW FOR A DIFFERENT REASON.
    //
    // It was empty because nothing named a single accessory, and listing
    // "veil, crown, parasol" would have put three products on a page the
    // business might not own. The pieces have since been photographed and
    // they render from flyingDressAccessories.ts, which is a gallery.
    //
    // `outfits` is NOT a gallery. It is the Outfit type the Egypt Eye booking
    // picker reads, so an entry here becomes something a customer can select
    // inside a paid booking. The accessories have no price and no availability
    // behind them yet, so putting them in this array would offer a choice the
    // deposit does not cover. They go in when they can be sold, not when they
    // can be seen.
    outfits: [],
    faqs: [
      {
        question: "What accessories do you have?",
        answer:
          "Thirteen pieces, and they are all on this page with a photograph, a name and a note saying where each one is worn: three for the head, three for the neck, two pairs of earrings, three for the arm and two rings. Quote a name or the reference under it when you write.",
      },
      {
        question: "Can I rent accessories without a dress?",
        answer:
          "Ask and we will tell you honestly what is possible. Accessories are designed to go with the dresses, so most requests come with one.",
      },
      {
        question: "What do they cost?",
        answer:
          "Price on request. Nothing about accessory pricing is published, and we are not going to guess at it here.",
      },
    ],
    confirm: [
      "A LANDSCAPE FRAME of the collection together, for the top of this page. The thirteen individual frames are in.",
      "Accessory prices, or whether they are included with certain packages.",
      "Whether accessories can be rented without a dress at all.",
    ],
  },

  // -------------------------------------------------------------------------
  {
    slug: "mens-wear",
    name: "Men's wear",
    title: "Traditional Attire for Men",
    eyebrow: "Five styles",
    summary:
      "Five styles of traditional Egyptian gawn, for a partner in the frame or to rent on its own.",
    intro:
      "A flying-dress photograph with two people in it is a different picture from one with one. Five styles of traditional gawn, in the Saeedy and Bahary traditions of Upper Egypt and the Delta, plus a classic plain cut, worn in a shoot, or rented on their own the same way a dress is.",
    youGet: [
      "One gawn from the five styles, for a photoshoot or as a rental.",
      "Delivery to your hotel in Cairo, or collection from us.",
    ],
    notIncluded: [
      "Photographs, unless you are booking a photoshoot as well.",
    ],
    howItWorks: [
      {
        title: "Choose a style",
        detail:
          "All five are on this page. They are studio frames of the garments themselves, so if the look matters more than the name, that is what you are looking at. Ask and we will send more pictures of whichever one you are considering.",
      },
      {
        title: "We reply with the price and the fit",
        detail: "Including sizes, in writing, before anything is agreed.",
      },
      {
        title: "Wear it in your shoot, or rent it on its own",
        detail: "Either works. Rented alone it follows the same delivery and return as a dress.",
      },
    ],
    delivery: ["hotel-delivery", "collection"],
    durationNote: null,
    outfits: mensOutfits,
    faqs: [
      {
        question: "What is the difference between Saeedy and Bahary?",
        answer:
          "They are the two regional dress traditions the names come from: Saeedy from Upper Egypt, Bahary from the north and the Delta. What distinguishes our particular garments within each pair is something we would rather show you than describe: ask and we will send photographs.",
      },
      {
        question: "Can my partner wear one during my flying-dress shoot?",
        answer:
          "Yes, and it is one of the more common requests. Tell us when you enquire so the garment is there on the day.",
      },
      {
        question: "What does it cost?",
        answer:
          "Price on request. Nothing about men's attire pricing is published and we are not going to invent a figure here.",
      },
      {
        question: "Are there photographs of the five styles?",
        answer:
          "Yes, all five are on this page. They are studio frames of the garments themselves, with the model and the background created digitally, so what you are looking at is the real gawn rather than a photograph of a shoot. Ask us and we will send more pictures of whichever one you are considering.",
      },
    ],
    confirm: [
      "A LANDSCAPE FRAME of the five gawns together, for the top of this page. The five individual frames are in.",
      "What distinguishes Saeedy Gawn 1 from Saeedy Gawn 2, and Bahary Gawn 3 from Bahary Gawn 4. The brochure numbers them and does not say.",
      "Prices: both as a photoshoot add-on and as a standalone rental.",
      "Sizes available.",
      "Whether the brochure's numbering (1 to 5) is how the owner refers to them, or an artefact of the list.",
    ],
  },
];

export function rentalServiceBySlug(slug: string): RentalService | undefined {
  return rentalServices.find((s) => s.slug === slug);
}

// ---------------------------------------------------------------------------
// PAYMENT AND CANCELLATION
//
// The brochure's payment methods are reproduced. The cancellation terms are
// NOT: the brochure's 15-day and 7-day provisions overlap in a way that
// cannot be resolved without the owner, and publishing one reading of
// contradictory terms as settled policy is how a business ends up bound to
// something it did not mean.
//
// So `cancellation.published` is false and the page says the terms are
// confirmed in writing when a date is held. That is true, useful, and commits
// the business to nothing it has not agreed.
// ---------------------------------------------------------------------------

export const payment = {
  methods: [
    { label: "Visa and MasterCard", detail: "On the day of the shoot, on request." },
    { label: "PayPal", detail: null },
    { label: "Bank transfer", detail: null },
  ],
  confidence: "confirm" as Confidence,
  /**
   * NO CARD DETAILS ARE EVER COLLECTED BY THIS WEBSITE, AND THAT IS STILL THE
   * WHOLE POINT OF THIS SENTENCE.
   *
   * What changed is the clause around it. This used to open "No payment is
   * taken on this website", and the comment here used to say "there is no
   * checkout here and there will not be one until someone implements it
   * deliberately". Somebody implemented it deliberately: the deposit checkout
   * at app/flying-dresses/secure/[type]/[slug] takes a deposit on this
   * domain as soon as the PayPal credentials are set on the project.
   *
   * So the old wording was a sentence that was true when written and was
   * going to become false the moment an environment variable changed, on
   * five rendered surfaces at once (/packages, /rentals, both /experiences
   * blocks and the FAQ), with nothing in the repo to catch it.
   *
   * The replacement is true in BOTH states — before the credentials are set
   * and after — which is why it can go in now rather than having to be timed
   * against a dashboard change nobody would remember to make. It keeps the
   * reassurance that actually matters and that remains true either way: the
   * card form is PayPal's, on PayPal's pages, never ours.
   *
   * SANITY WINS OVER THIS STRING. The Studio holds a `paymentNote` field and
   * it had the old sentence typed into it, so changing this file alone would
   * have changed nothing on the live site. The Studio document was patched in
   * the same change. CLAUDE.md section 3.
   */
  note: "Card details are never typed into a form on this website. Where you pay a deposit online, PayPal collects them on its own pages.",
} as const;

export const cancellation = {
  /**
   * False on purpose. See the block comment above.
   */
  published: false,
  summary:
    "Deposits are non-refundable, and can usually be moved to another date or held as credit rather than lost. The exact notice periods and charges are confirmed in writing when we hold your date.",
  /**
   * The contradiction, recorded verbatim-in-substance so the next person does
   * not have to rediscover it.
   */
  ambiguity:
    "The brochure sets out both a 15-day and a 7-day provision for amendments and cancellations, and they overlap rather than nest. It is not determinable from the brochure alone which applies to a cancellation made, say, 10 days out, nor how the charge differs for payments made after the deposit. This needs the owner's answer before any cancellation policy is published.",
} as const;

// ---------------------------------------------------------------------------
// THE ENQUIRY MESSAGE
//
// What a visitor's choices turn into. Used by the WhatsApp buttons and by the
// enquiry form's WhatsApp fallback, so there is one encoder and one shape of
// message rather than a different one per button.
//
// It asks for availability confirmation explicitly, and says nothing that
// could be read as a booking. A WhatsApp click is a message, never a
// reservation — see also the note in lib/booking/outfits.ts about why a dress
// choice is a preference rather than a hold.
// ---------------------------------------------------------------------------

export type EnquiryDraft = {
  /** What they were looking at: a package, a rental service, or nothing. */
  subject?: string;
  name?: string;
  location?: string;
  date?: string;
  people?: string;
  dress?: string;
  mensOutfit?: string;
  /** Accessory names, already resolved against the collection by the caller. */
  accessories?: string[];
  extras?: string[];
  hotel?: string;
  delivery?: string;
  notes?: string;
};

export function flyingDressEnquiry(draft: EnquiryDraft = {}): string {
  const lines: string[] = [];
  lines.push(
    draft.subject
      ? `Hello Flying Dresses Egypt. I would like to ask about ${draft.subject}.`
      : "Hello Flying Dresses Egypt. I would like to ask about a flying-dress photoshoot."
  );
  lines.push("");

  const row = (label: string, value?: string) => {
    const v = value?.trim();
    if (v) lines.push(`${label}: ${v}`);
  };

  row("Name", draft.name);
  row("Location", draft.location);
  row("Preferred date", draft.date);
  row("People", draft.people);
  row("Dress", draft.dress);
  row("Men's attire", draft.mensOutfit);
  if (draft.accessories?.length) row("Accessories", draft.accessories.join(", "));
  if (draft.extras?.length) row("Extras", draft.extras.join(", "));
  row("Hotel / pickup area", draft.hotel);
  row("Delivery", draft.delivery);
  row("Notes", draft.notes);

  lines.push("");
  lines.push("Could you confirm availability and the price for these dates?");
  return lines.join("\n");
}

/**
 * The same draft, addressed to the inbox instead of the phone.
 *
 * WHY A `mailto:` RATHER THAN A SECOND LINK TO THE FORM. The form is better
 * for us — it is structured, it is captured, and it cannot be lost in a spam
 * folder. It is not better for everyone: a visitor who would rather write in
 * their own words, keep a copy in their sent items, or forward the thread to
 * the person they are planning this with has nowhere to do that, and the only
 * address on the site is in the footer. This gives the same prefilled message
 * WhatsApp gets, to the published address, from wherever they happen to be
 * standing on the page.
 *
 * It does NOT replace the form anywhere. Every page that had a form link
 * still has it; this sits beside it.
 */
export function mailtoHref(draft: EnquiryDraft = {}): string {
  const subject = draft.subject
    ? `Enquiry: ${draft.subject}`
    : "Flying Dresses Egypt enquiry";
  return (
    `mailto:${contact.email}` +
    `?subject=${encodeURIComponent(subject)}` +
    `&body=${encodeURIComponent(flyingDressEnquiry(draft))}`
  );
}

// ---------------------------------------------------------------------------
// NAVIGATION
//
// Six items. A single-product brand with a thirteen-item menu buries the
// product; the sister brand's nav is thirteen items because it sells tours,
// cruises, transfers, a boutique and a journal.
// ---------------------------------------------------------------------------

/**
 * SIX ITEMS, AND THAT IS A CEILING RATHER THAN A COINCIDENCE.
 *
 * The header is a wordmark, these links and a button, and measured across the
 * rendered page that content needs about 1440px before it stops running off
 * the side of the screen. Every item added here lowers the width at which the
 * desktop nav can appear at all.
 *
 * So the catalogue was added by RESTRUCTURING rather than appending: Packages
 * and Questions moved to the footer, which already linked both, and the two
 * new sections took their places. "Experiences" became "Photoshoots" because
 * it now has to mean one specific thing beside Celebrations and Creative.
 */
// SHORT FORM, as of 1 November 2026. These were prefixed with
// FLYING_DRESSES_PATH, which made every nav link point at a second crawlable
// copy of the site. See the note on fdPath in app/flying-dresses/_lib/seo.ts.
export const nav: { label: string; href: string }[] = [
  { label: "Photoshoots", href: "/experiences" },
  { label: "Celebrations", href: "/celebrations" },
  { label: "Creative", href: "/creative" },
  { label: "The Wardrobe", href: "/wardrobe" },
  { label: "Rent & Hire", href: "/rentals" },
  { label: "About", href: "/about" },
];

/**
 * SIX ITEMS IS THE CEILING, AND IT WAS MEASURED RATHER THAN GUESSED.
 *
 * `.fd-nav` appears at 72rem (1152px), where the header has to fit the
 * wordmark, these labels and the enquire button on one line. A seventh label
 * was added for the stories section and then taken out again, because
 * Chromium at the breakpoint reported this:
 *
 *            wordmark width     6 items    7 items
 *            1152px (nav on)      81px       0px   <- the logo disappears
 *            1200px              122px      30px
 *            1280px              135px      97px
 *            1440px              135px     135px
 *
 * The logo is the flex item that gives, so a seventh label does not overflow
 * the bar: it silently eats the owner's logo between 1152px and about 1400px.
 * That is the fault the owner reported as a narrow menu bar, returning by a
 * different route, and it is invisible on a 1440px laptop and on a phone.
 *
 * So the stories section is reached from the footer and from the home page
 * instead. If a seventh item is ever genuinely needed, the fix is the header
 * layout, not one more entry: check-flying-dresses.mts fails past six.
 */
export const NAV_MAX_ITEMS = 6;
