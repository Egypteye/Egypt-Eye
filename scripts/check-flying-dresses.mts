/**
 * Guards Flying Dresses Egypt — a second brand, on its own domain, in this
 * same app, whose failure modes are all silent.
 *
 * WHAT THIS FILE IS ACTUALLY FOR
 *
 * Almost nothing here is a crash. A rental service that quietly grows a price
 * field, a dress photograph pointing at a path that no longer exists, a men's
 * gawn that acquires a colour swatch, a booking button aimed at a renamed
 * Sanity document — every one of those renders a perfectly healthy-looking
 * page and is wrong. Several of them are wrong about money or about what the
 * business owns, which is the kind of wrong that costs a customer.
 *
 * EVERY ASSERTION BELOW WAS PROVEN BY BREAKING THE THING IT GUARDS AND
 * WATCHING IT GO RED, then restoring it. That is not ceremony — CLAUDE.md §4
 * records three separate guards in this project that passed on the broken
 * version. The notes under each section say what was broken to prove it.
 */
import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { execSync } from "node:child_process";
import {
  NAV_MAX_ITEMS,
  addOns,
  brand,
  packageIncludes,
  packagePriceLabel,
  packagePricePhrase,
  cancellation,
  contact,
  dresses,
  flyingDressEnquiry,
  mensOutfits,
  nav,
  packages,
  packageByEyeSlug,
  rentalServices,
  urgentCall,
  wardrobe,
} from "../src/content/flyingDresses.js";
import { canCompleteBookingHere } from "../src/lib/booking/paypalConfig.js";
import {
  LOOKBOOK_NOTE,
  NAMING_NOTE,
  accessoryCategories,
  accessoryItems,
} from "../src/content/flyingDressAccessories.js";
import {
  FLYING_DRESS_COLLECTION,
  MENS_OUTFITS,
} from "../src/content/outfitCollection.js";
import { isFlyingDressesHost } from "../src/lib/brand/flyingDressesHost.js";
import { photoshoots } from "../src/content/photoshoots.js";
import {
  agency,
  allSlots,
  type ImageSlot,
  categoryPhoto,
  location,
  reference,
  empty,
  shootGenerated,
  shootPhoto,
  shootRetouched,
  visibleCredit,
} from "../src/app/flying-dresses/_lib/assets.js";
import { shootAerial, shootReels } from "../src/app/flying-dresses/_lib/shootReels.js";
import { coverFor, shootArt } from "../src/app/flying-dresses/_lib/shootArt.js";
import { DRIVE_COLOUR_FOLDER, dressPhotos } from "../src/app/flying-dresses/_lib/dressPhotos.js";
import {
  UNATTRIBUTED_SHOOT,
  WARDROBE_PRICE_NOTE,
  dressPages,
} from "../src/content/flyingDressWardrobe.js";
import { marqueeColours, marqueePlaces } from "../src/app/flying-dresses/_lib/marquee.js";
import { flyingDressGalleryById } from "../src/content/flyingDressGalleries.js";
import {
  ROOFTOP_LOCATION_NOTE,
  VENUE_DEPENDENCY,
  experienceCategories,
  flyingDressExperiences,
} from "../src/content/flyingDressExperiences.js";
import {
  canonicalFlyingDressPath,
  legacyFlyingDressRedirect,
} from "../src/content/flyingDressRedirects.js";
import {
  ADDITIONAL_HOUR_DISCOUNT_PERCENT,
  DEPOSIT_PERCENT,
  ROOFTOP_HOURLY_USD,
  additionalHourCents,
  bookingTerms,
  audiences,
  creatorFaqs,
  creatorSteps,
  creatorsVenue,
  depositOnCents,
  discountedHourCents,
  firstHourCents,
  optionalServices,
  rooftopAccess,
  rooftopQuote,
} from "../src/content/flyingDressCreators.js";
import {
  EGYPT_EYE_FLYING_DRESS_STORIES,
  flyingDressStories,
  liveStories,
  storyPlainText,
  relatedStories,
  storyClusters,
  storyLinkTargets,
  storyWordCount,
  liveStoryBySlug,
} from "../src/content/flyingDressStories.js";
import { flyingDressRoutes, isFlyingDressRoute } from "../src/content/flyingDressRoutes.js";
import type { StoryFrame } from "../src/content/flyingDressStories.js";
import {
  CHARGE_LABEL,
  cake as celebrationCake,
  celebrationDecorations,
  celebrationLines,
  celebrationOccasionById,
  celebrationOccasions,
  celebrationPayment,
  music as celebrationMusic,
  transport as celebrationTransport,
} from "../src/content/flyingDressBirthday.js";
import { isCelebrationExperience, mergeFaqs } from "../src/content/flyingDressExperiences.js";
import { occasions, occasionByCategory } from "../src/content/flyingDressOccasions.js";
import {
  RATES_EVENT_PHOTOGRAPHY,
  RATES_INCLUDE_DECORATION,
  displayFor,
  fillRates,
  localRateCard,
  rateTokensIn,
  rates,
  RATE_TOKENS,
} from "../src/content/flyingDressRates.js";
import {
  productionClips,
  audioRecording,
  musicSetups,
  notSupplied,
  productionServices,
  rooftopRate,
  shootApproach,
} from "../src/content/flyingDressMusic.js";
import {
  revealDecorations,
  revealPayment,
  revealThemeById,
  revealThemes,
} from "../src/content/flyingDressGenderReveal.js";
import {
  proposalDecorations,
  proposalPayment,
  proposalVenue,
} from "../src/content/flyingDressProposal.js";
// The PURE merge module, deliberately — content.ts reaches the Sanity client,
// which reaches env.ts, which throws here. CLAUDE.md §6.
import {
  mergeAddOns,
  mergePackages,
  mergeProposalPage,
  mergeRateCard,
  mergeRentals,
  mergeRevealPage,
  mergeSettings,
  mergeWardrobe,
  hotspotToFocus,
  type FdProposalPageDoc,
  type FdRateCardDoc,
  type FdRevealPageDoc,
  type FdSettingsDoc,
} from "../src/app/flying-dresses/_lib/contentMerge.js";
import { hardenFlyingDressGallery } from "../src/lib/sanityShape.js";
import type { FlyingDressGallery } from "../src/content/types.js";

const errors: string[] = [];
/** Signature matches the other check scripts: label first, condition second. */

/**
 * A JPEG's real pixel dimensions, read from its SOF marker.
 *
 * Written here rather than pulled in as a dependency: it is twenty lines, the
 * check scripts run offline, and adding a package to assert on four hundred
 * bytes of header would be the more expensive of the two.
 */
function imageSizeOf(path: string): { width: number; height: number } {
  const b = readFileSync(path);
  let i = 2;
  while (i < b.length - 9) {
    if (b[i] !== 0xff) {
      i += 1;
      continue;
    }
    const marker = b[i + 1];
    // SOF0..SOF15, excluding the four that are not frame headers.
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc, 0xd8].includes(marker)) {
      return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
    }
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd9)) {
      i += 2;
      continue;
    }
    i += 2 + b.readUInt16BE(i + 2);
  }
  return { width: 0, height: 0 };
}

const ok = (label: string, condition: boolean) => {
  if (!condition) errors.push(label);
};

const read = (path: string) => readFileSync(path, "utf8");

// ---------------------------------------------------------------------------
// 1. A RENTAL SERVICE CANNOT CARRY A PRICE
//
// The owner has confirmed no price for dress rental, accessories or men's
// wear, so `RentalService` has no price field AT ALL — not "price optional".
// There must be nowhere in the data for an invented figure to live.
//
// Asserted against the source text rather than the values, because a value
// check passes trivially on a type that has the field and happens to leave it
// undefined today. Proven by adding `priceUsd: number;` to the RentalService
// type: red. Removed: green.
// ---------------------------------------------------------------------------
const contentSource = read("src/content/flyingDresses.ts");

const rentalTypeStart = contentSource.indexOf("export type RentalService = {");
ok("content/flyingDresses.ts no longer declares a RentalService type", rentalTypeStart !== -1);
if (rentalTypeStart !== -1) {
  const rentalTypeBlock = contentSource.slice(
    rentalTypeStart,
    contentSource.indexOf("\n};", rentalTypeStart)
  );
  ok(
    "the RentalService type has grown a price field — rental, accessories and men's wear are quoted, " +
      "and a field for a price is a place for an invented one to live. Put real prices in `addOns` instead.",
    !/\bprice|\bamount|\bcost|\bfee|Usd\b/i.test(rentalTypeBlock)
  );
}

// And no rental service's own prose may quote a figure either, since all three
// are price-on-request. Proven by writing "from $40" into the dress-rental
// intro: red.
for (const service of rentalServices) {
  const prose = [
    service.title,
    service.summary,
    service.intro,
    ...service.youGet,
    ...service.notIncluded,
    ...service.howItWorks.map((s) => `${s.title} ${s.detail}`),
    ...service.faqs.map((f) => `${f.question} ${f.answer}`),
  ].join(" ");
  ok(
    `the "${service.slug}" hire service quotes a figure in its own copy, but it is sold price-on-request — ` +
      "a number here is one nobody has confirmed",
    !/[$£€]\s?\d/.test(prose)
  );
}

// ---------------------------------------------------------------------------
// 2. NOTHING UNCONFIRMED SHIPS AS SETTLED
//
// Each package and each hire service must record what still needs the owner's
// answer. An empty `confirm` list means somebody decided a brochure figure was
// independently verified without saying so.
//
// Proven by emptying the Fayoum package's `confirm` array: red.
// ---------------------------------------------------------------------------
for (const pkg of packages) {
  ok(`package "${pkg.slug}" has an empty confirm list`, pkg.confirm.length > 0);
  ok(`package "${pkg.slug}" has no FAQs`, pkg.faqs.length > 0);
  ok(`package "${pkg.slug}" has no "why this one" reasons`, pkg.whyThis.length > 0);
  // NULL IS A LEGITIMATE PRICE STATE and means "on request" — the Red Sea
  // yacht is a confirmed product whose price the October 2026 brief
  // deliberately does not confirm. Zero is not: it renders as free.
  ok(
    `package "${pkg.slug}" has a price of ${pkg.priceUsd}, which is neither a positive whole number of dollars nor a deliberate "on request"`,
    pkg.priceUsd === null || (Number.isInteger(pkg.priceUsd) && pkg.priceUsd > 0)
  );
  ok(
    `package "${pkg.slug}" has no durationNote — the site would have nothing to print where it used to say "30 to 45 minutes"`,
    pkg.durationNote.trim().length > 0
  );
  ok(
    `package "${pkg.slug}" has no priceConfidence, so the page cannot tell a confirmed price from a brochure one`,
    pkg.priceConfidence === "verified" || pkg.priceConfidence === "confirm"
  );
}

for (const service of rentalServices) {
  ok(`hire service "${service.slug}" has an empty confirm list`, service.confirm.length > 0);
  ok(`hire service "${service.slug}" has no FAQs`, service.faqs.length > 0);
  ok(`hire service "${service.slug}" lists nothing under "what you get"`, service.youGet.length > 0);
  ok(
    `hire service "${service.slug}" offers no way to receive the garment`,
    service.delivery.length > 0
  );
}

// The cancellation contradiction must stay recorded for as long as it is
// unresolved. This is written so it keeps working AFTER the owner answers:
// publishing a policy is allowed, publishing nothing while also recording
// nothing is not.
//
// Proven by blanking `cancellation.ambiguity` while `published` is false: red.
ok(
  "no cancellation policy is published and no reason is recorded either — the brochure's 15-day and 7-day " +
    "provisions contradict each other, and that has to stay written down until the owner resolves it",
  cancellation.published || cancellation.ambiguity.trim().length > 0
);

// ---------------------------------------------------------------------------
// 3. PRICES THAT ARE FLOORS MUST SAY SO
//
// The brochure says "starts at $35" for light makeup and "starts at $45" for
// the hairdresser. A floor displayed as if it were the price is how a customer
// arrives expecting $35 and is quoted $60.
//
// Proven by flipping light makeup's `fromPrice` to false while leaving
// "Starts at $35" in its detail — and separately by removing the words from
// the detail while leaving the flag true. Both red.
// ---------------------------------------------------------------------------
for (const addOn of addOns) {
  ok(
    `add-on "${addOn.id}" has a price of 0 — nothing here is free, and a zero reads as "included"`,
    addOn.priceUsd !== 0
  );
  if (addOn.priceUsd !== null) {
    ok(
      `add-on "${addOn.id}" has a price of ${addOn.priceUsd}, which is not a whole number of dollars`,
      Number.isInteger(addOn.priceUsd) && addOn.priceUsd > 0
    );
  }
  if (addOn.fromPrice) {
    ok(
      `add-on "${addOn.id}" is a starting price but its detail never says so, so the page presents a floor as the price`,
      /\b(starts? at|from)\b/i.test(addOn.detail)
    );
  }
  if (addOn.priceUsd === null) {
    ok(
      `add-on "${addOn.id}" has no price and does not say it is on request`,
      /request|ask/i.test(addOn.detail)
    );
  }
}

// ---------------------------------------------------------------------------
// 4. INSTANT BOOKING POINTS AT A PRODUCT THAT EXISTS
//
// Each package's `eyeSlug` names the Egypt Eye photoshoot that IS that shoot.
// BookingRail loads it from Sanity and asks productRail() for the deposit. A
// slug renamed in the Studio turns the booking button into a 404 — and the
// button looks perfectly fine until somebody with a card clicks it.
//
// Checked against the repo's own photoshoot list, which is the fallback the
// fetcher uses and the only copy reachable offline.
//
// Proven by changing one eyeSlug to "flying-dress-photoshoots": red.
// ---------------------------------------------------------------------------
const photoshootSlugs = new Set(photoshoots.map((p) => p.slug));
for (const pkg of packages) {
  // AN EMPTY eyeSlug IS NOT A BROKEN ONE. The Red Sea yacht has no Egypt Eye
  // counterpart to take a deposit against, so BookingRail gets no product back
  // and the Book button does not render; the page offers an enquiry instead.
  //
  // THIS USED TO ASSERT `priceUsd === null`, AND THAT WAS THE WRONG TEST.
  // It stood in for "nothing here can offer a booking", on the assumption that
  // an unbookable product would never carry a price. The owner then priced the
  // yacht at $399 per person while it still has no Egypt Eye product, which is
  // a perfectly coherent state — this whole brand takes no payment on its own
  // site — and the guard failed a true thing.
  //
  // So it now checks the real failure instead: the rail looks the slug up, and
  // the only way an empty one produces a button is if a photoshoot with an
  // empty slug exists for it to match. That, not the price, is what would put
  // a Book button in front of a customer with nothing behind it.
  if (pkg.eyeSlug === "") {
    ok(
      `package "${pkg.slug}" has an empty eyeSlug and a photoshoot with an empty slug exists for it to match, ` +
        "so the rail would offer a Book button with nothing behind it",
      !photoshootSlugs.has("")
    );
    continue;
  }
  ok(
    `package "${pkg.slug}" books Egypt Eye product "${pkg.eyeSlug}", which is not a photoshoot in this repo — ` +
      "the deposit button would 404",
    photoshootSlugs.has(pkg.eyeSlug)
  );
}
{
  // EMPTY IS NOT A PRODUCT, so two packages with no Egypt Eye counterpart are
  // not pointing at the same thing. This counted "" as a slug, which was fine
  // while the yacht was the only shoot without a counterpart and broke the
  // moment the White Desert became the second. The graceful empty case is
  // already handled above, one package at a time.
  const booked = packages.map((p) => p.eyeSlug).filter((slug) => slug !== "");
  ok(
    "two Flying Dresses packages point at the same Egypt Eye product, so one of them books the wrong shoot",
    new Set(booked).size === booked.length
  );
}

// THE TWO BRANDS MUST QUOTE ONE PRICE FOR ONE SHOOT.
//
// This brand's pages print the price from content/flyingDresses.ts while the
// booking rail prints it from Sanity via productRail(). If those two ever
// disagree, one page shows a customer two different prices for the same shoot
// — which is EXACTLY the live bug this build found on egypteyetravel.com's
// /photoshoots page, where the listing says $349 and the FAQ on the same page
// says $219 (recorded in docs/FLYING-DRESSES-OWNER-CONFIRMATIONS.md §5).
//
// Sanity is unreachable from a check script, so this asserts against the
// repo's own photoshoot fallback, which is the offline stand-in for it. Both
// in-repo copies were verified equal to the live Sanity values when written.
// If the owner changes a price in Studio, update BOTH and this stays true.
//
// Proven by setting the Fayoum package to 299: red.
for (const pkg of packages) {
  const eye = photoshoots.find((p) => p.slug === pkg.eyeSlug);
  if (!eye?.price) continue;
  ok(
    `Flying Dresses prices "${pkg.slug}" at $${pkg.priceUsd} while Egypt Eye prices the same shoot ` +
      `("${pkg.eyeSlug}") at $${eye.price.amount} — one shoot, two prices, and the booking rail reads the other one`,
    eye.price.amount === pkg.priceUsd
  );
}

// ---------------------------------------------------------------------------
// 5. ONE WARDROBE, NOT TWO COPIES OF IT
//
// Egypt Eye's photoshoots and this brand rent out the same physical garments.
// Both must read content/outfitCollection.ts, by identity — not by having
// equal-looking arrays, which is exactly the state that drifts.
//
// Proven by re-declaring `dresses` as its own literal array in
// flyingDresses.ts with identical contents: red, because identity differs.
// ---------------------------------------------------------------------------
// Asserted structurally rather than by reference identity.
//
// `dresses === FLYING_DRESS_COLLECTION` is true in the app and CANNOT be
// observed here: content/flyingDresses.ts imports "./outfitCollection" while
// a check script imports "../src/content/outfitCollection.js", and tsx treats
// those two specifiers as two modules — so the array is loaded twice and the
// references differ even though the app only ever sees one. An identity check
// here fails on correct code, which is worse than no check.
//
// So the real failure mode is guarded directly instead: a brand file that
// declares its OWN dress list rather than importing the shared one. That is
// the thing that drifts, and it is visible in the source.
//
// Proven by pasting the twelve-dress literal back into flyingDresses.ts in
// place of the re-export: red on both the import and the literal assertion.
for (const [file, source] of [
  ["content/flyingDresses.ts", contentSource],
  ["content/photoshoots.ts", read("src/content/photoshoots.ts")],
] as const) {
  ok(
    `${file} no longer imports the shared wardrobe from ./outfitCollection`,
    /from "\.\/outfitCollection"/.test(source)
  );
  ok(
    `${file} declares its own garment list again — two copies of one wardrobe drift until the sister sites ` +
      "disagree about a dress",
    !/name:\s*"(Cherry|Emerald|BronZey)"/.test(source)
  );
}

// And the two views of it still agree, item for item.
ok(
  "the dress list this brand exports no longer matches the shared collection",
  JSON.stringify(dresses) === JSON.stringify(FLYING_DRESS_COLLECTION)
);
ok(
  "the men's list this brand exports no longer matches the shared collection",
  JSON.stringify(mensOutfits) === JSON.stringify(MENS_OUTFITS)
);
ok("the shared collection no longer holds thirteen dresses", FLYING_DRESS_COLLECTION.length === 13);

// ---------------------------------------------------------------------------
// The copy counts the dresses, so the copy drifts when the wardrobe grows.
//
// Two stories are built around the size of the collection — one of them
// enumerates every dress by name — and the rental copy sells "the collection
// of N". Adding Hot Pink made six sentences false at once, in an article a
// customer reads to choose a colour. Nothing caught it; these do.
// ---------------------------------------------------------------------------
const COUNT_WORDS: Record<number, string> = {
  11: "eleven", 12: "twelve", 13: "thirteen", 14: "fourteen", 15: "fifteen", 16: "sixteen",
};
const expectedCountWord = COUNT_WORDS[FLYING_DRESS_COLLECTION.length];
// Comments are stripped first. A comment reading "there were eleven of those
// render sites" is not a claim about the wardrobe, and flagging it trains the
// next person to ignore this check.
const withoutComments = (source: string) =>
  source.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:])\/\/.*$/gm, "$1");
// Every file that states the size of the collection to a customer.
//
// This list began as the two content files, and that was not enough: adding a
// thirteenth dress left "Twelve flying dresses and five traditional gawns"
// sitting above a grid of thirteen, the wardrobe page's meta description
// naming twelve by name, and six more on the brand's home page. None of them
// live in src/content. A count can be written anywhere the brand has prose,
// so this walks the whole Flying Dresses app rather than naming files.
const countedSources = [
  ["content/flyingDressStories.ts", withoutComments(read("src/content/flyingDressStories.ts"))],
  ["content/flyingDresses.ts", withoutComments(contentSource)],
  ["content/outfitCollection.ts", withoutComments(read("src/content/outfitCollection.ts"))],
  ["content/photoshoots.ts", withoutComments(read("src/content/photoshoots.ts"))],
  ...readdirSync("src/app/flying-dresses", { recursive: true, encoding: "utf8" })
    .filter((f) => /\.(ts|tsx)$/.test(f))
    .map((f): [string, string] => [
      `app/flying-dresses/${f}`,
      withoutComments(read(`src/app/flying-dresses/${f}`)),
    ]),
] as const;

ok(
  `the wardrobe has grown past the count words this check knows (${FLYING_DRESS_COLLECTION.length} dresses)`,
  Boolean(expectedCountWord)
);
// One word other than the size is legitimate, and only in one construction:
// "somewhere to put the other twelve colours" is correct prose about thirteen
// dresses, because the writer is counting the ones you are NOT wearing.
//
// It is allowed ONLY directly after "other". A blanket exemption for
// size-minus-one would have gutted this check: a wardrobe that grows from
// twelve to thirteen leaves copy saying "twelve", which is precisely
// size-minus-one and precisely the drift being guarded against.
const otherWord = COUNT_WORDS[FLYING_DRESS_COLLECTION.length - 1];
for (const [file, raw] of countedSources) {
  const source = otherWord ? raw.replace(new RegExp(`\\bother ${otherWord}\\b`, "gi"), " ") : raw;
  for (const [, word] of Object.entries(COUNT_WORDS)) {
    if (word === expectedCountWord) continue;
    ok(
      `${file} still says "${word}" about a collection that now holds ${FLYING_DRESS_COLLECTION.length}`,
      // "standing in the sun at eleven" is a clock time, not a count of
      // dresses. A check that flags it is a check people learn to ignore.
      !new RegExp(
        `(?<!\\b(?:at|until|till|by|past|gone|before|after|around|since)\\s)\\b${word}\\b(?![- ]day)`,
        "i"
      ).test(source)
    );
  }
}
for (const dress of FLYING_DRESS_COLLECTION) {
  ok(
    `"${dress.name}" is missing from the story that lists the collection by name`,
    read("src/content/flyingDressStories.ts").includes(dress.name)
  );
}
ok(
  "the shared men's collection no longer holds five gawns, but the rooftop FAQ promises five styles",
  MENS_OUTFITS.length === 5
);

const ids = wardrobe.map((o) => o.id.toLowerCase());
ok(
  "two garments in the wardrobe share an id, and a booking matches on the id — one of them cannot be selected",
  new Set(ids).size === ids.length
);
for (const outfit of wardrobe) {
  ok(`a garment has no name (id "${outfit.id}")`, outfit.name.trim().length > 0);
}

// A gawn must never carry a colour swatch. There is no colour that "Bahary
// Gawn" means, so a hex would be inventing a product attribute — and the UI
// would render it as the garment.
//
// Proven by adding hex: "#cccccc" to Saeedy Gawn 1: red.
for (const outfit of MENS_OUTFITS) {
  ok(
    `men's outfit "${outfit.id}" has a colour swatch, but it is sold by regional cut rather than colour — ` +
      "a swatch here presents an invented attribute as the garment",
    outfit.hex === undefined
  );
}

// Every dress, by contrast, needs either a photograph or a swatch, or its tile
// renders as an empty box. Proven by deleting Cherry's hex: red.
for (const dress of FLYING_DRESS_COLLECTION) {
  ok(
    `dress "${dress.id}" has neither a photograph nor a colour, so its tile renders blank`,
    Boolean(dress.hex) || Boolean(dress.image)
  );
}

// ---------------------------------------------------------------------------
// 6. EVERY PHOTOGRAPH THE SITE CLAIMS TO HAVE, IT HAS
//
// A missing image file is a broken slot on a photography site, and next/image
// fails at request time rather than at build time — so nothing catches it
// before a visitor does.
//
// Proven by pointing one slot at /photos/about/does-not-exist.jpg: red.
// ---------------------------------------------------------------------------
/**
 * THE ONLY FILES THAT MAY BE CALLED THE AGENCY'S OWN WORK.
 *
 * This list is the point of the whole check. "agency" is a claim about
 * provenance, and on a photography site a false one is the worst thing the
 * code can say: it presents somebody else's picture as proof of what this
 * business delivers. Adding a line here is therefore a deliberate act with a
 * reason attached, never a convenience.
 *
 * The first two were already published on egypteyetravel.com as creator
 * collaborations. The rest came from the owner in October 2026, from their own
 * client shoots, through a Drive folder they shared for this purpose; the EXIF
 * on the originals reads "egypt-eye-travel / EGYPT.EYE". The shoot each frame
 * came from is recorded beside it in _lib/dressPhotos.ts and in the credit on
 * the slot itself, so any one of them can be traced back.
 */
const AGENCY_WORK = new Set([
  "/photos/about/briana-trip-flying-dress.jpg",
  "/photos/about/cherry-travel-flying-dress.jpg",
  "/photos/flying-dresses/rooftop-group.jpg",
  "/photos/flying-dresses/rooftop-gold.jpg",
  "/photos/flying-dresses/fayoum-dress.jpg",
  "/photos/flying-dresses/assistant.jpg",
  // THE FAYOUM SESSION, supplied by the owner 5 November 2026 as full-size
  // Sony frames (up to 8639x5759). Admitted here because their bytes carry no
  // generative claim at all: no C2PA manifest, no trainedAlgorithmicMedia, no
  // named generator — checked against the originals before conversion, and
  // the byte guard below re-checks the published files on every run.
  //
  // The folder also held 19 frames of the SAME session that do carry an Adobe
  // Firefly C2PA manifest. Those are deliberately NOT on this list: they are
  // kind:"retouched" and live under /retouched/. The split is the whole point.
  "/photos/flying-dresses/shoots/photo/fayoum-hero.jpg",
  "/photos/flying-dresses/shoots/photo/fayoum-group.jpg",
  "/photos/flying-dresses/shoots/photo/fayoum-1.jpg",
  "/photos/flying-dresses/shoots/photo/fayoum-2.jpg",
  "/photos/flying-dresses/shoots/photo/fayoum-3.jpg",
  "/photos/flying-dresses/shoots/photo/fayoum-4.jpg",
  "/photos/flying-dresses/shoots/photo/fayoum-5.jpg",
  "/photos/flying-dresses/shoots/photo/fayoum-6.jpg",
  "/photos/flying-dresses/shoots/photo/fayoum-7.jpg",
  "/photos/flying-dresses/shoots/photo/fayoum-8.jpg",
  "/photos/flying-dresses/shoots/photo/fayoum-9.jpg",
  "/photos/flying-dresses/shoots/photo/fayoum-10.jpg",
  "/photos/flying-dresses/shoots/photo/fayoum-11.jpg",
  "/photos/flying-dresses/shoots/photo/fayoum-12.jpg",
  // THE TWO REAL COVER FRAMES the owner sent on 9 November 2026, one per
  // shoot, to replace the covers that were there. Admitted here because
  // their bytes carry no generative claim: an EXIF block, no C2PA manifest,
  // no trainedAlgorithmicMedia, no named generator.
  //
  //   fayoum-cover    XMP "Adobe Photoshop 25.11 (Macintosh)", created
  //                   2024-07-03T19:53:43+03:00, dc:rights "MARS" — the
  //                   owner's own copyright, and the frame carries their
  //                   Egypt_eye watermark.
  //   rooftop-cover   EXIF block and an Adobe RGB profile, no generator.
  //
  // The third frame from the same message is NOT here and never will be: it
  // arrived as an OpenAI-signed PNG and is kind:"reference" under
  // /generated/. One message, two destinations, decided by the bytes.
  "/photos/flying-dresses/shoots/photo/fayoum-cover.jpg",
  "/photos/flying-dresses/shoots/photo/pyramids-rooftop-cover.jpg",

  // THE AIN SOKHNA YACHT SESSION, supplied by the owner 4 December 2026 and
  // installed the same day, replacing the thirteen generated yacht scenes
  // that stood in for a shoot that had not happened yet. The generated files
  // are deleted, not parked: nothing in /generated/ is named red-sea-yacht
  // any more.
  //
  // Admitted here because their bytes carry no generative claim: 4284x5712
  // JPEGs with an EXIF block and an Adobe APP14 marker, no C2PA manifest, no
  // JUMBF box, no trainedAlgorithmicMedia, no named generator. Checked on the
  // Drive originals before conversion; the byte guard below re-checks the
  // published files on every run.
  //
  // WHAT THESE DO NOT PROVE, said plainly: the Adobe export stripped the
  // camera tags, so unlike the Fayoum frames there is no Make, Model or
  // DateTimeOriginal in them. They are photographs of a real session exported
  // through Adobe software. The capture device is not provable from the
  // files, and this list should not be read as claiming otherwise.
  //
  // The same Drive folder also held 13 OpenAI-signed PNGs of imagined yacht
  // scenes, sitting beside the real work with titles like "Golden Gown on
  // Turquoise Seas". None of them is here and none was installed. One folder,
  // two kinds of file, decided by the bytes rather than by the folder.
  "/photos/flying-dresses/shoots/photo/red-sea-yacht-cover.jpg",
  "/photos/flying-dresses/shoots/photo/red-sea-yacht-detail.jpg",
  "/photos/flying-dresses/shoots/photo/red-sea-yacht-1.jpg",
  "/photos/flying-dresses/shoots/photo/red-sea-yacht-2.jpg",
  "/photos/flying-dresses/shoots/photo/red-sea-yacht-3.jpg",
  "/photos/flying-dresses/shoots/photo/red-sea-yacht-4.jpg",
  "/photos/flying-dresses/shoots/photo/red-sea-yacht-5.jpg",
  "/photos/flying-dresses/shoots/photo/red-sea-yacht-6.jpg",
  "/photos/flying-dresses/shoots/photo/red-sea-yacht-7.jpg",
  "/photos/flying-dresses/shoots/photo/red-sea-yacht-8.jpg",
  "/photos/flying-dresses/shoots/photo/red-sea-yacht-9.jpg",
  "/photos/flying-dresses/shoots/photo/red-sea-yacht-10.jpg",

  "/photos/flying-dresses/wardrobe-lineup.jpg",
  "/photos/flying-dresses/fayoum-black.jpg",

  // Supplied October 2026 by the owner, from the agency's own Google Drive
  // library (Photos/). Each one is a frame from a named client shoot in that
  // library, downloaded from it and installed here:
  //
  //   couple-romance-rooftop   Alessandra shoot rooftop, black tie and lace
  //   couple-vows-rooftop      Alessandra shoot rooftop, formal dress
  //   gender-reveal-rooftop    Kayan shoot      rooftop, balloon arch
  //   giza-plateau             Luis shoot       the plateau itself
  //
  // giza-plateau REPLACES a Pexels stock photograph of the same place. It
  // carries no flying dress and sits in a kind:"location" slot, whose whole
  // contract is that it shows WHERE YOU WILL BE STANDING rather than claiming
  // to be one of our dress shoots.
  //
  // A fifth frame from that library, giza-horseback, was installed here and
  // has been removed: see HORSE below.
  "/photos/flying-dresses/couple-romance-rooftop.jpg",
  "/photos/flying-dresses/couple-vows-rooftop.jpg",
  "/photos/flying-dresses/gender-reveal-rooftop.jpg",
  "/photos/flying-dresses/giza-plateau.jpg",

  // Supplied October 2026, same library, from the shoot folders the owner
  // foldered by occasion. These are the first PROPOSALS the site has ever
  // had, which is why the proposal page no longer opens by apologising for
  // not having any:
  //
  //   proposal-heart-arch    Moustafa shoot  rooftop, red floral heart, sign
  //   proposal-heart-ask     Moustafa shoot  rooftop, ring box open
  //   proposal-heart-ring    Moustafa shoot  rooftop, the ring on her hand
  //   proposal-white-ask     Parca shoot     rooftop, white arch, ring box
  //   proposal-white-train   Parca shoot     rooftop, white train, same setup
  //   proposal-plateau-ask   Jos shoot       THE PLATEAU, not the roof
  //   gender-reveal-girl     Kayan shoot     rooftop, the "Girl" balloon
  //   gender-reveal-couple   Kayan shoot     rooftop, BABY letters at sunset
  //
  // HOW PROVENANCE WAS ESTABLISHED, because "the owner sent it" is not on its
  // own enough and the same folder contained images that FAIL this test.
  // Every file above is a 6000x4000 or 4000x6000 camera original carrying
  // EXIF copyright=EGYPT.EYE and an Adobe export tag. The same Drive folder
  // also offered a ready illustration for the birthday, maternity, music,
  // creator and Red Sea yacht gaps, and those are 1536x1024 PNGs whose bytes
  // carry C2PA provenance naming OpenAI, "gpt-image" and
  // "trainedAlgorithmicMedia". None of them is installed anywhere on this
  // site, and none may be added to this list: see
  // docs/FLYING-DRESSES-DRIVE-PHOTO-PLACEMENT.md.
  "/photos/flying-dresses/proposal-heart-arch.jpg",
  "/photos/flying-dresses/proposal-heart-ask.jpg",
  "/photos/flying-dresses/proposal-heart-ring.jpg",
  "/photos/flying-dresses/proposal-white-ask.jpg",
  "/photos/flying-dresses/proposal-white-train.jpg",
  "/photos/flying-dresses/proposal-plateau-ask.jpg",
  "/photos/flying-dresses/gender-reveal-girl.jpg",
  "/photos/flying-dresses/gender-reveal-couple.jpg",

  // Six colours from the AAT rooftop session, same library, same October
  // 2026 delivery. 6000x4000 camera originals, EGYPT.EYE in EXIF, and the
  // byte-level check below passes on every one of them.
  //
  // These are what finally retires the top line of the asset checklist: the
  // home gallery no longer has to be built around two 800px collaboration
  // frames from 2022 and 2023.
  "/photos/flying-dresses/rooftop-purple.jpg",
  "/photos/flying-dresses/rooftop-red.jpg",
  "/photos/flying-dresses/rooftop-green.jpg",
  "/photos/flying-dresses/rooftop-blue.jpg",
  "/photos/flying-dresses/rooftop-bronze.jpg",
  "/photos/flying-dresses/rooftop-amber.jpg",

  // Two frames from the Nayma Fayoum shoot, July 2024, same library. These
  // replace the 1600x1067 black-dress frame as the Fayoum hero: the shoot is
  // sold as the lakes and the white dunes, and these are the frames that
  // actually show both.
  "/photos/flying-dresses/fayoum-red-lake.jpg",
  "/photos/flying-dresses/fayoum-red-shore.jpg",

  // THE ROOFTOP WORKING, 29 October 2026, from a real commercial production
  // on the roof. The first frames this site has of a crew at work there.
  //
  // THE USUAL TEST DOES NOT APPLY TO THESE TWO and pretending otherwise would
  // be the dishonest move. Every frame above is a 6000x4000 camera original
  // carrying EXIF copyright=EGYPT.EYE. These are 3072x4096 phone frames whose
  // EXIF was stripped by whatever exported them, so there is no tag to read.
  //
  // They are admitted on a different and weaker but still real basis, stated
  // plainly so a reviewer can disagree with it:
  //   - ZERO generated-media provenance in their bytes. The byte-level guard
  //     below runs on them like everything else and passes. In the same Drive
  //     library the generated images carry c2pa, openai, gpt-image and
  //     trainedAlgorithmicMedia; these carry none of the four.
  //   - Phone-native dimensions. Every generated image in that library is
  //     exactly 1536x1024. Neither of these is.
  //   - Nine video clips of the same session sit in the same folder and agree
  //     with them on venue, equipment, light and people.
  //
  // A THIRD FRAME FROM THIS SESSION IS NOT ON THIS LIST ON PURPOSE.
  // production-rooftop-sunset.jpg was the best wide view of the deck in the
  // delivery and it carried the venue's wordmark on the railing, twice and
  // legibly. The venue's NAME is a held fact whose Studio switch is off, and
  // a photograph must not publish what the switch withholds. Blurring was
  // tried, masked one instance, missed the second, and was abandoned. The
  // frame is withheld until the owner turns the switch on.
  "/photos/flying-dresses/production-decks-daylight.jpg",
]);

for (const [key, slot] of Object.entries(allSlots)) {
  if (slot.kind === "empty") {
    ok(`image slot "${key}" is marked empty but carries a src`, slot.src === null);
    ok(
      `image slot "${key}" is empty and does not say what photograph belongs there, so the panel renders unlabelled`,
      Boolean(slot.wanted)
    );
    continue;
  }

  ok(`image slot "${key}" is not marked empty but has no src`, slot.src !== null);
  if (slot.src) {
    ok(
      `image slot "${key}" points at ${slot.src}, which is not a file in public/ — the slot renders broken`,
      existsSync(`public${slot.src}`)
    );
  }
  ok(
    `image slot "${key}" has no alt text`,
    slot.alt.trim().length > 0
  );
  ok(
    `image slot "${key}" has no intrinsic size, so its box is not reserved and the layout shifts as it loads`,
    slot.width > 0 && slot.height > 0
  );

  // The important one. "agency" means "this is the business's own client
  // work". Promoting a stock location photo to agency work by editing a page
  // is exactly what the brief forbids, and it is a one-word edit.
  //
  // Proven by changing the Giza plateau slot's kind to "agency": red.
  if (slot.kind === "agency") {
    ok(
      `image slot "${key}" claims to be the agency's own photography, but ${slot.src} is not on the list of ` +
        "frames whose provenance has been established. Add it to AGENCY_WORK with a reason, or leave the slot " +
        'as kind:"location" or kind:"empty".',
      slot.src !== null && AGENCY_WORK.has(slot.src)
    );
  }
}

// ---------------------------------------------------------------------------
// A GENERATED IMAGE MAY NOT BE INSTALLED AS THE AGENCY'S OWN WORK.
//
// AGENCY_WORK above is a list of filenames, and a list of filenames is only as
// honest as whoever edited it. This reads the BYTES instead, so the claim is
// checked against the file rather than against a promise about the file.
//
// It matters here and not in the abstract. The October 2026 Drive folder
// contained a ready-made image for every gap the site still has: the birthday
// roof, a maternity session, a DJ set, a creator shoot, and the Red Sea yacht.
// Each is a 1536x1024 PNG whose bytes carry C2PA provenance naming OpenAI,
// "gpt-image" and "trainedAlgorithmicMedia". Installing any of them in a
// kind:"agency" slot would put a generated event at the top of a page that
// sells that event as work we have done, which is the one thing the owner
// asked never to happen.
//
// kind:"styled" is deliberately NOT checked, because those files are supposed
// to carry exactly these markers: the jewellery and dress composites are real
// photographed pieces on generated models, and the slot says so.
//
// A BARE /c2pa/i IS NOT THE TEST, and the first version of this block used
// one. It went red on couple-romance-rooftop.jpg, which is a real photograph
// from a real shoot: the four bytes "C2pa" occur once, by chance, inside its
// compressed scan data. Entropy-coded JPEG will eventually contain any short
// string you care to name, so a single hit means nothing.
//
// Two things separate a manifest from a coincidence, and both are required:
// an AI-specific declaration (the IPTC digital source type, or a named
// generator), or a C2PA box that actually repeats the way a real manifest
// does. The generated PNGs carry "openai" 19 times and "c2pa" 25; the camera
// originals carry at most one stray hit and no generator at all.
//
// Proven twice: by copying one of the folder's PNGs over a real frame (red,
// naming the marker), and by confirming all 22 genuine frames pass. Restored.
{
  const GENERATED = [
    /\btrainedAlgorithmicMedia\b/,
    /\bcompositeWithTrainedAlgorithmicMedia\b/,
    /\bgpt-image\b/,
    /openai/i,
    /\bdall-e\b/i,
    /\bmidjourney\b/i,
    /\bstable[ -]?diffusion\b/i,
  ];
  for (const [key, slot] of Object.entries(allSlots)) {
    if (slot.kind !== "agency" || !slot.src || !existsSync(`public${slot.src}`)) continue;
    const bytes = readFileSync(`public${slot.src}`).toString("latin1");
    const declared = GENERATED.find((marker) => marker.test(bytes));
    // A real embedded manifest repeats its own box name many times over. One
    // or two hits is noise in the entropy-coded data; see above.
    const c2paHits = (bytes.match(/c2pa/gi) ?? []).length;
    const reason = declared ? declared.source : c2paHits >= 5 ? `a C2PA manifest (${c2paHits} hits)` : null;
    ok(
      `image slot "${key}" is marked as the agency's own photography, but ${slot.src} carries ` +
        `generated-media provenance in its own bytes (${reason}). A generated frame cannot ` +
        "be published as client work. Leave the slot empty instead.",
      reason === null
    );
  }
}

// THE HEADER'S THREE BREAKPOINTS ARE ONE DECISION.
//
// .fd-nav appears at X. .fd-burger (which opens the drawer) disappears at X.
// .fd-drawer (what the burger opens) disappears at X. If the drawer's X is
// smaller than the burger's, every width in between shows a menu button whose
// panel is display:none — it sets aria-expanded="true" and nothing happens.
//
// That shipped. The nav moved from 64rem to 90rem and the burger moved with
// it; the drawer's rule was left at 64rem, so from 1024px to 1440px — 1280px
// included — the menu button was dead. Found by the owner, not by this file.
//
// Read out of the CSS with comments stripped, so the paragraph above cannot
// satisfy it. Proven by setting the drawer's rule back to 64rem: red.

// ---------------------------------------------------------------------------
// A CLOSED <dialog> MUST STAY HIDDEN.
//
// Two elements share the .fd-lightbox class and need opposite defaults.
// Lightbox.tsx mounts a <div class="fd-lightbox"> only while it is open, so it
// needs display:flex unconditionally. Wardrobe.tsx leaves a real
// <dialog class="fd-lightbox"> in the DOM for the life of the page and opens
// it with showModal(); it is hidden when closed ONLY by the browser's own
// dialog:not([open]) { display: none }.
//
// An author rule beats the UA rule. So a bare `.fd-lightbox { display: flex }`
// un-hid every closed dialog: the wardrobe and each rental page painted a
// fixed, full-viewport, 92%-opaque dark panel over themselves on load. The
// page looked dimmed to the point of being unreadable, and the body
// background underneath still computed to cream, so nothing that sampled
// colours noticed. The owner found it in a browser.
//
// This reads the real cascade order rather than looking for a string: it
// finds the last rule that gives .fd-lightbox ITSELF a visible display, and
// requires a dialog:not([open]) → display:none rule after it. Descendants
// (.fd-lightbox-panel and friends) are excluded by the hyphen guard.
//
// Proven by deleting the :not([open]) rule: red. And by moving it ABOVE the
// display:flex, where it would lose the cascade: also red.
{
  const css = stripComments(read("src/app/flying-dresses/brand.css"));
  const rules = /([^{}]+)\{([^{}]*)\}/g;
  let lastVisible = -1;
  let hideClosed = -1;
  for (let m = rules.exec(css); m !== null; m = rules.exec(css)) {
    const selector = m[1];
    const display = /display\s*:\s*([a-z-]+)/i.exec(m[2])?.[1]?.toLowerCase();
    if (!display) continue;
    // .fd-lightbox itself, never .fd-lightbox-panel: the lookahead rejects a
    // following word character or hyphen.
    if (!/\.fd-lightbox(?![\w-])/.test(selector)) continue;
    if (/:not\(\s*\[open\]\s*\)/.test(selector) && display === "none") hideClosed = m.index;
    else if (display !== "none") lastVisible = m.index;
  }
  ok(
    "brand.css gives .fd-lightbox a visible display with no later rule returning a CLOSED <dialog> " +
      "to display:none. That paints a fixed, full-viewport dark panel over the wardrobe and every " +
      "rental page on load, and the page underneath is unreadable.",
    lastVisible === -1 || hideClosed > lastVisible
  );
}

{
  const css = stripComments(read("src/app/flying-dresses/brand.css"));
  const widthOf = (selector: string): string | null => {
    // The @media that opens onto this selector's rule. Escaped for the dot in
    // the class name, which would otherwise match any character.
    const escaped = selector.replace(/[.]/g, "\\$&");
    const re = new RegExp(
      "@media\\s*\\(min-width:\\s*([0-9.]+rem)\\s*\\)\\s*\\{\\s*" + escaped + "\\s*\\{",
      "m"
    );
    const m = css.match(re);
    return m ? m[1] : null;
  };
  const nav = widthOf(".fd-nav");
  const burger = widthOf(".fd-burger");
  const drawer = widthOf(".fd-drawer");
  ok(
    `the header's three breakpoints disagree — .fd-nav at ${nav}, .fd-burger at ${burger}, ` +
      `.fd-drawer at ${drawer}. Any width where the burger shows but the drawer is hidden ` +
      "is a menu button that does nothing when clicked.",
    nav !== null && nav === burger && burger === drawer
  );
}

// A PHOTOGRAPH THE SITE OWNS AND DOES NOT SHOW IS A PHOTOGRAPH IT DOES NOT HAVE.
//
// The home page's dress rail rendered `background: dress.hex` and the words
// "Photo coming soon" unconditionally. All twelve dresses had real photographs
// by then, already live on /wardrobe, so the home page was advertising colour
// swatches for a collection it had pictures of. Nothing was broken, nothing
// 404'd, and no existing check noticed, because the markup was valid and the
// files were present — just never referenced from this page.
//
// Matched on the page source with comments stripped, so this note cannot
// satisfy it. Proven by deleting the dressPhotos import and lookup: red.
{
  const page = stripComments(read("src/app/flying-dresses/page.tsx"));
  const photographed = Object.keys(dressPhotos).length;
  ok(
    `${photographed} dresses have photographs in dressPhotos, but the home page never reads ` +
      "that map — it is rendering colour swatches for pictures the site already owns.",
    photographed === 0 || /dressPhotos\[/.test(page)
  );
  ok(
    'the home page still says "Photo coming soon" unconditionally. It must say that only ' +
      "where there is genuinely no photograph.",
    !/Photo coming soon/.test(page) || /photo \?/.test(page) || /\bphoto\b[\s\S]{0,120}\?/.test(page)
  );
}

// COMMERCIAL LICENSING IS NOT A SHELF PRODUCT HERE.
//
// The owner's rule, October 2026: do not advertise commercial licensing as an
// established website offering; handle those enquiries individually. It had
// been listed in the creators page's `extras` as delivery:"in-house" — the
// same shape as "additional edited images" — which presents it as something
// we hand over on request rather than something negotiated per campaign.
//
// An FAQ may still ANSWER a commercial question, and should: someone planning
// a paid campaign deserves to know it is a different conversation. What this
// forbids is listing it as an extra alongside the ones we do supply.
//
// Proven by putting the extra back: red. Then removed again.
{
  const offered = flyingDressExperiences.flatMap((e) =>
    e.extras
      .filter((x) => /commercial licen[cs]e|licen[cs]ing/i.test(x.label))
      .map((x) => `${e.slug}: "${x.label}"`)
  );
  ok(
    `commercial licensing is listed as a bookable extra (${offered.join("; ")}). The owner's rule ` +
      "is that it is not an advertised offering: these enquiries are handled one at a time.",
    offered.length === 0
  );
}

// HORSE.
//
// Horseback riding at Giza is an Egypt Eye Travel product. It is not a Flying
// Dresses one. A horse photograph on this brand tells a visitor we sell
// something we do not, and one did: a rider in black on a decorated Arabian
// illustrated the home page's rooftop panel, installed from the owner's photo
// library in good faith and caught by the owner, not by this file.
//
// Checked over the registry's own src and alt values rather than over prose,
// so the paragraph you are reading cannot satisfy it. Proven by repointing a
// slot at giza-horseback.jpg: red on both halves. Then restored.
{
  const horsey = /horse|horseback|equestrian|stallion/i;
  for (const [key, slot] of Object.entries(allSlots)) {
    ok(
      `asset slot ${key} refers to a horse. Horseback riding is an Egypt Eye ` +
        "Travel product; this is the Flying Dresses brand.",
      !horsey.test(`${slot.src ?? ""} ${slot.alt ?? ""}`)
    );
  }
  const strays = readdirSync("public/photos/flying-dresses").filter((f) => horsey.test(f));
  ok(
    `public/photos/flying-dresses holds ${strays.length} horse photograph(s) (${strays.join(", ")}). ` +
      "Unreferenced, but still published at a guessable URL.",
    strays.length === 0
  );
}

ok(
  "neither of the two genuine flying-dress photographs is used anywhere any more",
  Object.values(allSlots).some((s) => s.kind === "agency")
);

// ---------------------------------------------------------------------------
// 7. NAVIGATION REACHES REAL PAGES
//
// A nav link to a route that does not exist is a 404 from the header, on every
// page. Resolved against the directory tree, which is where App Router routes
// actually come from.
//
// SHORT FORM SINCE 1 NOVEMBER 2026. The hrefs used to carry the
// /flying-dresses prefix and the resolver stripped it; now they are already
// short and the prefix is only the directory to look under. Both shapes are
// still resolved, because a menu item saved in the Studio before the switch
// holds the long form and the site serves it through a redirect rather than
// a 404 — a header link that works must not fail this check.
//
// Proven by renaming the wardrobe nav href to /wardrobes: red.
// ---------------------------------------------------------------------------
const routeExists = (href: string) => {
  const rest = href.replace(/^\/flying-dresses\/?/, "").replace(/^\//, "");
  if (rest === "") return existsSync("src/app/flying-dresses/page.tsx");
  return existsSync(`src/app/flying-dresses/${rest}/page.tsx`);
};

for (const item of nav) {
  ok(
    `the header links ${item.href} ("${item.label}"), which is not a page on this site`,
    // A path, and a real one. The prefix is no longer required: it was, and
    // requiring it is what kept every nav link pointing at the duplicate.
    item.href.startsWith("/") && routeExists(item.href)
  );
}

// The pages the footer and the CTAs reach that are not in the nav.
for (const href of ["/flying-dresses/enquire", "/flying-dresses/packages"]) {
  ok(`${href} is linked across the site but is not a page`, routeExists(href));
}

// Every package and service needs its detail route to exist, since the
// listing pages link to all of them.
ok(
  "the experience detail route is missing, so every location link 404s",
  existsSync("src/app/flying-dresses/experiences/[slug]/page.tsx")
);
ok(
  "the hire detail route is missing, so every rental link 404s",
  existsSync("src/app/flying-dresses/rentals/[slug]/page.tsx")
);
ok(
  "this brand has no 404 page of its own, so a bad URL shows Egypt Eye's",
  existsSync("src/app/flying-dresses/not-found.tsx")
);

// ---------------------------------------------------------------------------
// 8. THE TWO DOMAINS DO NOT COMPETE WITH EACH OTHER
//
// The pages are reachable on egypteyetravel.com for review. Indexed there they
// are duplicates of the real brand domain, and nothing visible breaks — the
// symptom is two sites splitting one set of rankings, months later.
//
// THE RULE CHANGED ON 1 NOVEMBER 2026, AND IT IS STRICTER NOW, NOT LOOSER.
//
// It used to be "robots.ts must disallow /flying-dresses". The owner confirmed
// the travel domain no longer needs to serve this brand, so the proxy now 308s
// those paths to flyingdressesegypt.com instead.
//
// A Disallow would have BROKEN that: Google cannot follow a redirect on a URL
// it is not allowed to fetch, so anything already indexed here would have been
// stranded. The disallow was therefore removed deliberately.
//
// What replaces it is the pairing, which is the real invariant and was never
// checked before: the travel domain must either refuse to be crawled for these
// paths OR redirect them away. What it must never do is allow the crawl and
// then serve the page, which is the duplicate it was always about.
//
// Proven three ways, each red: removing the redirect from proxy.ts while
// robots allows the path; putting the disallow back while the redirect stands
// (red, because the redirect can then never be followed); and removing the
// /flying-dresses case from proxy.ts's isLocaleExempt.
// ---------------------------------------------------------------------------
const robotsSource = read("src/app/robots.ts");
{
  const proxySource = stripComments(read("src/proxy.ts"));
  const disallowed = robotsSource.includes('"/flying-dresses"');
  const redirected =
    /host === CANONICAL_HOST/.test(proxySource) &&
    /canonicalFlyingDressPath\(request\.nextUrl\.pathname\)/.test(proxySource);

  ok(
    "the travel domain neither disallows /flying-dresses nor redirects it away, so it serves a second " +
      "crawlable copy of the whole brand",
    disallowed || redirected
  );
  ok(
    "the travel domain redirects /flying-dresses away AND disallows it in robots.txt — Google cannot " +
      "follow a redirect on a URL it may not fetch, so the two cancel out and anything already indexed " +
      "there is stranded",
    !(disallowed && redirected)
  );
}

// ---------------------------------------------------------------------------
// NO EM-DASHES IN ANYTHING A VISITOR READS.
//
// The owner asked for them gone, in those words: they read as machine-written,
// and this is a business selling a human morning with a photographer. 85 of
// them were repunctuated by hand rather than swapped for a single character,
// because the right replacement differs every time: a colon before a list, a
// full stop between two independent clauses, a comma around an aside,
// parentheses where a pair of dashes was doing a parenthesis's job.
//
// Only STRINGS AND JSX count. Code comments keep theirs: they are documentation
// for whoever reads this repository next, no visitor can see them, and
// rewriting a hundred of them would churn the file history for nothing.
//
// Proven by putting a single em-dash back into a page's prose: red. And by
// putting one in a comment: still green, which is the distinction this makes.
// ---------------------------------------------------------------------------
function stripComments(src: string): string {
  let out = "";
  let mode: "code" | "block" = "code";
  for (const line of src.split("\n")) {
    let m: "code" | "block" = mode;
    for (let i = 0; i < line.length; i++) {
      const two = line.slice(i, i + 2);
      if (m === "code" && two === "/*") { m = "block"; i++; continue; }
      if (m === "block" && two === "*/") { m = "code"; i++; continue; }
      // A // comment runs to end of line. There is no http:// in these files'
      // prose; if one is ever added this would stop reading the rest of that
      // line, which fails safe (it can only miss a dash, never invent one).
      if (m === "code" && two === "//") break;
      if (m === "code") out += line[i];
    }
    mode = m;
    out += "\n";
  }
  return out;
}

const PROSE_FILES = [
  "src/content/flyingDresses.ts",
  // Added when the accessories grew names, descriptions and a line each
  // saying where they are worn. Before that this file held references and
  // alt text; now it is customer-facing prose like everything else here, and
  // leaving it out would have been a hole in the dash rule the owner asked
  // for, opened by the change that filled the file.
  "src/content/flyingDressAccessories.ts",
  "src/app/flying-dresses/_lib/assets.ts",
  "src/app/flying-dresses/_lib/seo.ts",
  "src/app/flying-dresses/page.tsx",
  "src/app/flying-dresses/layout.tsx",
  "src/app/flying-dresses/about/page.tsx",
  "src/app/flying-dresses/faq/page.tsx",
  "src/app/flying-dresses/enquire/page.tsx",
  "src/app/flying-dresses/packages/page.tsx",
  "src/app/flying-dresses/rentals/page.tsx",
  "src/app/flying-dresses/rentals/[slug]/page.tsx",
  "src/app/flying-dresses/wardrobe/page.tsx",
  "src/app/flying-dresses/experiences/page.tsx",
  "src/app/flying-dresses/experiences/[slug]/page.tsx",
  "src/app/flying-dresses/not-found.tsx",
  "src/app/flying-dresses/_components/Header.tsx",
  "src/app/flying-dresses/_components/Footer.tsx",
  "src/app/flying-dresses/_components/Wardrobe.tsx",
  "src/app/flying-dresses/_components/EnquiryForm.tsx",
  "src/app/flying-dresses/_components/BookingRail.tsx",
  "src/app/flying-dresses/_components/StickyEnquire.tsx",
  "src/app/flying-dresses/_components/FaqList.tsx",
  "src/app/flying-dresses/_components/Scene.tsx",
];

for (const file of PROSE_FILES) {
  const visible = stripComments(read(file));
  const count = (visible.match(/\u2014/g) ?? []).length;
  ok(
    `${file} has ${count} em-dash(es) in text a visitor reads. The owner asked for none: ` +
      "repunctuate by hand (a colon, a full stop, a comma or parentheses as the sentence needs), " +
      "do not swap in a hyphen.",
    count === 0
  );
}

const proxySource = read("src/proxy.ts");
ok(
  "src/proxy.ts no longer exempts /flying-dresses from the locale rewrite — every page would be rewritten to " +
    "/en/flying-dresses/... and 404",
  proxySource.includes('pathname.startsWith("/flying-dresses/")')
);
ok(
  "src/proxy.ts no longer asks isFlyingDressesHost which brand a request is for, so the host table below " +
    "guards nothing that runs",
  proxySource.includes("isFlyingDressesHost")
);

// ---------------------------------------------------------------------------
// WHICH HOSTNAMES ARE THIS BRAND'S — the real function, over real hostnames.
//
// This replaced an assertion that only checked the proxy source CONTAINED the
// string "isFlyingDressesHost". That assertion passed throughout the incident
// described at the top of src/lib/brand/flyingDressesHost.ts, in which the
// Flying Dresses deployment served the ENTIRE Egypt Eye site — Studio, admin
// and every API route — on all three of its *.vercel.app hostnames, because
// none of them matched and an unmatched host falls through to the other brand.
// It is the exact failure CLAUDE.md §4 is about: a check that passes on the
// broken code checks nothing.
//
// So this calls the function. Both columns matter and for different reasons:
// a hostname missing from TRUE is an Egypt Eye site served on a Flying Dresses
// address (the incident), and a hostname wrongly in TRUE is the travel site
// going dark. Every case below was taken from a real Vercel dashboard.
//
// Proven three ways, each restored afterwards:
//   - deleting the .vercel.app clause, which is the original bug: the three
//     project hostnames go red.
//   - widening it to a bare `name.includes("flying-dresses")`: three go red,
//     among them the egypt-eye-git-flying-dresses alias.
//   - dropping the `.endsWith(".vercel.app")` guard: one goes red,
//     flying-dresses-egypt-preview.example.com, and only because that case was
//     added for it — see the note beside it.
// ---------------------------------------------------------------------------
const FLYING_DRESSES_HOSTNAMES = [
  // The brand's own domain, which is all the first version of this matched.
  "flyingdressesegypt.com",
  "www.flyingdressesegypt.com",
  "FlyingDressesEgypt.com", // Host headers are not case-normalised for us.
  "flyingdressesegypt.com:443",
  // The three hostnames Vercel generates for the flying-dresses-egypt project,
  // copied from the deployment the owner opened and was shown the wrong site.
  "flying-dresses-egypt.vercel.app",
  "flying-dresses-egypt-git-flying-dresses-99c405-egypt-eye-travel.vercel.app",
  "flying-dresses-egypt-p0gbrpg5v-egypt-eye-travel.vercel.app",
  // Local review host.
  "flyingdressesegypt.localhost:3000",
];

const EGYPT_EYE_HOSTNAMES = [
  // The live travel site. If any of these ever matched, it would go dark:
  // every Egypt Eye URL would 404 on its own domain.
  "egypteyetravel.com",
  "www.egypteyetravel.com",
  "egypt-eye.vercel.app",
  "egypt-eye-git-main-egypt-eye-travel.vercel.app",
  // THE IMPORTANT ONE. This is the alias Egypt Eye's own project produces if
  // it ever builds this brand's branch. It contains "flying-dresses" and must
  // still be Egypt Eye — which is why the match is anchored to the start of
  // the hostname rather than being a substring search.
  "egypt-eye-git-flying-dresses-production-egypt-eye-travel.vercel.app",
  "localhost:3000",
  // Suffix spoofing: a hostname somebody else controls that begins with ours.
  "flying-dresses-egypt.vercel.app.example.com",
  "flyingdressesegypt.com.example.com",
  // A real custom domain that merely starts the same way is not this project.
  "flying-dresses-egypt.example.com",
  // This one, specifically, is what makes `.endsWith(".vercel.app")` load
  // bearing rather than decorative. It begins with `flying-dresses-egypt-`,
  // so the prefix test alone accepts it — only the suffix test refuses it. The
  // two spoofs above do NOT exercise that guard, because both have a `.` after
  // "egypt" where the prefix wants a `-`; a first version of this table used
  // only those and the guard could be deleted with every assertion still
  // passing. Which is CLAUDE.md §4 happening live, inside the check written to
  // honour CLAUDE.md §4.
  "flying-dresses-egypt-preview.example.com",
  "",
];

for (const host of FLYING_DRESSES_HOSTNAMES) {
  ok(
    `"${host}" is not recognised as a Flying Dresses hostname, so that address serves the ENTIRE Egypt Eye ` +
      "site — Studio, admin and every API route — because an unmatched host falls through to the other brand",
    isFlyingDressesHost(host)
  );
}

for (const host of EGYPT_EYE_HOSTNAMES) {
  ok(
    `"${host}" is wrongly claimed by Flying Dresses, so every Egypt Eye URL on it would 404 — the live ` +
      "travel site going dark",
    !isFlyingDressesHost(host)
  );
}
ok(
  "src/proxy.ts's matcher excludes robots.txt again, so the brand domain cannot serve its own copy",
  !/robots\.txt\|sitemap\.xml/.test(proxySource)
);

// Its own robots and sitemap must exist for that routing to land anywhere.
ok(
  "the brand has no robots.txt route, so its domain would advertise Egypt Eye's sitemap",
  existsSync("src/app/flying-dresses/robots.txt/route.ts")
);
ok(
  "the brand has no sitemap route",
  existsSync("src/app/flying-dresses/sitemap.xml/route.ts")
);

// ---------------------------------------------------------------------------
// 8b. THE BRAND DOMAIN MAY NOT SERVE EGYPT EYE
//
// This repository builds ONE application. A second Vercel project created
// from it to serve flyingdressesegypt.com contains the ENTIRE Egypt Eye app:
// 34 API routes, the embedded Sanity Studio, the admin and account pages, the
// PayPal capture endpoint and the PayPal webhook. A separate Vercel project
// does not isolate any of it, because what decides which URLs answer is the
// hostname, not the deployment.
//
// So the proxy answers 404 for those paths on that host, and the booking link
// points at the Egypt Eye origin absolutely — which is what lets the Flying
// Dresses project hold no PayPal credentials at all.
//
// These are the assertions that keep that true. Proven by putting
// `pathname.startsWith("/api/")` back into the allow-list, and separately by
// changing the booking href back to a relative `/secure/photoshoot/...`:
// red in both cases.
// ---------------------------------------------------------------------------
// THE STUDIO WAS DELIBERATELY ADDED TO THIS HOST IN OCTOBER 2026.
//
// This assertion used to require /studio to be refused alongside /api/ and
// /auth/. The owner runs this brand from this domain and asked for its
// backend on it, so the refusal was split: /studio is served, the money and
// the session are not.
//
// What is checked has therefore changed shape but not strength. /api/ and
// /auth/ must still be refused, because a second origin answering
// /api/bookings/paypal or /auth/ is a second way to settle an order or mint a
// session, and that was always the real reason for the rule. The Studio is
// neither: it is a client-side app that talks to sanity.io directly and that
// Sanity refuses unless this origin is on the project's CORS allow-list.
//
// SCOPED TO flyingDressesProxy, AND THE FIRST VERSION WAS NOT.
//
// Written against the whole file with `\s*` between the two calls, this
// passed with "/api/" deleted from the refusal: isLocaleExempt further down
// lists `pathname.startsWith("/api/") ||` and `pathname.startsWith("/auth/")`
// on consecutive lines, \s matches the newline between them, and a function
// that has nothing to do with this host satisfied the assertion. Caught by
// reverting the fix and watching it stay green. CLAUDE.md §4.
//
// So the source is sliced to the one function first, and the two calls must
// sit on a SINGLE line, which is the shape of the refusal and not of the
// exempt list.
//
// Proven by deleting "/api/" from the refusal (red), by deleting "/auth/"
// (red), and by widening the studio allow to a bare startsWith (red).
const fdProxySource = proxySource.slice(
  proxySource.indexOf("function flyingDressesProxy"),
  proxySource.indexOf("export async function proxy")
);
ok(
  "the check could not find flyingDressesProxy in src/proxy.ts, so every assertion below it is " +
    "reading an empty string and proving nothing",
  fdProxySource.length > 500
);
ok(
  "src/proxy.ts no longer refuses /api/ and /auth/ on the Flying Dresses host. Every API route, the " +
    "PayPal capture and the account pages would answer on that domain, on a deployment that carries " +
    "the booking endpoints.",
  /pathname\.startsWith\("\/api\/"\)[^\n]*\|\|[^\n]*pathname\.startsWith\("\/auth\/"\)/.test(
    fdProxySource
  ) && fdProxySource.includes("status: 404")
);

// The studio allow must be EXACT. A bare startsWith("/studio") also admits
// /studiolisting and anything else that merely begins with those letters,
// which is how an allow-list for one route quietly becomes a prefix.
ok(
  "src/proxy.ts admits the Studio on the Flying Dresses host with a loose prefix. " +
    'It must be `pathname === "/studio" || pathname.startsWith("/studio/")`, so that a future route ' +
    "whose name merely starts with those letters is not admitted with it.",
  /pathname === "\/studio" \|\| pathname\.startsWith\("\/studio\/"\)/.test(fdProxySource)
);

ok(
  "src/proxy.ts uses an allow-list for the Flying Dresses host — a deny-list lets every route added later " +
    "through by default, which is the wrong direction for a second hostname on a shared application",
  proxySource.includes("isFlyingDressesAllowed") && !proxySource.includes("isFlyingDressesExempt")
);

// ---------------------------------------------------------------------------
// THE DEPOSIT IS TAKEN ON THIS DOMAIN NOW, AND THE TAILWIND DIALOG STILL MUST
// NOT BE MOUNTED HERE.
//
// The history matters because it is what these assertions are shaped by.
// SecureDateButton, the dialog Egypt Eye opens on its own product pages, was
// once mounted on these pages so nobody mid-purchase had to cross to another
// brand. The booking logic was right — correct price, correct deposit
// percentage, correct wording — and the dialog still rendered as unstyled
// markup inline in the page, because it is built from Tailwind utilities that
// resolve against the @theme in app/globals.css while this brand's root layout
// loads only brand.css, which imports no Tailwind on purpose.
//
// The fix was a handoff to the Egypt Eye checkout, and these guards pinned it
// there. The handoff is now gone, replaced by a checkout written in this
// brand's own `fd-` classes at app/flying-dresses/secure/[type]/[slug]. So
// the first assertion inverts: the rail must link to THIS domain. The second
// does not change at all, because the reason for it never did — a Tailwind
// component still renders as nothing here.
//
// A styling problem is invisible to every check in this repo; it was caught by
// screenshotting the deployed page, not here. So what is guarded is the
// import, which is checkable.
//
// PROVEN by restoring the EGYPT_EYE_ORIGIN link (first red), by restoring the
// SecureDateButton branch (second red), and by emptying the eyeSlug gate on
// the new page (the gate assertions below, red). Then reverted.
// ---------------------------------------------------------------------------
const bookingRail = read("src/app/flying-dresses/_components/BookingRail.tsx");
// stripComments() is the hoisted one above, written for the em-dash guard. It
// removes block comments wholesale, so the body of a {/* ... */} JSX comment is
// gone and only the braces remain — which is all these assertions need.
const railCode = stripComments(bookingRail);

ok(
  "the Flying Dresses rail still sends the deposit to the Egypt Eye checkout, so a customer pays on " +
    "another brand's site when this one now has its own",
  !railCode.includes("EGYPT_EYE_ORIGIN") &&
    /fdPath\(`\/secure\/photoshoot\/\$\{pkg\.eyeSlug\}`\)/.test(railCode)
);
ok(
  "the Flying Dresses rail mounts Egypt Eye's SecureDateButton, whose Tailwind classes resolve to " +
    "nothing under this brand's layout — it rendered as unstyled markup inline in the page the last " +
    "time this was tried",
  !railCode.includes("SecureDateButton")
);

// ---------------------------------------------------------------------------
// THE CHECKOUT THAT REPLACED THE HANDOFF.
//
// Three properties, each of which fails on its own.
// ---------------------------------------------------------------------------
// READ DEFENSIVELY, because these two files disappearing is a thing this
// section is supposed to REPORT and not a thing it should die on. The first
// version called read() straight away, so deleting the checkout route threw
// ENOENT out of the whole run: every later assertion, including the payment
// note's own "is the checkout still there" guard, never executed. A crash is
// not a finding; it is the absence of all of them.
const FD_CHECKOUT_PAGE = "src/app/flying-dresses/secure/[type]/[slug]/page.tsx";
const FD_CHECKOUT_FORM = "src/app/flying-dresses/_components/SecureBookingFields.tsx";
for (const file of [FD_CHECKOUT_PAGE, FD_CHECKOUT_FORM]) {
  ok(`${file} is missing, so this brand has no checkout of its own`, existsSync(file));
}
const fdCheckout = existsSync(FD_CHECKOUT_PAGE) ? read(FD_CHECKOUT_PAGE) : "";
const fdCheckoutCode = stripComments(fdCheckout);
const fdForm = existsSync(FD_CHECKOUT_FORM) ? read(FD_CHECKOUT_FORM) : "";
const fdFormCode = stripComments(fdForm);

// 1. THE GATE. Without it, /secure/photoshoot/<any-egypt-eye-slug> on this
//    domain renders a desert safari in flying-dress chrome and takes a deposit
//    for a product this brand does not sell. That is the site telling a
//    customer something untrue about who they are buying from, which is a
//    worse failure than any styling one.
ok(
  "the Flying Dresses checkout takes any Egypt Eye product, so its own domain would sell a safari " +
    "under this brand's name",
  fdCheckoutCode.includes("packageByEyeSlug") && /if\s*\(!pkg\s*\|\|\s*type !== "photoshoot"\)/.test(fdCheckoutCode)
);
// And the lookup itself must refuse the empty eyeSlug that two packages carry,
// or a request with no slug matches the first of them.
ok(
  "packageByEyeSlug matches a package whose eyeSlug is empty",
  packageByEyeSlug("") === undefined
);
ok(
  "packageByEyeSlug does not resolve the rooftop shoot it is called with",
  packageByEyeSlug("pyramids-rooftop-flying-dress-photoshoot") !== undefined
);

// 2. NO SECOND ANSWER ABOUT MONEY. The page may ask productRail; the client
//    component may not compute anything. CLAUDE.md §5.
ok(
  "the Flying Dresses checkout page computes its own figures instead of asking productRail",
  fdCheckoutCode.includes("productRail(")
);
//
//    NARROWED, AND THE REASON MATTERS. This list used to include
//    quoteDeposit, which was wrong in a way that only showed up when the
//    owner asked for a running total on the form.
//
//    The rule is not "a component may not mention money". It is CLAUDE.md
//    section 5: there is ONE authority and no second answer computed beside
//    it. quoteDeposit IS that authority — a pure function, the same one the
//    booking route runs — so calling it is obeying the rule, not breaking it.
//    Forbidding the call left anyone who needed a live figure with exactly
//    one option: multiply the price by the headcount in the component. The
//    guard's letter was pushing code toward the thing its spirit forbids, and
//    the note in check-quote.mts spells out why that is the dangerous one:
//    "every figure comes from quoteDeposit; a multiplication written in the
//    component is a second answer".
//
//    So what stays forbidden is the server's own decisions — whether this can
//    be booked at all, down which rail, with which credentials — and what is
//    newly forbidden is arithmetic.
for (const forbidden of ["productRail", "resolveDeposit", "payPalConfig"]) {
  ok(
    `the Flying Dresses booking form imports ${forbidden} — a client component must not decide ` +
      "whether or how money is taken",
    !fdFormCode.includes(forbidden)
  );
}

// Every figure on the form is a field of a quote, so there is nothing for a
// component to get wrong. These patterns are the ways a second answer gets
// written: each was in the file at some point in this change, and the
// extras row ("$45 each · $90 for 2") really did multiply before this guard
// existed.
for (const arithmetic of [
  /priceUsd\s*[*+]/,
  /[*+]\s*extra\.priceUsd/,
  /\*\s*form\.people/,
  /form\.people\s*\*/,
  /amountCents\s*[*+]/,
  /cents\s*\/\s*100/,
]) {
  ok(
    `the Flying Dresses booking form computes money itself (${arithmetic.source}) instead of reading a quote line`,
    !arithmetic.test(fdFormCode)
  );
}
// And it must actually be reading one, or the guards above pass on a form
// that shows no figures at all and the owner's running total is simply gone.
ok(
  "the Flying Dresses booking form shows no running total, so the quote is not reaching the customer",
  fdFormCode.includes("quoteDeposit(") && fdFormCode.includes("quote.lines") && fdFormCode.includes("formatCents(")
);

// 3. ONE IMPLEMENTATION OF THE BEHAVIOUR. The form is markup over the shared
//    hook and the shared copy; a form holding its own fetch to /api/bookings
//    is the fork this split exists to prevent.
ok(
  "the Flying Dresses booking form does not use the shared useSecureBooking hook",
  fdFormCode.includes("useSecureBooking(")
);
ok(
  "the Flying Dresses booking form posts to /api/bookings itself instead of going through the shared hook",
  !fdFormCode.includes('fetch("/api/bookings"')
);

// Tailwind utilities would resolve to nothing in this layout, exactly as the
// dialog did. Checked on the two class attributes most likely to be pasted in
// from Egypt Eye's form.
for (const tailwindism of ["rounded-full", "text-ink", "bg-gold", "sm:grid-cols-2"]) {
  ok(
    `the Flying Dresses booking form carries the Tailwind class "${tailwindism}", which resolves to ` +
      "nothing under this brand's layout",
    !fdForm.includes(tailwindism)
  );
}

ok(
  "canCompleteBookingHere lets a deployment take money with no database behind it",
  canCompleteBookingHere({ providerEnabled: true, supabaseReady: false }) === false
);
ok(
  "canCompleteBookingHere refuses a deployment that has both halves",
  canCompleteBookingHere({ providerEnabled: true, supabaseReady: true }) === true
);
ok(
  "canCompleteBookingHere offers a checkout with no payment provider",
  canCompleteBookingHere({ providerEnabled: false, supabaseReady: true }) === false
);

// ---------------------------------------------------------------------------
// WHAT THE BRAND'S DOMAIN ANSWERS, AND WHAT IT STILL REFUSES.
//
// EXACTLY ONE booking route answers here: /api/bookings, which this brand's
// own checkout posts to. The guard below is written as a PAIRING, because the
// previous version of it was not, and that is how two routes shipped open on
// a second public hostname with nothing on that hostname calling them.
//
// What happened: /api/bookings/rail and /api/bookings/paypal/capture were
// added beside /api/bookings under a comment asserting each had a caller
// here. Neither did — rail is fetched only by SecureDateButton.tsx and
// capture only by PayPalDepositButtons.tsx, both Tailwind components this
// brand does not mount, which the assertions further up this file already
// prove. The guard at the time only checked that the proxy listed them, so
// listing them was all it took to go green. A check that cannot fail on the
// broken version checks nothing. CLAUDE.md §4.
//
// So each allowed route must now ALSO be fetched by code this domain can
// reach, and each refused one must be fetched by none of it.
//
// Nothing may ever widen to a prefix: `startsWith("/api/bookings")` would
// admit the reconcile sweep and every route added under that path from now on.
// ---------------------------------------------------------------------------
// Comments stripped, for the third time in this change: the proxy's own note
// explains the prefix trap by writing `startsWith("/api/bookings")` out in
// full, and the first version of the guard below matched that sentence instead
// of the code. CLAUDE.md §4, again.
const proxyCode = proxySource
  .replace(/\/\*[\s\S]*?\*\//g, " ")
  .replace(/(^|[^:])\/\/[^\n]*/g, "$1 ");

/**
 * The client code this domain can actually reach: the Flying Dresses form and
 * the shared hook behind it. Deliberately NOT the whole of src/ — the point is
 * what runs on THIS brand, and src/components holds Egypt Eye's dialog, whose
 * fetches are exactly what made the old guard pass on the broken version.
 */
const fdReachable = [
  "src/app/flying-dresses/_components/SecureBookingFields.tsx",
  "src/lib/booking/useSecureBooking.ts",
]
  .map((f) => read(f))
  .join("\n");

// Open here, and called from here. Both halves, or the pairing is not checked.
for (const route of ["/api/bookings"]) {
  ok(
    `${route} does not answer on the Flying Dresses domain, so its own checkout cannot complete`,
    proxyCode.includes(`pathname === "${route}"`)
  );
  ok(
    `${route} is open on the Flying Dresses domain with nothing on that domain calling it`,
    fdReachable.includes(`"${route}"`)
  );
}

// Shut here, and called by nothing here. A future checkout that genuinely
// needs one of these must open it AND call it in the same change, which is
// what the pairing above is for.
for (const route of ["/api/bookings/rail", "/api/bookings/paypal/capture"]) {
  ok(
    `${route} answers on the Flying Dresses domain for a caller that does not exist there`,
    !proxyCode.includes(`pathname === "${route}"`)
  );
  ok(
    `${route} is called by Flying Dresses code while the proxy refuses it, so that call 404s`,
    !fdReachable.includes(route)
  );
}
ok(
  "the Flying Dresses allow-list matches /api/bookings by PREFIX, which admits the reconcile sweep and " +
    "every booking route added after today without anybody deciding to",
  !/startsWith\(\s*["'`]\/api\/bookings/.test(proxyCode)
);
ok(
  "the reconcile sweep answers on the Flying Dresses domain — it belongs to one deployment and a second " +
    "one answering it is a second thing that can double-settle a payment",
  !proxyCode.includes('pathname === "/api/bookings/reconcile"')
);
// THE WEBHOOK ANSWERS HERE, AND THIS ASSERTION USED TO SAY IT MUST NOT.
//
// It read: "a second PayPal webhook endpoint answers on the Flying Dresses
// domain ... the Egypt Eye webhook already settles orders started here; a
// second endpoint needs a second registration and a second PAYPAL_WEBHOOK_ID
// and buys nothing." That was correct while both brands shared ONE PayPal
// app. The owner created a second app for this brand on 7 December 2026, and
// with two apps the old arrangement strands money: PayPal signs each event
// for the webhook id of the app that created the order, verifyWebhook checks
// against the one id its deployment holds, and an app 2 event delivered to
// the Egypt Eye domain fails verification and is refused. Capture taken,
// booking never settled. See the long note in src/proxy.ts.
//
// So the assertion inverts, and gains the pairing that makes two endpoints
// safe rather than merely two.
ok(
  "the PayPal webhook does not answer on the Flying Dresses domain, so events for this brand's own " +
    "PayPal app have nowhere to be delivered and its captures never settle",
  proxyCode.includes('pathname === "/api/webhooks/paypal"')
);
// The property that keeps two endpoints from being two ways to settle one
// payment: an endpoint with no webhook id configured refuses everything, and
// verification is against ONE id, so neither domain can act on the other's
// events. If this ever became "accept when unverified", two open endpoints
// would be exactly the hazard the old assertion feared.
{
  const provider = read("src/lib/booking/paypalProvider.ts");
  ok(
    "verifyWebhook no longer refuses outright when no webhook id is set, which is what stops an " +
      "endpoint accepting events signed for another PayPal app",
    /if \(!config\.webhookId\)[\s\S]{0,200}?return false;/.test(provider)
  );
  ok(
    "verifyWebhook no longer sends the configured webhook id to PayPal, so it is not checking which " +
      "app an event was signed for",
    provider.includes("webhook_id: config.webhookId")
  );
}

ok(
  "the Flying Dresses enquiry endpoint is not reachable on the brand's own domain, so its form cannot submit",
  proxySource.includes('pathname === "/api/flying-dresses-enquiry"')
);

// ---------------------------------------------------------------------------
// 9. AN ENQUIRY NEVER CLAIMS TO BE A BOOKING
//
// The WhatsApp message is what a customer reads back to themselves. It must ask
// for availability rather than assert it. CLAUDE.md §5: never tell a customer a
// booking is confirmed.
//
// Proven by rewriting the closing line to "My booking is confirmed for these
// dates." — red on both assertions.
// ---------------------------------------------------------------------------
const message = flyingDressEnquiry({
  subject: "the Pyramids Rooftop",
  name: "Test",
  date: "2026-11-02",
  dress: "Emerald",
});
ok(
  "the enquiry message does not ask for availability to be confirmed, so it reads as a booking rather than a question",
  /confirm availability/i.test(message)
);
ok(
  "the enquiry message asserts a confirmed or secured booking, which no message sent from this site ever is",
  !/\b(is|are) (confirmed|booked|reserved|secured)\b/i.test(message)
);
ok(
  "the enquiry message drops the details the customer chose",
  message.includes("Emerald") && message.includes("2026-11-02")
);

// ---------------------------------------------------------------------------
// 10. REDUCED MOTION REALLY TURNS THE MOTION OFF
//
// The whole motion system is CSS scroll-driven animation. The reduced-motion
// block has to drop the TIMELINES, not just shorten the durations — an
// animation-timeline animation with a 1ms duration still runs on scroll.
//
// Proven by deleting `animation-timeline: none !important;` from the
// prefers-reduced-motion block: red.
// ---------------------------------------------------------------------------
const brandCss = read("src/app/flying-dresses/brand.css");
const reducedStart = brandCss.indexOf("@media (prefers-reduced-motion: reduce)");
ok("brand.css has no prefers-reduced-motion block at all", reducedStart !== -1);
if (reducedStart !== -1) {
  const reducedBlock = brandCss.slice(reducedStart);
  ok(
    "the reduced-motion block does not disable animation-timeline, so every scroll-driven animation still runs " +
      "for a visitor who asked for less motion",
    reducedBlock.includes("animation-timeline: none !important")
  );
}

// ---------------------------------------------------------------------------
// NO PINNED SCROLL SCENE, ANYWHERE
//
// The home page used to carry one: three viewports of track with the captions
// cross-fading as you scrolled. The owner had it removed because it froze on
// their phone, and the principle behind that is worth keeping: a visitor who
// wants to read the page should never have to out-scroll an animation.
//
// This replaces an assertion that used to require the reduced-motion block to
// RESET that scene. That was the right guard while the scene existed; now that
// it is gone, requiring the reset would have meant keeping dead CSS alive to
// satisfy a check. The stronger property is that the scene cannot come back.
//
// A tall scroll track is the mechanism, so that is what is caught: a height in
// svh/vh above 150 is a section built to be scrolled through rather than
// looked at.
//
// Proven by re-adding `.fd-pin-track { height: 280svh; }`: red. Removed:
// green.
// ---------------------------------------------------------------------------
ok(
  "brand.css still defines the pinned scroll scene, which the owner had removed because it froze",
  !/\.fd-pin/.test(stripComments(brandCss))
);
for (const match of stripComments(brandCss).matchAll(/height:\s*(\d+)(svh|vh)/g)) {
  ok(
    `a section is ${match[1]}${match[2]} tall, which is a scroll track rather than a section — the pinned scene was removed for exactly this`,
    Number(match[1]) <= 150
  );
}

// Every animated element must be in its FINAL state by default, with the
// animation added ONLY inside the gated blocks — otherwise a browser without
// scroll-driven animations, or one that never fires the timeline, shows a
// permanently blank page. This repository has already had to work around that
// exact failure once, in components/Reveal.tsx.
//
// The first version of this assertion was USELESS and is worth recording: it
// scanned only the text BEFORE the first @supports block, so a rule added
// anywhere after it passed. Breaking the guard by pasting
// `.fd-reveal { opacity: 0 }` further down the file left the check green.
//
// It now cuts the gated regions out by brace-matching and scans everything
// that is left, which is the actual property: no ungated rule may hide a
// reveal. Proven by pasting that rule both before and after the @supports
// block: red in both positions.
function stripGuardedBlocks(css: string): string {
  let out = "";
  let i = 0;
  while (i < css.length) {
    const atSupports = css.indexOf("@supports (animation-timeline", i);
    const atReduced = css.indexOf("@media (prefers-reduced-motion", i);
    const next =
      atSupports === -1 ? atReduced : atReduced === -1 ? atSupports : Math.min(atSupports, atReduced);
    if (next === -1) {
      out += css.slice(i);
      break;
    }
    out += css.slice(i, next);
    // Walk to the matching close brace of the at-rule.
    let depth = 0;
    let j = css.indexOf("{", next);
    if (j === -1) break;
    for (; j < css.length; j++) {
      if (css[j] === "{") depth++;
      else if (css[j] === "}") {
        depth--;
        if (depth === 0) {
          j++;
          break;
        }
      }
    }
    i = j;
  }
  return out;
}

ok("brand.css no longer gates its reveals behind @supports", brandCss.includes("@supports (animation-timeline: view())"));

const ungated = stripGuardedBlocks(brandCss);
ok(
  "a reveal class hides content in an ungated rule — it would be permanently invisible in any browser without " +
    "scroll-driven animations, which is the one failure a scroll-reveal must never have",
  !/\.fd-(reveal|fabric|words|pin-step|enter)[^{}]*\{[^{}]*(opacity:\s*0|visibility:\s*hidden)/.test(ungated)
);

// ---------------------------------------------------------------------------
// 11. CONTACT DETAILS ARE REACHABLE
//
// Proven by setting the Instagram profileUrl to "instagram.com/x" (no scheme):
// red.
// ---------------------------------------------------------------------------
ok("the brand has no contact email", /\S+@\S+\.\S+/.test(contact.email));
ok("the brand has no phone number", contact.phones.length > 0);
for (const phone of contact.phones) {
  ok(
    `phone "${phone.display}" does not produce a dialable tel: value`,
    /^\+\d{8,15}$/.test(phone.tel)
  );
}
ok(
  "the WhatsApp number is not a bare international number, so every WhatsApp link on the site is malformed",
  /^\d{8,15}$/.test(contact.whatsappNumber)
);
for (const social of contact.socials) {
  if (social.profileUrl !== null) {
    ok(
      `the ${social.platform} link is not an absolute https URL, so it resolves relative to this site`,
      social.profileUrl.startsWith("https://")
    );
  }
}
ok(
  "the brand has no canonical URL, so every canonical tag and sitemap entry is relative",
  brand.url.startsWith("https://")
);

// ---------------------------------------------------------------------------
// EVERY fd- CLASS THE BRAND'S PAGES USE IS ACTUALLY DEFINED IN brand.css
//
// This one exists because it already happened. The home page's work gallery
// was renamed from `fd-grid` to `fd-gallery` and no rule was ever written for
// the new name, so six figures that should have sat in a grid stacked one per
// row, full width, down the page. Nothing caught it: TypeScript does not read
// class strings, ESLint does not read CSS, and all 17 checks passed. The page
// rendered, it was simply wrong — which is the exact failure mode the top of
// this file says the whole script is for.
//
// A className is a string, so a typo or a half-finished rename is invisible to
// every other tool in the project. This closes that gap: collect every fd-
// token the brand's own .tsx files put in a className, and require each one to
// have a definition in brand.css.
//
// Tokens built by interpolation cannot be checked from source text, so a
// className containing `${` is skipped rather than guessed at.
//
// PROVEN, four ways, each one failure naming the right class, green restored:
//   A  all three `.fd-gallery` rules renamed to `.fd-gallery-x`  -> red
//   B  same, plus `.fd-gallery` added back in a comment only     -> red
//      (B is the one that matters: the first draft of this guard read the
//      unstripped file and B passed it, which is CLAUDE.md §4's
//      matched-its-own-comment failure reproduced by accident.)
//   C  the @media-only `.fd-list-2` renamed                      -> red
//      (C is why the parser is a lookahead and not a split on `}`: the split
//      version could not see into a media query and called fd-list-2,
//      fd-form-2 and fd-has-sticky-cta undefined when all three are defined.)
//   D  the className itself typo'd to `fd-galery`                -> red
// ---------------------------------------------------------------------------
// COMMENTS STRIPPED FIRST, AND THIS IS NOT OPTIONAL.
// The first version of this guard read the whole file, and the explanatory
// comment above .fd-gallery names `.fd-gallery` in prose. So the class was
// "defined" by the comment describing it, and renaming the rule it guards left
// the check green. That is CLAUDE.md §4's first recorded failure — a guard
// that matched its own comment — reproduced here by accident.
const BRAND_CSS = read("src/app/flying-dresses/brand.css").replace(
  /\/\*[\s\S]*?\*\//g,
  ""
);

/**
 * Every class brand.css actually defines.
 *
 * Matched in SELECTOR POSITION ONLY: a class token whose next structural
 * character is `{` rather than `;` or `}`. That is what distinguishes
 * `.fd-gallery {` from a mention in a declaration value.
 *
 * The lookahead is why this is not a split on `}`. Splitting that way reads
 * only the outermost selector of each block, so every rule nested inside a
 * `@media` was invisible — the first version of this parser reported
 * fd-list-2, fd-form-2 and fd-has-sticky-cta as undefined when all three are
 * defined, just behind a breakpoint. Over half this file's rules are inside a
 * media query, so a parser that cannot see into one is useless here.
 */
const definedClasses = new Set(
  [...BRAND_CSS.matchAll(/\.(fd-[a-z0-9-]+)(?=[^{};]*\{)/g)].map((m) => m[1]!)
);

/** Every .tsx under the brand's route, which is the only place fd- classes are used. */
const brandTsx = execSync(
  "find src/app/flying-dresses -name '*.tsx' -type f",
  { encoding: "utf8" }
)
  .trim()
  .split("\n")
  .filter(Boolean);

const usedClasses = new Map<string, string>();
for (const file of brandTsx) {
  const source = read(file);
  for (const match of source.matchAll(/className=(?:"([^"]*)"|\{`([^`]*)`\})/g)) {
    const value = match[1] ?? match[2] ?? "";
    if (value.includes("${")) continue;
    for (const token of value.split(/\s+/)) {
      if (token.startsWith("fd-") && !usedClasses.has(token)) {
        usedClasses.set(token, file);
      }
    }
  }
}

for (const [token, file] of usedClasses) {
  ok(
    `${file} uses the class "${token}", which brand.css never defines — the element renders unstyled`,
    definedClasses.has(token)
  );
}

// ---------------------------------------------------------------------------
// A "NO PHOTOGRAPH YET" LINE MUST BE CONDITIONAL ON THERE BEING NO PHOTOGRAPH
//
// The wardrobe lightbox told every visitor "A colour swatch, not the fabric.
// Ask us for photographs" — correct while the wardrobe was twelve hex values,
// and wrong the moment twelve real photographs landed, because the line then
// sat directly under a photograph of the dress. It denied the picture above it
// and asked the customer to request what was already on screen.
//
// The thumbnail note in the SAME component was written conditionally and was
// right the whole time. So the component disagreed with itself, and nothing
// caught it: both branches compile, both render, and neither is a crash.
//
// This asserts the shape rather than the wording: wherever Wardrobe.tsx says
// no photograph exists, `dressPhotos` must be tested nearby, so the claim is
// driven by the registry rather than by what was true on the day it was typed.
//
// It is a text-proximity check and it knows it: it proves the condition is
// THERE, not that it is the right way round. That is still the difference
// between this bug being impossible to miss and it shipping for a week.
//
// Proven by reverting the caption to the unconditional string: red. Restored:
// green. Also proven to be load-bearing by deleting the `dressPhotos` test
// from the thumbnail note alone: red, naming that line.
// ---------------------------------------------------------------------------
// Comments stripped first, for the same reason the CSS guard above strips
// them: the explanatory comment beside this very caption names `dressPhotos`,
// so an unstripped scan would be satisfied by the note describing the bug
// rather than by the code that prevents it.
const WARDROBE_SRC = read("src/app/flying-dresses/_components/Wardrobe.tsx")
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/^\s*\/\/.*$/gm, "");

/** Lines that assert to the visitor that no photograph of this garment exists. */
const NO_PHOTO_CLAIMS = [
  "A colour swatch, not the fabric",
  "Ask us for photographs",
  "Photo coming soon",
  "Photo on request",
];

for (const claim of NO_PHOTO_CLAIMS) {
  let from = 0;
  for (;;) {
    const at = WARDROBE_SRC.indexOf(claim, from);
    if (at < 0) break;
    from = at + claim.length;
    // The enclosing ternary's condition sits above the string. 400 characters
    // covers the longest of them in this file with room to spare.
    const window = WARDROBE_SRC.slice(Math.max(0, at - 400), at);
    ok(
      `Wardrobe.tsx says "${claim}" without testing the photo map first — it will say that over a real photograph`,
      // `photos[`, not `dressPhotos[`: the component used to import that
      // module and now receives the map as a prop, so the lookup it guards
      // on is named for the prop. Keyed to the old name this read as five
      // failures the moment the Studio field was wired up.
      window.includes("photos[")
    );
  }
}

// ---------------------------------------------------------------------------
// THE STICKY BAR'S CONTEXT COMES FROM THE CATALOGUE, NOT FROM THE URL
//
// The phone action bar is the only call to action visible on a phone, so it is
// the most-used enquiry path on the site. It lives in the layout, which means
// no page can hand it a prop and the route is the only thing it can read.
//
// The tempting version of that is to slice the slug out of the pathname and
// interpolate it into /enquire?package=<slug>. That turns the address bar into
// an input: /experiences/anything-at-all would produce a link to a package
// that does not exist, and a renamed product would keep generating links to
// its old slug forever. /enquire already resolves its query against the
// catalogue for exactly this reason, and the bar that feeds it must do the
// same, so an unknown route degrades to the generic enquiry.
//
// Proven by replacing the `packages.find` lookup with a pathname slice: red.
// Restored: green.
// ---------------------------------------------------------------------------
const STICKY_SRC = read("src/app/flying-dresses/_components/StickyEnquire.tsx")
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/^\s*\/\/.*$/gm, "");

ok(
  "StickyEnquire does not resolve the route against `packages`, so its enquiry link can name a package that does not exist",
  /packages\.find\(/.test(STICKY_SRC)
);
ok(
  "StickyEnquire does not resolve the route against `rentalServices`, so its enquiry link can name a service that does not exist",
  /rentalServices\.find\(/.test(STICKY_SRC)
);
ok(
  "StickyEnquire interpolates the pathname straight into an /enquire link — the address bar is not a product id",
  !/enquire\?[^`"']*\$\{\s*pathname/.test(STICKY_SRC)
);

// ---------------------------------------------------------------------------
// EVERY SHARE IMAGE EXISTS, AND DECLARES ITS REAL SHAPE
//
// A link to this site used to render as grey text in WhatsApp, Instagram and
// iMessage: openGraph carried no `images` while twitter.card asked for
// "summary_large_image", so the big photo card was requested and no photo
// supplied. For a photography business whose customers share links in exactly
// those apps, that was the worst available first impression.
//
// Two ways the fix can rot, and both are silent, because a share card is
// rendered on somebody else's server and nobody on this team ever sees it:
//
//   1. The file moves or is renamed. The card goes back to grey text.
//   2. The declared size stops matching the file. Scrapers lay the card out
//      from the numbers, not the pixels, so the picture is right and its shape
//      is a lie. This is live: the poster is 1600x900, the dress frames are
//      1600x1067 and the shoot frames are 2000x1333, and the first draft of
//      fdMetadata hardcoded 1600x900 for all of them.
//
// So this reads the JPEG's own SOF header and compares it with what the code
// claims. Proven by swapping one entry's height to 999 (red, naming it) and by
// pointing one at a file that does not exist (red). Restored: green.
// ---------------------------------------------------------------------------
const SHARE_IMAGES_SRC = read("src/app/flying-dresses/_lib/shareImages.ts");
const SEO_SRC = read("src/app/flying-dresses/_lib/seo.ts");

// BOUNDED TO EACH OBJECT, and that is the whole point. The first version of
// these two used /openGraph:[\s\S]*?images:/, which walks past the end of the
// openGraph object and happily matches the `images:` belonging to `twitter:`
// further down. Deleting the openGraph image left it green — the exact failure
// this check exists to catch, in the check itself. `[^}]*` stops at the
// object's own closing brace; neither object contains a nested one.
ok(
  "fdMetadata no longer emits an openGraph image, so every shared link renders as grey text",
  /openGraph:\s*\{[^}]*images:/.test(SEO_SRC)
);
ok(
  "fdMetadata asks for a large Twitter card without supplying an image",
  !/card: "summary_large_image"/.test(SEO_SRC) || /twitter:\s*\{[^}]*images:/.test(SEO_SRC)
);

/** Reads width and height out of a JPEG's start-of-frame marker. */
const jpegSize = (file: string): { width: number; height: number } | null => {
  const buf = readFileSync(file);
  let i = 2;
  while (i < buf.length) {
    if (buf[i] !== 0xff) {
      i += 1;
      continue;
    }
    const marker = buf[i + 1]!;
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    }
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2;
      continue;
    }
    i += 2 + buf.readUInt16BE(i + 2);
  }
  return null;
};

// Each declared share image, as { src, width, height } in source order.
const declaredShareImages = [
  ...SEO_SRC.matchAll(
    /src:\s*"([^"]+)",\s*\n\s*width:\s*(\d+),\s*\n\s*height:\s*(\d+)/g
  ),
  ...SHARE_IMAGES_SRC.matchAll(
    /src:\s*"([^"]+)",\s*\n\s*width:\s*(\d+),\s*\n\s*height:\s*(\d+)/g
  ),
];

ok(
  "no share image is declared anywhere, so the share-image check is asserting nothing",
  declaredShareImages.length >= 4
);

for (const [, src, width, height] of declaredShareImages) {
  const file = `public${src}`;
  if (!existsSync(file)) {
    ok(`the share image ${src} is not in public/, so every card linking to it renders as text`, false);
    continue;
  }
  const real = jpegSize(file);
  ok(
    `${src} is declared ${width}x${height} but is really ${real?.width}x${real?.height} — scrapers lay the card out from the declared size`,
    real !== null && real.width === Number(width) && real.height === Number(height)
  );
}

// ---------------------------------------------------------------------------
// ONLY Gallery.tsx MAY BUILD A GALLERY
//
// Every rule that keeps a gallery honest on this site has already been broken
// once, and each time it was broken by a page building its own grid by hand:
//
//   * the grid lost its CSS in a rename and stacked six frames down the page;
//   * the intro read "Two frames here are ours" on a day when four were;
//   * only some figures had captions, so the rows shared no baseline;
//   * one cell carried `gridRow: span 2` and stranded another beside it.
//
// So the rules live in the component, and this stops a page going around it.
// Three things are asserted, and the third is the one that matters:
//
//   1. Gallery renders through `Scene`, which is what makes a missing
//      photograph a labelled gap rather than a stock photo.
//   2. Every frame gets a `<figcaption>`, so the baselines line up.
//   3. No other .tsx builds `className="fd-gallery`. That is the hole every
//      one of the bugs above came through.
//
// Proven by re-inlining the home page's old hand-built grid (red, naming
// page.tsx), by replacing Scene with a bare <img> (red), and by deleting the
// figcaption (red). Restored: green.
// ---------------------------------------------------------------------------
const GALLERY_SRC = read("src/app/flying-dresses/_components/Gallery.tsx")
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/^\s*\/\/.*$/gm, "");

ok(
  "Gallery no longer renders through Scene, so a missing photograph stops being a labelled gap",
  /<Scene\b/.test(GALLERY_SRC)
);
ok(
  "Gallery no longer gives every frame a figcaption, so captioned and uncaptioned rows stop sharing a baseline",
  /<figcaption/.test(GALLERY_SRC)
);

for (const file of brandTsx) {
  if (file.endsWith("_components/Gallery.tsx")) continue;
  const source = read(file)
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
  ok(
    `${file} builds its own fd-gallery grid instead of using <Gallery> — every gallery bug on this site came through a hand-built grid`,
    !/className="fd-gallery/.test(source)
  );
}

// ---------------------------------------------------------------------------
// EMPTYING A GALLERY IN THE STUDIO MUST EMPTY IT, NOT RESTORE THE REPO'S
//
// The galleries are the one part of this brand the owner can edit without a
// developer, which means the Studio has to behave the way they expect or it is
// worse than not having it. The three cases are from the sanity-content skill
// and the middle one is the whole point:
//
//   null / undefined  the projection never returned it  -> the repo's frames
//   []                an editor emptied the gallery     -> STAYS EMPTY
//   no local entry    a Studio-only gallery             -> empty, not a throw
//
// Collapsing [] into null is the easy mistake, it reads as a sensible
// fallback, and it quietly overrules a deliberate deletion: the owner removes
// six frames, publishes, and the old six come back with nothing to say why.
//
// `layout` is checked for a different reason. It is a union, and a document
// saved before that field existed returns null, which would reach the page as
// the class `fd-gallery-null` and silently render an unstyled block — the same
// bug as the gallery that had no CSS at all.
//
// Proven by making arr() treat [] as missing (red on the emptied case) and by
// returning gallery.layout unchecked (red on the null and junk cases).
// ---------------------------------------------------------------------------
{
  const localGallery = flyingDressGalleryById("home-work");
  ok("the home-work gallery is missing from the content file, so its fallback is gone", Boolean(localGallery));

  if (localGallery) {
    const base = { galleryId: "home-work", title: "T", layout: "grid" as const };
    const framesOf = (doc: unknown, local?: typeof localGallery) =>
      hardenFlyingDressGallery(doc as FlyingDressGallery, local).frames.length;

    ok(
      "a gallery the projection did not return does not fall back to the content file",
      framesOf({ ...base, frames: null }, localGallery) === localGallery.frames.length
    );
    ok(
      "EMPTYING a gallery in the Studio silently restores the repo's frames, overruling the editor",
      framesOf({ ...base, frames: [] }, localGallery) === 0
    );
    ok(
      "a Studio-only gallery with no frames throws instead of rendering nothing",
      framesOf({ ...base, frames: null }, undefined) === 0
    );

    const layoutOf = (layout: unknown) =>
      hardenFlyingDressGallery(
        { ...base, layout, frames: [] } as unknown as FlyingDressGallery,
        localGallery
      ).layout;
    for (const bad of [null, undefined, "", "fd-gallery-null"]) {
      ok(
        `layout ${JSON.stringify(bad)} reaches the page unchecked and renders an unstyled block`,
        layoutOf(bad) === "grid"
      );
    }
    ok("a real layout is not overwritten", layoutOf("strip") === "strip");
  }
}

// ---------------------------------------------------------------------------
// A PRICE STORY MAY NOT INTRODUCE A PRICE
//
// `priceStory` exists to defend a number a visitor finds surprising, and the
// temptation when writing one is to reach for the comparison: "only $150 more
// than the rooftop", "about $60 an hour". Every one of those is a second
// figure about money living in prose, where CLAUDE.md section 5's rule that
// money has one authority cannot reach it, and where it will not be updated
// when the brochure changes.
//
// So the only dollar amount allowed anywhere in a package's priceStory is that
// package's own `priceUsd`. The Fayoum copy is written around this: it says
// "the same photoshoot" and "about three hours", and names no figure at all.
//
// A timeline is held to the same rule, for the same reason. So is a
// tourItinerary, which was written in violation of it: the Fayoum lede said
// "For $75 per person on top of the shoot" while `addedPriceUsd` already held
// 75, so one figure existed in two places and the prose copy would not move
// when the number did. The renderer prints the number; the prose says what it
// buys.
//
// Proven by adding "only $150 more than the rooftop" to the Fayoum story
// (red, naming the stray figure) and by writing "$349" into it (green, since
// that is its own price). Restored: green.
// ---------------------------------------------------------------------------
for (const pkg of packages) {
  const prose = [
    ...(pkg.priceStory ? [pkg.priceStory.heading, ...pkg.priceStory.body] : []),
    ...(pkg.timeline ?? []).flatMap((step) => [step.when, step.what]),
    ...(pkg.tourItinerary
      ? [pkg.tourItinerary.heading, pkg.tourItinerary.lede, pkg.tourItinerary.durationNote]
      : []),
  ].join(" ");

  for (const match of prose.matchAll(/\$\s?([\d,]+)/g)) {
    const figure = Number(match[1]!.replace(/,/g, ""));
    ok(
      `the ${pkg.slug} price story or timeline names $${match[1]}, which is not its own price of $${pkg.priceUsd} — money has one authority and prose is not it`,
      figure === pkg.priceUsd
    );
  }
}

// ---------------------------------------------------------------------------
// THE EXPERIENCES CATALOGUE CANNOT PROMISE WHAT THE BUSINESS HAS NOT CONFIRMED
//
// This catalogue is eight experiences the owner described as CAPABILITIES. Not
// one of them has a confirmed price, a signed venue agreement or a verified
// equipment list behind it. The whole file is therefore written to make the
// honest answer the easy one, and these assertions are what stop that decaying
// the first time somebody is in a hurry.
//
// Five properties, each of which has a specific way of going wrong:
//
//   1. A PRICE CANNOT APPEAR while that experience still lists an open price
//      question. This is the expensive one: a figure on the page is what a
//      customer plans around and quotes back when it turns out to be wrong.
//   2. `included` may not contain anything a partner or the venue supplies.
//      Cake, musicians, dining, transport and sound are other people's to
//      deliver, and listing them as included is a promise we cannot keep.
//   3. Anything mentioning a rooftop carries the venue dependency, because the
//      rooftop belongs to a hotel and a customer planning a surprise around it
//      deserves to know that before they book flights.
//   4. Nothing offers drone filming. Egypt restricts it and the reported
//      penalty is equipment seizure.
//   5. The location note is the shared constant on every experience, so the
//      sentence that separates a hotel rooftop from the archaeological complex
//      cannot drift on one page while staying right on the others.
//
// Proven by: setting a fixed price while the price question is open (red),
// moving "Cake, flowers or refreshments" into `included` (red), deleting a
// venue dependency (red), adding a drone extra (red), and replacing one
// locationNote with a hand-written sentence (red).
// ---------------------------------------------------------------------------
{
  const PARTNER_WORDS = [
    "cake",
    "flowers",
    "musician",
    "singer",
    "dj ",
    "catering",
    "dining",
    "transport",
    "sound system",
    "generator",
    "hair and makeup",
    "celebrant",
  ];

  for (const exp of flyingDressExperiences) {
    // A FIGURE ON THE SITE NEEDS A NAMED SOURCE.
    //
    // THE GUARD THIS REPLACED WAS A WORD SEARCH and it was weaker than it
    // looked: it read every confirm line for /price/i and blocked any printed
    // figure if it matched. The rooftop music record carries a genuinely open
    // money question and passed anyway, because it is worded "RATES for the
    // production services" and never says "price". Any record could keep an
    // unconfirmed figure on the site by reaching for a synonym, which is the
    // failure mode CLAUDE.md §4 is about.
    //
    // Three structural tests instead, each proven red:
    //   1. priceConfirmedBy deleted from creator-session (red).
    //   2. priceConfirmedBy added to a kind:"enquire" record (red).
    //   3. "PRICE. Nothing set." put back on creator-session (red).
    if (exp.pricing.kind !== "enquire") {
      ok(
        `${exp.slug} prints a figure but names nobody who confirmed it — priceConfirmedBy is empty, so that number reached the site unattributed`,
        typeof exp.priceConfirmedBy === "string" && exp.priceConfirmedBy.trim().length > 0
      );
      // "PRICE." at the head of a confirm line is the reserved tag meaning
      // "the headline figure on this record is unset". Anchored, so a line
      // about some OTHER open money question ("PRICE OF A PRODUCED SESSION",
      // "RATES for the production services") is left alone, which is the
      // distinction the old guard could not draw.
      const headlineUnset = exp.confirm.find((line) => /^\s*PRICE\.\s/.test(line));
      ok(
        `${exp.slug} prints a figure while its confirm list still says the headline price is unset: "${headlineUnset?.slice(0, 60)}"`,
        headlineUnset === undefined
      );
    } else {
      ok(
        `${exp.slug} is sold on enquiry but claims a confirmed price source — priceConfirmedBy belongs only on a record that actually prints a figure`,
        exp.priceConfirmedBy === undefined
      );
    }

    for (const line of exp.included) {
      const lower = ` ${line.toLowerCase()} `;
      const offending = PARTNER_WORDS.find((w) => lower.includes(w));
      ok(
        `${exp.slug} lists "${line.slice(0, 48)}" as INCLUDED, but ${offending?.trim()} is supplied by a partner or the venue — included means we deliver it`,
        offending === undefined
      );
    }

    const mentionsRooftop = (exp.intro + exp.included.join(" ") + exp.locationNote)
      .toLowerCase()
      .includes("rooftop");
    if (mentionsRooftop) {
      ok(
        `${exp.slug} talks about a rooftop without carrying the venue dependency, so a customer could plan around a roof nobody has agreed to`,
        exp.dependencies.some((d) => d === VENUE_DEPENDENCY)
      );
    }

    const allProse = [
      exp.intro,
      ...exp.included,
      ...exp.extras.map((x) => x.label),
      ...exp.dependencies,
      ...exp.faqs.map((f) => `${f.question} ${f.answer}`),
    ]
      .join(" ")
      .toLowerCase();
    const offersDrone = exp.extras.some((x) => /drone/i.test(x.label));
    ok(
      `${exp.slug} offers drone filming as an extra — Egypt restricts it and the reported penalty is equipment seizure`,
      !offersDrone
    );
    if (allProse.includes("drone")) {
      ok(
        `${exp.slug} mentions drones without saying we do not fly them`,
        /do not fly drones|do not offer it|restricted/i.test(allProse)
      );
    }

    ok(
      `${exp.slug} has a hand-written location note instead of the shared one, so the hotel-rooftop-not-complex sentence can drift on this page alone`,
      exp.locationNote === ROOFTOP_LOCATION_NOTE
    );
  }

  ok(
    "no experience is in the catalogue at all, so these assertions are checking nothing",
    flyingDressExperiences.length > 0
  );
  for (const exp of flyingDressExperiences) {
    ok(
      `${exp.slug} has a category that is not in experienceCategories, so it renders on no page`,
      experienceCategories.some((c) => c.id === exp.category)
    );
  }
}

// ---------------------------------------------------------------------------
// JSON-LD MUST BE IN A SCRIPT TAG
//
// `fdJsonLd()` returns a STRING. Written as `{fdJsonLd(...)}` in JSX, React
// renders that string as visible page text: a 250-character unbroken line of
// JSON printed at the top of the page, which pushed the layout 252px sideways
// on four new pages at once — and structured data that no crawler can read,
// because it never reached a script tag.
//
// Both halves are silent. The page still renders, the build still passes, and
// the JSON looks right in the source because it IS right; it is simply in the
// wrong place. The correct form is the one every older page already uses:
// `dangerouslySetInnerHTML={{ __html: fdJsonLd(...) }}` on a
// <script type="application/ld+json">.
//
// Proven by changing one page back to the bare form: red, naming the file.
// ---------------------------------------------------------------------------
for (const file of brandTsx) {
  const source = read(file).replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
  ok(
    `${file} renders fdJsonLd() bare in JSX — that prints the raw JSON as page text and the structured data never reaches a script tag`,
    !/\{\s*fdJsonLd\(/.test(source)
  );
}

// ---------------------------------------------------------------------------
// A ROUTE MAY NOT MISTAKE sendEmail's RESULT FOR A BOOLEAN
//
// sendEmail resolves to `{ ok, error }`. An object is ALWAYS truthy, so
//
//     const sent = await sendEmail({ ... });
//     if (!sent) return error;          // can never be true
//
// compiles, type-checks, lints clean and silently tells every sender their
// message arrived. The collaboration route shipped exactly this in its first
// draft and returned {"ok":true} on a deployment with no RESEND_API_KEY
// configured, which is the single worst outcome available to a contact form:
// the sender stops chasing and waits for a reply that is never coming.
//
// TypeScript cannot catch it, because truthiness of an object is legal. So
// this does: every `const x = await sendEmail(...)` must be followed by a use
// of `x.ok` somewhere in the same file.
//
// Proven by changing `sentToTeam.ok` back to `sentToTeam`: red, naming the
// file and the variable. Restored: green.
// ---------------------------------------------------------------------------
{
  const apiFiles = execSync("find src/app/api -name 'route.ts' -type f", { encoding: "utf8" })
    .trim()
    .split("\n")
    .filter(Boolean);

  for (const file of apiFiles) {
    const source = read(file).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    for (const match of source.matchAll(/const\s+(\w+)\s*=\s*await\s+sendEmail\(/g)) {
      const name = match[1]!;
      ok(
        `${file} assigns sendEmail() to \`${name}\` and never reads \`${name}.ok\` — sendEmail returns an object, which is always truthy, so a failed send reports success`,
        // `?.ok` counts. treasure-request/route.ts uses optional chaining and
        // is correct; the first version of this pattern flagged it, and a
        // check that fires on correct code is one people stop reading.
        new RegExp(`\\b${name}\\??\\.ok\\b`).test(source)
      );
    }
  }
}

// ---------------------------------------------------------------------------
// NO DASHES, ANYWHERE A VISITOR CAN SEE ONE
//
// The owner's instruction, after seeing the drawn rule that used to trail
// every "See the experience" link: no dashes on this site. That covers three
// different things, which is why a grep for one character is not enough:
//
//   1. the DRAWN ones — `.fd-arrow-link::after` and `.fd-list h3::before`
//      were 1px-tall pseudo-elements, invisible to any search for "—"
//   2. the TYPED ones in copy — em dashes in a sentence
//   3. the RANGES — "30–45 minutes", which is the form they kept coming back
//      in, because a range reads naturally with one and nobody thinks of it
//      as a dash while typing it
//
// Comments are stripped first. This file's own prose is full of em dashes and
// so is every component's, and a check that fires on a comment is a check
// people disable. Proven on all three: restoring the `::after` rule, typing
// an em dash into a heading, and putting "6–10 days" back — each one red,
// naming the file and the line. Restored: green.
// ---------------------------------------------------------------------------
{
  const brandCss = read("src/app/flying-dresses/brand.css");
  ok(
    "brand.css draws the dash after .fd-arrow-link again — the owner asked for no dashes on the site",
    !/\.fd-arrow-link::after\s*\{/.test(brandCss)
  );
  ok(
    "brand.css draws the dash before .fd-list headings again — the owner asked for no dashes on the site",
    !/\.fd-list h3::before\s*\{/.test(brandCss)
  );

  const copyFiles = execSync(
    "find src/app/flying-dresses -name '*.tsx' -type f",
    { encoding: "utf8" }
  )
    .trim()
    .split("\n")
    .filter(Boolean)
    .concat([
      "src/content/flyingDresses.ts",
      "src/content/flyingDressExperiences.ts",
      "src/content/flyingDressCollaborations.ts",
      // Added with the stories section, and it mattered immediately: the
      // first draft of those six articles carried 28 lines of em dashes and
      // this guard was green, because the list above did not name the file
      // they were in. A copy check that does not cover a copy file is the
      // exact shape CLAUDE.md §4 is about.
      "src/content/flyingDressStories.ts",
    ]);

  for (const file of copyFiles) {
    // Block comments become the same number of blank lines so the reported
    // line number still points at the real one.
    const source = read(file)
      .replace(/\/\*[\s\S]*?\*\//g, (m) => "\n".repeat((m.match(/\n/g) ?? []).length))
      .replace(/^\s*\/\/.*$/gm, "");
    source.split("\n").forEach((line, index) => {
      ok(
        `${file}:${index + 1} contains a dash in visible copy: ${line.trim().slice(0, 80)}`,
        !/[—–]/.test(line)
      );
    });
  }
}

// ---------------------------------------------------------------------------
// THE HOME PAGE CARRIES NO PRICE
//
// Asked for directly, and the kind of thing that creeps back one section at a
// time: a figure added to a new panel "just so people know". The prices are
// not gone from the site — /packages and every /experiences/<slug> still
// publish the full figure and the whole extras table — they are gone from the
// page a visitor meets first, where a number arrives before the thing it buys
// has been described.
//
// Proven by putting `<span className="fd-price">${pkg.priceUsd}</span>` back
// into the package panel: red. Removed: green.
// ---------------------------------------------------------------------------
{
  const home = read("src/app/flying-dresses/page.tsx")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
  ok(
    "the home page renders a priceUsd figure again — prices belong on /packages and the experience pages, not on the first page a visitor meets",
    !/priceUsd/.test(home)
  );
  ok(
    'the home page uses the .fd-price class again — that class exists to set a price in the display face, so its presence here means a figure is being shown',
    !/className="fd-price"/.test(home)
  );

  // THE FIRST VERSION OF THIS CHECK WAS NOT ENOUGH, and the owner found the
  // gap before it did: the rooftop story's button read "The rooftop shoot:
  // $199" as a HARD-CODED STRING. It referenced neither `priceUsd` nor
  // `.fd-price`, so both tests above passed over it while a price sat on the
  // home page in a filled capsule on a dark panel — about as prominent as a
  // price can be.
  //
  // A figure typed into a sentence is the form this will keep coming back
  // in, because it is the form that does not look like pricing code. So the
  // check is now on the CHARACTER: a dollar followed by a digit, anywhere in
  // the page's comment-stripped source. `${pkg.priceUsd}` is caught by this
  // too, which is the point — one rule, no way around it that is not also
  // obvious to read.
  //
  // Proven by typing "$199" back into that button: red, with the line.
  home.split("\n").forEach((line, index) => {
    ok(
      `the home page shows a price on line ${index + 1}: ${line.trim().slice(0, 80)}`,
      !/\$\s?\d/.test(line)
    );
  });

  // AND THE SAME TEST ON THE VALUES, not just the markup.
  //
  // The source check above passed while the home page displayed "$35" and
  // "$45", because the figures were not in the page at all — they were in
  // the add-on DESCRIPTIONS in content/flyingDresses.ts, which the page
  // rendered in a column. A guard that reads only the file it is suspicious
  // of will keep missing the data that file pulls in.
  //
  // So: every add-on string the home page actually renders is checked for a
  // currency figure. `detail` is deliberately NOT checked — it carries the
  // prices on purpose, for /packages — which is exactly why the home page
  // must not be the thing that renders it.
  ok(
    "the home page renders addOn.detail, which carries the prices — it should render addOn.homeNote",
    !/addOn\.detail/.test(home)
  );
  for (const addOn of addOns) {
    ok(
      `addOn "${addOn.id}" has a price in its homeNote, which the home page displays: ${addOn.homeNote}`,
      !/\$\s?\d/.test(addOn.homeNote)
    );
    ok(`addOn "${addOn.id}" has an empty homeNote`, addOn.homeNote.trim().length > 0);
  }
}

// ---------------------------------------------------------------------------
// A CATEGORY OF ONE MAY NOT PRINT ITS HEADING TWICE
//
// The category page sets the category's title as the h1 and its intro as the
// lede. ExperienceDetail then set the experience's title and intro directly
// underneath. For a category holding exactly one experience those two pairs
// are the same sentence written twice, which on /celebrations/maternity-and-
// family rendered as "Maternity and family portraits" twice in one viewport
// with near-identical paragraphs under each. The owner reported it as a
// duplication bug, which is exactly what it looked like.
//
// Proven by dropping the `headless` prop from the celebrations page: red.
// Restored: green.
// ---------------------------------------------------------------------------
for (const section of ["celebrations", "creative"]) {
  const file = `src/app/flying-dresses/${section}/[slug]/page.tsx`;
  const source = read(file);
  ok(
    `${file} renders ExperienceDetail without \`headless\` — a category holding one experience would print its title and intro twice`,
    /headless=\{experiences\.length === 1\}/.test(source)
  );
}

// ---------------------------------------------------------------------------
// EVERY GENUINE SERVICE IS REACHABLE FROM THE HOME PAGE
//
// The home page linked to the two hub pages and to none of the eight
// experiences behind them, so half the catalogue was two clicks deep behind a
// one-word label a visitor had to guess the meaning of. Nothing was broken,
// which is why nothing reported it: the pages existed, they were in the
// sitemap, and they were invisible to the page that gets the traffic.
//
// This is the kind of gap that reopens every time something is added to the
// catalogue, because adding a category and adding it to the home page are two
// separate edits and only one of them is obviously required. So the check
// reads the catalogue and the home page's source and insists they agree.
//
// Proven by deleting one category's card loop from the home page: red, naming
// the category. Restored: green.
// ---------------------------------------------------------------------------
{
  const home = read("src/app/flying-dresses/page.tsx");
  // The cards are rendered from `experienceCategories`, so what has to be
  // true is that the page iterates it — a hard-coded subset would pass a
  // link-by-link test while silently dropping whatever was added last.
  ok(
    "the home page no longer renders the experience catalogue, so the celebration and creative experiences are two clicks deep behind a hub label",
    /experienceCategories\.map\(/.test(home)
  );
  ok(
    "the home page imports experienceCategories but never links each one to its own page",
    /\$\{category\.section\}\/\$\{category\.slug\}/.test(home)
  );

  for (const service of rentalServices) {
    ok(
      `the home page does not link the hire service "${service.slug}"`,
      home.includes("rentalServices.map(") || home.includes(service.slug)
    );
  }
}

// ---------------------------------------------------------------------------
// A PUBLISHED URL NEVER CARRIES THE /flying-dresses SEGMENT
//
// The app serves its pages at /flying-dresses/*, and every internal link uses
// that path because it works on every host. But the brand domain is attached
// now, and on it the short form resolves too — so the same page has two
// working URLs and only one of them should ever be PUBLISHED.
//
// Canonicals, Open Graph urls, JSON-LD and the sitemap all go through
// fdUrl(). This checks that fdUrl is the only thing that builds a public URL,
// and that it does not simply concatenate fdPath() — which is what it used to
// do, and what would silently restore the long form.
//
// Getting this wrong is not a cosmetic fault. A sitemap listing one URL while
// the page canonicalises to another is a conflict the crawler resolves by
// discarding one of them, and CLAUDE.md records that this project has already
// had one duplicate-canonical incident.
//
// Proven by restoring `return `${fdSiteUrl}${fdPath(path)}`;`: red.
// ---------------------------------------------------------------------------
{
  const seo = read("src/app/flying-dresses/_lib/seo.ts");
  ok(
    "fdUrl() builds the absolute URL from fdPath(), which puts /flying-dresses back into every canonical and sitemap entry",
    !/return\s*`\$\{fdSiteUrl\}\$\{fdPath\(/.test(seo)
  );

  // And nothing else may assemble one by hand.
  const brandFiles = execSync("find src/app/flying-dresses -name '*.ts' -o -name '*.tsx'", {
    encoding: "utf8",
  })
    .trim()
    .split("\n")
    .filter(Boolean);

  for (const file of brandFiles) {
    const source = read(file)
      .replace(/\/\*[\s\S]*?\*\//g, (m) => "\n".repeat((m.match(/\n/g) ?? []).length))
      .replace(/^\s*\/\/.*$/gm, "");
    source.split("\n").forEach((line, index) => {
      ok(
        `${file}:${index + 1} builds a public URL with the /flying-dresses segment in it — use fdUrl(): ${line.trim().slice(0, 70)}`,
        !/https?:\/\/[^"'`\s]*\/flying-dresses/.test(line)
      );
    });
  }
}

// ---------------------------------------------------------------------------
// ANALYTICS MAY NOT CARRY PERSONAL DATA, AND MAY NOT COUNT TWICE
//
// Two failures, both of which produce a site that looks fine.
//
// 1. PII. Google's terms forbid sending names, email addresses and phone
//    numbers, and an account found carrying them can be purged — taking the
//    history with it. The enquiry form sits one line away from `track()` and
//    holds exactly those variables, so passing one is a single careless
//    autocomplete away.
//
// 2. DOUBLE COUNTING. GA4 sends its own page_view the moment `config` runs.
//    If that is left on while the app also sends one per route change, every
//    landing page is counted twice and every derived figure — bounce rate,
//    conversion rate, cost per enquiry — is wrong in a direction nobody
//    notices. The first version of Analytics.tsx did double-count; a browser
//    test caught it, and this keeps it caught.
//
// Proven on both: passing `email` into the generate_lead call, and deleting
// `send_page_view: false`. Each one red. Restored: green.
// ---------------------------------------------------------------------------
{
  // COMMENTS STRIPPED FIRST, and this is not a precaution — the first
  // version of this check read the raw file and passed while the code was
  // broken, because the doc comment at the top of Analytics.tsx explains
  // `send_page_view: false` in prose. Deleting the real setting left the
  // sentence describing it, and the check went on agreeing with itself.
  //
  // CLAUDE.md records this exact failure happening before in this project.
  // It happened again here, in a check written by someone who had just read
  // that warning, which is the best argument there is for stripping comments
  // by default rather than when it occurs to you.
  const analyticsComponent = read("src/app/flying-dresses/_components/Analytics.tsx")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
  ok(
    "Analytics.tsx no longer disables GA4's automatic page_view (`send_page_view: false`) while also sending its own — every landing page would be counted twice",
    /send_page_view:\s*false/.test(analyticsComponent)
  );

  const PII = ["name", "email", "phone", "message", "hotel", "notes"];
  const brandFiles = execSync(
    "grep -rl 'track(' src/app/flying-dresses --include='*.tsx' --include='*.ts' || true",
    { encoding: "utf8" }
  )
    .trim()
    .split("\n")
    .filter(Boolean);

  for (const file of brandFiles) {
    const source = read(file)
      .replace(/\/\*[\s\S]*?\*\//g, (m) => "\n".repeat((m.match(/\n/g) ?? []).length))
      .replace(/^\s*\/\/.*$/gm, "");
    // Each track(...) call's argument text, up to the closing brace.
    for (const match of source.matchAll(/\btrack\(\s*"[^"]*"\s*,\s*\{([\s\S]*?)\}\s*\)/g)) {
      // String LITERALS are stripped first. `method: "email"` is a label for
      // which button was pressed, not an address — and a check that fires on
      // correct code is a check people switch off. What must not appear is
      // the IDENTIFIER: a variable called email, holding one.
      const args = (match[1] ?? "").replace(/"[^"]*"|'[^']*'|`[^`]*`/g, '""');
      for (const field of PII) {
        ok(
          `${file} sends \`${field}\` to analytics — personal data must never leave in an event parameter`,
          !new RegExp(`(^|[^\\w.])${field}\\b`).test(args)
        );
      }
    }
  }
}

// ---------------------------------------------------------------------------
// THE QUAD BIKES DO NOT COME BACK
//
// /photos/pexels-20189345.jpg is a row of hired ATVs parked under sun
// umbrellas on a beach. It sat in the `saharaDunes` slot, under the alt text
// "Sahara sand dunes at golden hour outside Cairo", and it was the
// photograph illustrating the Sand Dunes photoshoot in three places: the
// home page, /experiences, and the shoot's own page.
//
// Nothing caught it because every check that touched it was a check about
// STRUCTURE — does the file exist, does the slot have alt text, is the alt
// text non-empty. All true. No check can read a photograph and say "that is
// not a dune", which is the real lesson: the structural checks in this file
// prove that a slot is wired up, never that it shows what it says.
//
// So this names the file. It is the one fault of its kind we have actually
// found, and naming it is cheap.
//
// Proven by pointing saharaDunes back at it: red.
// ---------------------------------------------------------------------------
{
  const brandFiles = execSync(
    "find src/app/flying-dresses src/content/flyingDresses.ts -type f \\( -name '*.ts' -o -name '*.tsx' \\)",
    { encoding: "utf8" }
  )
    .trim()
    .split("\n")
    .filter(Boolean);

  for (const file of brandFiles) {
    // Comments stripped, for the third time in this file and for the same
    // reason each time: the note in assets.ts explaining WHY that photograph
    // was removed names the file, and the first version of this check went
    // red on its own explanation.
    const source = read(file)
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");
    ok(
      `${file} references pexels-20189345.jpg — that photograph is a row of parked quad bikes, not sand dunes`,
      !source.includes("pexels-20189345")
    );
  }
}

// ---------------------------------------------------------------------------
// THE STORIES.
//
// A content section fails differently from a product page. Nothing crashes; an
// article simply ends up unfindable, or duplicating one the owner already
// publishes on their OTHER domain, or quoting a price nobody confirmed. All
// three are invisible from the page itself, which is why they are here.
//
// Each assertion below was proven by breaking the thing it guards and watching
// it go red — the notes say what was broken.
// ---------------------------------------------------------------------------
{
  // The <title> budget. fdMetadata renders `${seoTitle} | ${brand.name}`, and
  // a result list shows roughly 60 characters, so the brand suffix is a fixed
  // tax on every one of these. Measured rather than assumed: the suffix length
  // is read from `brand.name` so renaming the brand moves the budget.
  const SUFFIX = ` | ${brand.name}`.length;
  const TITLE_MAX = 60;

  // Proven by lengthening one seoTitle past the budget: red.
  //
  // liveStories(), not every entry. A researched brief is deliberately a stub
  // with a placeholder section: it has no URL, no sitemap entry and no card on
  // the index, so holding it to the word floor a published reference article
  // owes a reader would mean the pipeline could not hold work in progress at
  // all, which is the whole point of StoryStatus.
  for (const story of liveStories()) {
    const rendered = story.seoTitle.length + SUFFIX;
    ok(
      `story ${story.slug}: <title> renders ${rendered} chars with the brand suffix, past the ${TITLE_MAX} a result list shows`,
      rendered <= TITLE_MAX
    );
    // Proven by trimming one description to 90 characters: red.
    ok(
      `story ${story.slug}: metaDescription is ${story.metaDescription.length} chars, outside 110-160`,
      story.metaDescription.length >= 110 && story.metaDescription.length <= 160
    );
    // Not an editorial judgement — a floor. Under this, an article is a
    // stub competing with the commercial pages for the same query.
    // Proven by deleting four sections from one article: red.
    const words = storyWordCount(story);
    ok(`story ${story.slug}: ${words} words, thin for a reference article`, words >= 600);

    ok(
      `story ${story.slug}: cluster "${story.cluster}" is not in storyClusters`,
      storyClusters.some((c) => c.id === story.cluster)
    );

    // `basis` has to mean something in both directions. A cited article with
    // no sources is the failure this catches; a first-party article WITH
    // sources is mislabelled, and the page would then render a "where this
    // came from" block under prose claiming to need none.
    // Proven by flipping one article's basis in each direction: red both ways.
    if (story.basis === "cited") {
      ok(
        `story ${story.slug}: basis is "cited" and it has no sources`,
        (story.sources ?? []).length > 0
      );
      for (const source of story.sources ?? []) {
        ok(
          `story ${story.slug}: source ${source.url} has no accessed date or no "supports" note`,
          Boolean(source.accessed) && Boolean(source.supports)
        );
        ok(
          `story ${story.slug}: source ${source.url} is not an absolute http(s) URL`,
          /^https?:\/\//.test(source.url)
        );
      }
    } else {
      ok(
        `story ${story.slug}: basis is "first-party" but it carries sources — one of the two is wrong`,
        (story.sources ?? []).length === 0
      );
    }
  }

  // Unique slugs. Two articles on one URL is one article.
  const slugs = flyingDressStories.map((s) => s.slug);
  ok("story slugs are not unique", new Set(slugs).size === slugs.length);

  // -------------------------------------------------------------------------
  // THE CANNIBALISATION GUARD, which is the reason this block exists.
  //
  // The owner's other site, egypteyetravel.com, already publishes seven
  // articles about flying-dress photoshoots, including a pillar guide of over
  // twenty thousand characters. Writing any of those again on this domain
  // would split one business's own signal across two hosts, one of which has
  // years of history and one of which had its DNS pointed this month.
  //
  // This does NOT read the curated list below and trust it. It reads the
  // travel site's content file and fails on any slug that appears in both,
  // so a story added to EITHER domain cannot create a duplicate quietly.
  //
  // Proven by renaming one story to `what-to-wear-flying-dress-photoshoot`,
  // which is a real slug on the travel site: red.
  // -------------------------------------------------------------------------
  // THE WHOLE CORPUS, not stories.ts alone. The travel site's articles are
  // split across stories.ts and src/content/storyBatches/*, and reading only
  // the first reported `abby-zoobi-midnight-flying-dress-booking` as missing
  // when it is in batch16.ts. A guard that reads half the data answers a
  // different question from the one it claims to.
  const travelStoryFiles = [
    "src/content/stories.ts",
    "src/content/retiredStories.ts",
    "src/content/redirectedStories.ts",
    ...readdirSync("src/content/storyBatches")
      .filter((f) => f.endsWith(".ts"))
      .map((f) => `src/content/storyBatches/${f}`),
  ].filter((f) => existsSync(f));
  const travelStories = travelStoryFiles.map(read).join("\n");
  for (const slug of slugs) {
    ok(
      `story ${slug} also exists on egypteyetravel.com (src/content/stories.ts) — one topic, two domains, split signal`,
      !travelStories.includes(`"${slug}"`)
    );
  }

  // And the other direction: the recorded list of the travel site's
  // flying-dress articles has to still be true, or the comment explaining why
  // this section avoids those topics is describing a site that changed.
  // Proven by adding a made-up slug to the constant: red.
  for (const slug of EGYPT_EYE_FLYING_DRESS_STORIES) {
    ok(
      `EGYPT_EYE_FLYING_DRESS_STORIES names "${slug}", which is no longer in src/content/stories.ts`,
      travelStories.includes(`"${slug}"`)
    );
  }

  // -------------------------------------------------------------------------
  // Internal links have to land somewhere. A "related" rail is the one place
  // a path is typed by hand rather than derived, so it is the one place a
  // renamed category produces a 404 nobody clicks in development.
  //
  // Proven by pointing one related link at /celebrations/proposals, which is
  // the category ID and not its slug: red.
  // -------------------------------------------------------------------------
  // DERIVED, NOT RE-SPELLED.
  //
  // This used to list the routes by hand, and on 25 November it was the only
  // thing on the site that had not heard of /wardrobe/[slug]: the first story
  // to put a dress page in its related rail failed here while the identical
  // link in its prose passed, because the prose check already reads
  // flyingDressRoutes. Two lists of the same thing, disagreeing. The same
  // shape of bug as the Pinterest predicate, fixed the same way.
  //
  // flyingDressRoutes is itself derived from the catalogues the pages render
  // from, so a product renamed anywhere moves its URL here in that one edit.
  //
  // Proven by pointing a related link at /celebrations/proposals, which is
  // the category ID rather than its slug: red.
  const validPaths = new Set<string>([
    "",
    ...flyingDressRoutes,
    ...slugs.map((slug) => `/stories/${slug}`),
  ]);

  for (const story of flyingDressStories) {
    for (const link of story.related) {
      ok(
        `story ${story.slug}: related link "${link.path}" is not a route this site serves`,
        validPaths.has(link.path)
      );
      ok(`story ${story.slug}: related link "${link.path}" points at itself`, link.path !== `/stories/${story.slug}`);
    }
  }

  // -------------------------------------------------------------------------
  // NO PRICE AN ARTICLE INVENTED, AND NO PRICE AN ARTICLE HAS OUTLIVED.
  //
  // Prose is where a figure gets rounded, remembered or guessed. Only the
  // confirmed numbers — the photoshoot prices and the add-ons that already
  // carry one — may appear as a dollar amount in a story.
  //
  // The second half of that heading is the half that bites later. Every
  // figure in the cost article is also a field in content/flyingDresses.ts,
  // which the owner edits. Change a package price and the article goes on
  // confidently quoting the old one, in the one piece whose entire value is
  // that its numbers are real, and nothing about the rendered page looks
  // wrong. CLAUDE.md §5 is about money having one authority; this is what
  // that means for prose.
  //
  // THE ONE EXCEPTION IS SOMEBODY ELSE'S PRICE. The cost article compares our
  // figures to what else was being sold at Giza, which it cannot do without
  // naming those figures, and they are not ours to keep in sync. So they are
  // listed here one by one rather than waved through by a range, and a story
  // may only use one if it is `basis: "cited"` and carries sources — which
  // ties the exception to the evidence instead of to a promise.
  //
  // Proven by writing "$250" into one paragraph (red), by changing a package
  // price in content and leaving the article alone (red), and by moving a
  // market figure into a first-party article (red).
  // -------------------------------------------------------------------------
  // partyPricing TOTALS COUNT AS CONFIRMED PRICES, and leaving them out was a
  // real hole rather than an omission. The two-day trip is the one product
  // priced by the size of the party: $500 for one and $800 for two live in
  // `partyPricing`, not in `priceUsd`, so an article quoting the rates the
  // packages page itself prints was rejected.
  //
  // The $500 half was worse than rejected. It is also a Tinggly competitor
  // figure in RESEARCHED_MARKET_PRICES below, so our own published price was
  // being waved through as somebody else's, on a cited article, and would have
  // gone on passing after the catalogue changed underneath it. A price is
  // checked against the catalogue it came from or the check is theatre.
  const confirmedPrices = new Set<number>([
    ...packages.map((p) => p.priceUsd).filter((v): v is number => typeof v === "number"),
    ...packages.flatMap((p) => (p.partyPricing ?? []).map((tier) => tier.totalUsd)),
    ...addOns.map((a) => a.priceUsd).filter((v): v is number => typeof v === "number"),
    // THE RATE CARD IS CATALOGUE TOO, and leaving it out made this guard wrong
    // rather than strict. The $100 regular session and the $150 rooftop hour
    // are published on the celebration pages and read from flyingDressRates.ts,
    // but an article quoting either was failing as an invented figure. $199
    // only passed because it happens to be a package price as well.
    ...Object.values(rates).map((r) => r.amountUsd),
  ]);

  /** Competitor figures researched on 2026-10-25, each supported by a source on the article. */
  const RESEARCHED_MARKET_PRICES = new Map<number, string>([
    [85, "Tripadvisor: pyramid photo sessions without a flying dress, listed from about $85"],
    [180, "Tripadvisor: one-hour private flying-dress session, listed from $180"],
    [189, "Tripadvisor: four-hour private flying-dress session, listed from $189"],
    [450, "Arabian Moments: rooftop flying-dress sessions advertised from $450"],
    [500, "Tinggly: pyramids rooftop flying-dress package listed at $500"],
  ]);

  for (const story of flyingDressStories) {
    const prose = [
      story.title,
      story.excerpt,
      story.metaDescription,
      ...story.sections.flatMap((s) => [s.heading, ...s.body, ...(s.list ?? [])]),
      ...story.faqs.flatMap((f) => [f.question, f.answer]),
    ].join(" ");

    for (const match of prose.matchAll(/\$(\d(?:[\d,]*\d)?)/g)) {
      const value = Number(match[1].replace(/,/g, ""));
      if (confirmedPrices.has(value)) continue;
      const market = RESEARCHED_MARKET_PRICES.get(value);
      ok(
        `story ${story.slug} states $${match[1]}, which is neither a price in the catalogue nor a ` +
          "researched market figure. If the catalogue changed, the article has to change with it.",
        market !== undefined
      );
      if (market === undefined) continue;
      ok(
        `story ${story.slug} quotes another operator's $${match[1]} (${market}) but is not a cited ` +
          "article with sources. A competitor's figure without the source that supports it is our " +
          "claim, not theirs.",
        story.basis === "cited" && (story.sources ?? []).length > 0
      );
    }
  }

  // -------------------------------------------------------------------------
  // REACHABLE AND CRAWLABLE. This is the fault pattern named in
  // scripts/audit-service-pages.mts: content that is owned, valid, and never
  // reaches the browser. A story nobody links to and no sitemap lists is a
  // file, not a page.
  //
  // Proven by removing the nav entry, and separately by removing the sitemap
  // mapping: red each time.
  // -------------------------------------------------------------------------
  // NOT the main nav, deliberately, and this is the interesting half.
  //
  // The obvious guard here was "the header links to /stories". It was written,
  // it passed, and the header was wrong: Chromium at the 72rem breakpoint
  // showed a seventh nav label squeezing the owner's wordmark to ZERO pixels,
  // and to 97px at 1280. The flex item that gives is the logo, so the bar
  // never overflows and nothing in any offline check can see it. That is the
  // narrow menu bar the owner already reported once, arriving by a new route.
  //
  // So the constraint is the item ceiling, and the section is reached from the
  // home page and the footer instead.
  //
  // Proven by adding a seventh nav entry: red.
  ok(
    `the main nav has ${nav.length} items; six is what fits at 72rem before the wordmark is squeezed (see NAV_MAX_ITEMS)`,
    nav.length <= NAV_MAX_ITEMS
  );

  // Reachable without typing the URL. Two routes in, because one of them is
  // the footer, which is where links go to be ignored.
  // Proven by removing the home page section: red.
  const homeSource = read("src/app/flying-dresses/page.tsx");
  ok(
    "the home page does not link to /stories — the footer would be the only way in",
    homeSource.includes('fdPath("/stories")')
  );

  const sitemapSource = read("src/app/flying-dresses/sitemap.xml/route.ts");
  ok(
    "the sitemap does not list /stories",
    sitemapSource.includes('path: "/stories"')
  );
  ok(
    "the sitemap does not map over the stories, so new articles would never be submitted. It must " +
      "map liveStories(), which is also what keeps a draft out of it.",
    sitemapSource.includes("liveStories().map")
  );

  const footerSource = read("src/app/flying-dresses/_components/Footer.tsx");
  ok("the footer has no Stories link", footerSource.includes('fdPath("/stories")'));
}

// ---------------------------------------------------------------------------
// THE PICTURE HAS TO BE OF THE THING.
//
// Three faults of one shape have now been found on this brand, all of them
// reported by the owner rather than by any check:
//
//   1. the dunes card showed hired quad bikes
//   2. the home page rail showed colour swatches for twelve photographed
//      dresses
//   3. the Fayoum card showed a traveller sitting in an ochre archway, and
//      the three photoshoot pages showed paint chips
//
// None of them is a crash, a broken link or a missing file. Every one renders
// a page that looks finished and sells the wrong thing. These guards are the
// structural half of that problem: they cannot tell you a photograph is good,
// only that a page is not showing a flat colour when a photograph exists, and
// not showing the archway on a panel about the lakes.
//
// Proven by reverting each one: red.
// ---------------------------------------------------------------------------
{
  // A swatch is the correct fallback for an unphotographed garment and the
  // wrong default for a photographed one. Every dress currently has a
  // photograph, so any page that maps the collection into a flat `dress.hex`
  // background WITHOUT consulting dressPhotos is showing paint chips.
  //
  // Proven by deleting the dressPhotos lookup from the experience page: red.
  const everyDressPhotographed = dresses.every((d) => Boolean(dressPhotos[d.id]));
  ok(
    "not every dress has a photograph any more — the swatch guard below assumes they all do",
    everyDressPhotographed
  );

  if (everyDressPhotographed) {
    const brandPages = execSync("find src/app/flying-dresses -name '*.tsx' -type f", {
      encoding: "utf8",
    })
      .trim()
      .split("\n")
      .filter(Boolean);

    for (const file of brandPages) {
      const source = read(file)
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/^\s*\/\/.*$/gm, "");
      // Only a file that actually paints a swatch from the collection.
      if (!/background:\s*dress\.hex/.test(source)) continue;
      ok(
        `${file} paints dress.hex as a tile background and never reads dressPhotos — twelve photographs exist and this page is showing colour rectangles`,
        source.includes("dressPhotos[")
      );
    }
  }

  // The Fayoum panels are about the lakes and the white dunes. The frame that
  // used to sit there was architecture, with no dress in it.
  //
  // Proven by pointing fayoumLake back at wandee-travel-fayoum.jpg: red.
  // `src` is nullable on an ImageSlot: an empty slot has none. Read it once,
  // and treat "no photograph at all" as its own failure rather than letting
  // an optional chain quietly satisfy both assertions.
  const fayoumSrc = location.fayoumLake.src ?? "";
  ok("the Fayoum slot has no photograph at all", fayoumSrc !== "");
  ok(
    "the Fayoum slot points at the Wandee archway again — that frame is a building, and the panel it illustrates sells a landscape with water in it",
    !fayoumSrc.includes("wandee-travel-fayoum")
  );
  ok(
    "the Fayoum slot no longer points at a Fayoum photograph",
    fayoumSrc.includes("fayoum")
  );

  // THE PHONE HERO.
  //
  // The film is 1440x960 and the phone hero box was 390x776, so object-fit:
  // cover threw away two thirds of every frame and upscaled the rest 3.6x.
  // The fix is a layout, not a bitrate: below 48rem the media becomes a
  // landscape band with the copy beneath it. If that media query is ever
  // removed the hero silently goes back to showing a third of the picture,
  // and nothing else in this repository would notice.
  //
  // IT USED TO PIN THE BAND TO EXACTLY 3/2, THE FILM'S OWN SHAPE. That was
  // the right band the day it was written and the wrong test: the owner then
  // asked for the film to dominate the phone screen, where the band was about
  // a quarter of it, and 4/3 buys a third more height for a 5.5% crop off
  // each side. The guard failed a change that moved in the direction it
  // exists to protect.
  //
  // So it checks the band is still landscape and still close to the film's
  // shape. 4/3 (1.333) is the floor: tighter than that and the crop starts
  // taking the subject rather than the sand beside it, and by 1:1 we are back
  // to throwing away a third of every frame.
  //
  // Proven by deleting the block from brand.css, and by setting the band to
  // 9/16: both red.
  {
    const css = read("src/app/flying-dresses/brand.css");
    const bandMatch = css.match(
      /@media\s*\(max-width:\s*47\.99rem\)\s*\{[\s\S]*?\.fd-hero-media\s*\{[\s\S]*?aspect-ratio:\s*(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/
    );
    const bandRatio = bandMatch ? Number(bandMatch[1]) / Number(bandMatch[2]) : 0;
    const phoneHero = bandRatio >= 4 / 3 - 0.001;
    ok(
      `brand.css no longer gives .fd-hero-media a landscape band of at least 4/3 below 48rem (found ${bandRatio || "none"}), ` +
        "so the phone hero is back to cropping the film",
      phoneHero
    );
  }
}

// ---------------------------------------------------------------------------
// THE PHOTO RIBBON.
//
// Two rows of the agency's own frames, moving in opposite directions, asked
// for directly: "photos animated slider with variety of photos moving".
//
// Three things about it can break silently, and all three were found by
// building it rather than by imagining it.
//
// Proven by breaking each: red.
// ---------------------------------------------------------------------------
{
  // The ribbon's whole claim is "every one ours". A frame with no file behind
  // it renders as a gap in a moving row, which is worse than a short row.
  // Proven by pointing one marquee entry at a missing file: red.
  for (const frame of [...marqueePlaces, ...marqueeColours]) {
    ok(
      `the photo ribbon references ${frame.src}, which is not in public/`,
      existsSync(`public${frame.src}`)
    );
    ok(`the photo ribbon frame ${frame.src} has no alt text`, frame.alt.trim().length > 0);
  }

  // Two rows of three photographs is not a wall of work, it is a gap with
  // pictures in it. The loop duplicates the strip, so a short row also makes
  // the repeat obvious within one screen width.
  // Proven by truncating marqueePlaces to two entries: red.
  ok(
    `the photo ribbon's first row has ${marqueePlaces.length} frames; under 6 the loop repeats inside one screen`,
    marqueePlaces.length >= 6
  );
  ok(
    `the photo ribbon's colour row has ${marqueeColours.length} frames but the collection has ${dresses.length}`,
    marqueeColours.length === dresses.length
  );

  const css = read("src/app/flying-dresses/brand.css");

  // THE ONE THAT MATTERS.
  //
  // The global reduced-motion block sets animation-duration: 1ms and
  // iteration-count: 1 on everything. For a fade that is correct: it lands on
  // its end state, which is the visible one. For an INFINITE MARQUEE it is
  // exactly wrong — the end state is translateX(-50%), so the blanket rule
  // does not stop the ribbon, it fast-forwards it and parks it half a strip
  // to the left with the first frames off the edge. A visitor who asked for
  // less motion would get fewer photographs.
  //
  // Verified in Chromium with reducedMotion: "reduce": animationName none,
  // transform none, first cell at x=0 inside its ribbon, overflow-x auto.
  //
  // Proven by deleting the rule: red.
  ok(
    "brand.css does not park .fd-ribbon-track under reduced motion — the blanket 1ms rule would fast-forward the marquee to translateX(-50%) and hide the first frames",
    /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*?\.fd-ribbon-track\s*\{[\s\S]*?transform:\s*none/.test(css)
  );

  // AN INLINE LINK WITH NO COLOUR IS BROWSER-DEFAULT BLUE.
  //
  // .fd-inline-link sized its tap target and set no colour, so every link in
  // running prose on this site rendered #0000EE, and purple once visited, on
  // a palette of ink, ivory, sand and one red. It was on the home page, under
  // the ribbon and on every source citation in the stories section.
  //
  // Proven by removing the colour declaration: red.
  //
  // THE FIRST VERSION OF THIS ASSERTION PASSED ON THE BROKEN CODE.
  // It was /\.fd-inline-link\s*\{[^}]*\bcolor:/ — and `text-decoration-color`
  // ENDS IN `color:` with a hyphen before it, which \b treats as a word
  // boundary. So the rule could lose its `color` declaration entirely and the
  // guard stayed green, which is the exact failure CLAUDE.md §4 is about and
  // the reason every assertion here gets broken on purpose before it counts.
  //
  // This one reads the declarations instead of grepping the block.
  {
    const body = css.match(/\.fd-inline-link\s*\{([^}]*)\}/)?.[1] ?? "";
    const declaresColour = body
      .split(";")
      .map((d) => d.trim())
      .some((d) => /^color\s*:/.test(d));
    ok(
      ".fd-inline-link declares no colour — prose links fall back to browser-default blue",
      declaresColour
    );
  }

  // And the ribbon has to actually be on the page.
  // Proven by removing the component from page.tsx: red.
  const homeSource = read("src/app/flying-dresses/page.tsx");
  ok("the home page no longer renders the photo ribbon", homeSource.includes("<PhotoRibbon"));
}

// ---------------------------------------------------------------------------
// EVERY DRESS IS REACHABLE THROUGH THE FILTERS, NOT JUST THROUGH "EVERYTHING".
//
// The wardrobe's colour families are a hand-written list of ids, chosen over a
// hue calculation so that nudging a swatch cannot silently re-sort the filter.
// The cost of that choice is that a new dress joins no family: Hot Pink
// shipped reachable only under "Everything", and under any of the five colour
// filters the collection quietly had twelve dresses again.
//
// Proven by removing "hot-pink" from the list: red.
// ---------------------------------------------------------------------------
{
  const wardrobeSource = read("src/app/flying-dresses/_components/Wardrobe.tsx");
  const families = wardrobeSource.slice(
    wardrobeSource.indexOf("const COLOUR_FAMILIES"),
    wardrobeSource.indexOf("type Filter")
  );
  const filed = new Map<string, number>();
  for (const id of families.matchAll(/"([a-z0-9-]+)"/g)) {
    const key = id[1]!;
    filed.set(key, (filed.get(key) ?? 0) + 1);
  }
  for (const dress of FLYING_DRESS_COLLECTION) {
    const count = filed.get(dress.id) ?? 0;
    ok(
      `${dress.name} is reachable under a colour filter, not only under "Everything"`,
      count > 0
    );
    ok(`${dress.name} is filed under exactly one colour family (found ${count})`, count <= 1);
  }
}

// ---------------------------------------------------------------------------
// THE STUDIO: DOES AN EDIT ACTUALLY REACH THE PAGE, AND DOES PUBLISHING THE
// SEED CHANGE ANYTHING?
//
// This brand just became editable in Sanity. Two things can go wrong, neither
// of them loudly:
//
//   1. The merge rules are subtly wrong — a `||` where `??` was needed turns a
//      real 0 into last week's value, an `arr()` that collapses [] onto the
//      fallback resurrects content an editor deliberately deleted.
//   2. The SEED is wrong. The first documents were generated from the content
//      files so that publishing them is a no-op. If that is not true, the day
//      the owner clicks Publish the live site changes in ways nobody intended.
//
// The fixture is the EXACT payload the live GROQ projection returned from the
// production dataset, captured verbatim rather than hand-written, so this
// tests the real contract and not a guess about it.
//
// Proven by changing one value in the fixture: red.
// ---------------------------------------------------------------------------
{
  const fixture = JSON.parse(read("scripts/fixtures/fd-settings-from-sanity.json")) as FdSettingsDoc;
  const merged = mergeSettings(fixture);

  // Publishing the seed must be invisible.
  ok(
    `settings seed would change the business name on publish: "${merged.brand.name}" vs "${brand.name}"`,
    merged.brand.name === brand.name
  );
  ok("settings seed would change the hero headline on publish", merged.brand.heroHeadline === brand.heroHeadline);
  ok("settings seed would change the hero support line on publish", merged.brand.heroSupport === brand.heroSupport);
  ok("settings seed would change the description on publish", merged.brand.description === brand.description);
  ok("settings seed would change the email on publish", merged.contact.email === contact.email);
  ok(
    `settings seed would change the WhatsApp number on publish: ${merged.contact.whatsappNumber} vs ${contact.whatsappNumber}`,
    merged.contact.whatsappNumber === contact.whatsappNumber
  );
  ok(
    `settings seed would change the menu on publish (${merged.nav.length} items vs ${nav.length})`,
    merged.nav.length === nav.length &&
      merged.nav.every((n, i) => n.label === nav[i]!.label && n.href === nav[i]!.href)
  );
  ok(
    "settings seed would change what every photoshoot includes on publish",
    merged.packageIncludes.length === packageIncludes.length &&
      merged.packageIncludes.every((inc, i) => inc.title === packageIncludes[i]!.title)
  );
  ok(
    "settings seed would publish a cancellation policy nobody has written",
    merged.cancellation.published === false
  );

  // ---------------------------------------------------------------------
  // THE PAYMENT NOTE MUST NOT DENY A CHECKOUT THAT EXISTS.
  //
  // This is asserted on `merged`, not on the content file, because `merged`
  // is what a visitor reads: the Studio holds a `paymentNote` field and a
  // value typed there REPLACES the repository's string outright (CLAUDE.md
  // section 3). Checking the content file alone would have passed happily
  // while the live site said the opposite.
  //
  // The sentence it is guarding against is a real one that shipped. Until
  // December 2026 this note read "No payment is taken on this website.
  // Nothing on these pages charges a card, and we will never ask you to type
  // card details into a form here", and it was rendered on five surfaces:
  // /packages, every /rentals page, two blocks of every /experiences page,
  // and the FAQ. It was true when written and false from the moment the
  // deposit checkout at app/flying-dresses/secure/[type]/[slug] was given
  // PayPal credentials — a change made in a dashboard, by one person, with
  // nothing in the repository that would have noticed.
  //
  // So the guard is a PAIRING, like the reel and route guards: if the
  // checkout route exists, the note may not claim that payments do not
  // happen. The first assertion is what stops this becoming a check that
  // passes because the thing it guards has quietly been deleted.
  //
  // Proven by restoring the old sentence to the fixture (red on three of the
  // denials), by blanking the card-details clause (red), and by renaming the
  // checkout route (red on the first assertion).
  // ---------------------------------------------------------------------
  const fdCheckoutRoute = "src/app/flying-dresses/secure/[type]/[slug]/page.tsx";
  ok(
    `${fdCheckoutRoute} is gone, so the payment-note guard below is checking nothing`,
    existsSync(fdCheckoutRoute)
  );
  const denials: [RegExp, string][] = [
    [/\bno payment is taken\b/i, "no payment is taken"],
    [/\bnothing (?:on these pages|here) charges a card\b/i, "nothing here charges a card"],
    [/\bthere is no checkout\b/i, "there is no checkout"],
    [/\bwe do not take payment\b/i, "we do not take payment"],
  ];
  for (const [pattern, label] of denials) {
    ok(
      `the published payment note says "${label}" while this domain has a deposit checkout: ` +
        `"${merged.payment.note}"`,
      !pattern.test(merged.payment.note)
    );
  }
  // And the half that is still true has to survive. Deleting the whole
  // sentence would pass every assertion above and lose the one reassurance
  // worth printing.
  ok(
    "the payment note no longer tells anyone where card details are typed, which is the part that " +
      "stayed true and is the reason the sentence exists",
    /card details are never typed/i.test(merged.payment.note) &&
      /paypal/i.test(merged.payment.note)
  );

  // THE FALLBACK. No document means the content file, unchanged.
  const empty = mergeSettings(null);
  ok("with no Studio document the settings do not fall back to the content file", empty.brand.name === brand.name);
  ok("with no Studio document the menu is lost", empty.nav.length === nav.length);
  ok("with no Studio document the packages are lost", mergePackages(null).length === packages.length);
  // AN EMPTY LIST IS NOT A CLEARED LIST, for documents.
  //
  // The three-case rule above is about a FIELD an editor emptied, which is a
  // real edit worth honouring. "No photoshoot documents exist" is a different
  // statement: it means nobody has created them yet, and a brand showing no
  // products at all is not a state worth rendering faithfully.
  //
  // The first version of this section only tested null, so a merge that
  // treated [] as "the business has no photoshoots" passed. Found by breaking
  // the guard and watching it stay green.
  ok(
    "an empty Studio list empties the site — a brand with no photoshoots is not an edit, it is an unfinished migration",
    mergePackages([]).length === packages.length
  );
  // A PARTIAL STUDIO LIST IS THE STATE PRODUCTION IS ACTUALLY IN, and nothing
  // above tested it. The two guards before this one cover null and [], the two
  // states where the merge falls back wholesale. Real life is neither: on 3
  // November 2026 Sanity held four photoshoot documents and the content file
  // held five, and because the merge mapped over the DOCUMENTS, the fifth did
  // not merely drop out of the listing. fdPackageBySlug() reads the same list,
  // so /experiences/white-desert returned a hard 404 in production, for a $500
  // product, with two published articles linking to it.
  //
  // Proven by reverting the concat in mergePackages: red, naming the slug.
  {
    const partial = packages
      .filter((pkg) => pkg.slug !== packages[packages.length - 1]!.slug)
      .map((pkg) => ({ slug: pkg.slug, name: pkg.name }) as Parameters<typeof mergePackages>[0] extends
        | (infer T)[]
        | null
        ? T
        : never);
    const merged = mergePackages(partial);
    for (const pkg of packages) {
      ok(
        `"${pkg.slug}" exists in the content file but vanishes when Studio has documents for the ` +
          `others. It is not just missing from the listing: fdPackageBySlug reads this same list, ` +
          `so its page 404s`,
        merged.some((m) => m.slug === pkg.slug)
      );
    }
  }

  // EVERY FIELD OF THE TYPE SURVIVES THE MERGE.
  //
  // This is the guard that would have caught the two that were lost, and the
  // reason it is written by key rather than by name: `partyPricing` and
  // `tourItinerary` were simply absent from the object mergePackages builds,
  // and because both are OPTIONAL on FlyingDressPackage, the object still
  // satisfied `satisfies FlyingDressPackage` and tsc passed. An optional field
  // added to the type and the content file, and forgotten here, is invisible
  // to the compiler and to every other check in this file.
  //
  // What it cost: the owner's nine-hour Fayoum excursion and the Red Sea
  // yacht's activities had never rendered on production at all, and the
  // two-day trip's $500/$800 party tiers would have fallen back to "from $400
  // per person" the moment somebody created its Studio document — a published
  // price lower than one traveller pays.
  //
  // Proven by deleting `partyPricing: l?.partyPricing` (red) and
  // `tourItinerary: l?.tourItinerary` (red) from mergePackages.
  for (const pkg of packages) {
    const doc = { slug: pkg.slug, name: pkg.name } as NonNullable<
      Parameters<typeof mergePackages>[0]
    >[number];
    const merged = mergePackages([doc]).find((m) => m.slug === pkg.slug);
    ok(`mergePackages lost "${pkg.slug}" entirely`, merged !== undefined);
    if (!merged) continue;
    for (const key of Object.keys(pkg) as (keyof typeof pkg)[]) {
      if (pkg[key] === undefined) continue;
      ok(
        `mergePackages does not carry "${String(key)}", so "${pkg.slug}" renders in production ` +
          `without it. Optional fields are invisible to \`satisfies\`, so the compiler will not ` +
          `tell you: add it to the object mergePackages builds`,
        merged[key] !== undefined
      );
    }
  }

  ok("an empty Studio list empties the extras", mergeAddOns([]).length === addOns.length);
  ok("an empty Studio list empties the hire services", mergeRentals([]).length === rentalServices.length);
  ok("with no Studio document the extras are lost", mergeAddOns(null).length === addOns.length);
  ok("with no Studio document the hire services are lost", mergeRentals(null).length === rentalServices.length);

  // THE THREE-CASE ARRAY RULE, which is the one every CMS integration in this
  // repository gets wrong eventually. An editor who empties a list means it.
  // Proven by changing `arr()` to treat [] as missing: red.
  const cleared = mergeSettings({ ...fixture, nav: [], socials: [] });
  ok(
    "emptying the menu in the Studio silently restores the one in the content file — a deliberate edit being overruled",
    cleared.nav.length === 0
  );

  // And null means "Studio never set this", which is not the same thing.
  const unset = mergeSettings({ ...fixture, nav: null });
  ok(
    "a menu the Studio never set should fall back to the content file, not render empty",
    unset.nav.length === nav.length
  );

  // A PRICE OF ZERO IS A PRICE. `??` not `||`: the bug this catches is a
  // genuine edit to 0 being read as "unset" and silently showing the old
  // figure, which is the worst possible failure for a number on a price page.
  // Proven by changing `??` to `||` in mergeAddOns: red.
  const zeroPriced = mergeAddOns([
    {
      addOnId: "light-makeup",
      label: "Light makeup",
      priceUsd: 0,
      priceIsFrom: false,
      homeNote: "x",
      detail: "y",
      order: 10,
    },
  ]);
  ok(
    "an extra priced at 0 in the Studio comes back as something else — a real edit being overruled by a falsy check",
    zeroPriced[0]?.priceUsd === 0
  );
}

// ---------------------------------------------------------------------------
// NO PAGE MAY INTERPOLATE A PACKAGE PRICE DIRECTLY.
//
// `priceUsd` became nullable when the Red Sea yacht arrived: a product the
// October 2026 brief confirms, with a price it deliberately does not. Eleven
// render sites were writing `${pkg.priceUsd}` straight into the markup, and
// every one of them would have printed the string "$null" — no crash, no
// build error, just a price-shaped lie on the page a customer reads to decide
// whether to spend money.
//
// So there is one function, packagePriceLabel(), and this fails if any page
// goes back to the raw field.
//
// Proven by restoring `${pkg.priceUsd}` on the packages page: red.
// ---------------------------------------------------------------------------
{
  const pageFiles = execSync("find src/app/flying-dresses -name '*.tsx' -type f", {
    encoding: "utf8",
  })
    .trim()
    .split("\n")
    .filter(Boolean);

  for (const file of pageFiles) {
    const source = read(file)
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");
    // `$` immediately before an interpolation of a package price.
    const raw = source.match(/\$\{?\s*(pkg|p|other)\.priceUsd\s*\}?/g) ?? [];
    ok(
      `${file} writes a package price straight into the page (${raw[0] ?? ""}) — a shoot with no price renders "$null". Use packagePriceLabel().`,
      raw.length === 0
    );
  }

  // And the helper has to actually handle it.
  ok(
    "packagePriceLabel() renders a null price as a figure rather than a request",
    packagePriceLabel({ priceUsd: null }) === "Price on request"
  );
  ok(
    "packagePriceLabel() mangles a real price",
    packagePriceLabel({ priceUsd: 199 }) === "$199"
  );
}

// ---------------------------------------------------------------------------
// A photograph in the Studio has to reach the page, and publishing a garment
// must not take a photograph away.
//
// All three assertions below come from one incident. The wardrobe was seeded
// into Sanity, and the merge built its photo map ONLY from documents carrying
// an image — falling back to the local photographs just when there were no
// documents at all. Seventeen garments were published, none with an image, so
// the map went from twelve photographs to zero in a single publish. It did no
// visible damage only because the component was importing the local module
// directly, which was itself the second bug: the Studio's photo field was
// decorative, and an owner uploading a dress photograph would have seen
// nothing change. Fixing either one alone would have broken the page.
// ---------------------------------------------------------------------------
{
  const outfitDocs = [...FLYING_DRESS_COLLECTION, ...MENS_OUTFITS].map((o, i) => ({
    outfitId: o.id,
    name: o.name,
    category: o.category,
    photoUrl: null,
    alt: null,
    hex: o.category === "mens-outfit" ? null : (o.hex ?? null),
    shoot: null,
    order: (i + 1) * 10,
  }));

  // The state the live dataset is actually in: every garment published, none
  // of them photographed in the CMS yet.
  const seeded = mergeWardrobe(outfitDocs);
  ok(
    `publishing the wardrobe keeps every local photograph (${Object.keys(seeded.photos).length} of ${Object.keys(dressPhotos).length})`,
    Object.keys(seeded.photos).sort().join(",") === Object.keys(dressPhotos).sort().join(","),
  );

  // One upload must not cost the others. This is the shape of the bug that
  // the all-or-nothing fallback would have produced on the owner's first edit.
  const oneUploaded = mergeWardrobe(
    outfitDocs.map((d) =>
      d.outfitId === "cherry"
        ? { ...d, photoUrl: "https://cdn.sanity.io/images/x/y/new-cherry.jpg", alt: "A new Cherry frame" }
        : d,
    ),
  );
  ok(
    `photographing one dress in the Studio leaves the other ${FLYING_DRESS_COLLECTION.length - 1} photographed`,
    Object.keys(oneUploaded.photos).length === Object.keys(dressPhotos).length,
  );
  ok(
    "and the uploaded photograph is the one used",
    oneUploaded.photos.cherry?.src === "https://cdn.sanity.io/images/x/y/new-cherry.jpg",
  );
  // A GARMENT NOBODY HAS PHOTOGRAPHED MUST STAY ABSENT, not render blank.
  //
  // This used to point at "saeedy-gawn-1" as the example, which worked for as
  // long as that gawn had no photograph and broke the day it got one. All
  // seventeen garments are photographed now, so there is no real id left to
  // make the point with — and picking the next unphotographed one would just
  // arm the same trap for whoever fills it.
  //
  // So it asks the merge directly, with an id that is not in the wardrobe and
  // never will be. That is the behaviour the assertion was always about.
  const ghost = mergeWardrobe([
    ...outfitDocs,
    {
      outfitId: "not-a-real-garment",
      name: "Not A Real Garment",
      category: "mens-outfit" as const,
      photoUrl: null,
      alt: null,
      hex: null,
      shoot: null,
      order: 9990,
    },
  ]);
  ok(
    "a garment with no photograph anywhere stays absent rather than blank",
    ghost.photos["not-a-real-garment"] === undefined,
  );

  // The component must take the photographs as data. Importing the module's
  // VALUE here is what made the CMS field decorative; importing its TYPE is
  // fine and is what the props are declared with.
  const wardrobeSource = readFileSync("src/app/flying-dresses/_components/Wardrobe.tsx", "utf8");
  const valueImport = /import\s+\{[^}]*\bdressPhotos\b[^}]*\}\s+from\s+"\.\.\/_lib\/dressPhotos"/.test(
    wardrobeSource,
  );
  ok(
    "the wardrobe component takes photographs as a prop rather than importing them",
    !valueImport && /photos:\s*Record<string,\s*DressPhoto>/.test(wardrobeSource),
  );

  // And every page that renders it has to hand them over, or the grid shows
  // nothing at all.
  for (const page of [
    "src/app/flying-dresses/wardrobe/page.tsx",
    "src/app/flying-dresses/rentals/[slug]/page.tsx",
  ]) {
    const source = readFileSync(page, "utf8");
    const renders = /<Wardrobe\b/.test(source);
    ok(
      `${page} passes photos into <Wardrobe>`,
      !renders || /<Wardrobe[^>]*photos=\{photos\}/.test(source),
    );
  }

  // The page must not tell a customer there are no photographs while showing
  // some. Counted from the data, never asserted in prose.
  // COMMENTS STRIPPED, because this guard tripped on the note explaining why
  // the sentence was deleted. The page now carries a paragraph about having
  // once said "the photography for this page has not been shot yet", and a
  // guard that reads prose cannot tell that from the page saying it.
  const wardrobePage = readFileSync("src/app/flying-dresses/wardrobe/page.tsx", "utf8")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, " ")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/(^|[^:])\/\/[^\n]*/g, "$1 ");
  const claimsNoPhotography = /the photography for this page has not been shot yet/.test(wardrobePage);
  ok(
    "the wardrobe page does not claim it has no photographs unless it has none",
    !claimsNoPhotography || /photographed\.length > 0/.test(wardrobePage),
  );
}

// ---------------------------------------------------------------------------
// A PRICED PRODUCT MUST NOT STILL SAY ITS PRICE IS UNPUBLISHED.
//
// The Red Sea yacht shipped as "price on request" and was priced at $399 per
// person by the owner later. The number lives in one field; the sentences that
// said there was no number lived in three others — the meta description, the
// cost FAQ and the confirm list. Changing the field alone would have left the
// page quoting $399 beside copy telling the reader to ask, which is the same
// class of mistake as the wardrobe's "not photographed yet" caption.
// ---------------------------------------------------------------------------
const NO_PRICE_PHRASES = ["price on request", "priced on request", "quoted rather than listed"];
for (const pkg of packages) {
  if (pkg.priceUsd === null) continue;
  const copy = [
    pkg.metaDescription ?? "",
    pkg.intro,
    ...pkg.faqs.flatMap((f) => [f.question, f.answer]),
  ]
    .join(" ")
    .toLowerCase();
  for (const phrase of NO_PRICE_PHRASES) {
    ok(
      `package "${pkg.slug}" costs $${pkg.priceUsd} but its own copy still says "${phrase}"`,
      !copy.includes(phrase)
    );
  }
}

// ---------------------------------------------------------------------------
// A PHONE NUMBER WITH NO COUNTRY CODE CANNOT BE RUNG OR FOUND ON WHATSAPP.
//
// Enquiries were arriving as bare Egyptian numbers ("01285343630"), which the
// desk cannot dial from outside Egypt and WhatsApp cannot resolve at all. The
// field stays optional; what is required is that a number which IS given
// carries its country code.
//
// THIS GUARD USED TO WATCH A REGULAR EXPRESSION IN THIS FORM, and it went red
// the moment that regex was deleted — correctly, and worth recording. The
// hint plus a pattern test has been replaced by a dropdown that cannot be
// skipped and by src/lib/booking/phone.ts, which is now the one authority on
// what a usable number is for both brands. So the assertion moved with the
// mechanism: the form must render the shared field and must carry that
// field's verdict into its own error state. A form that renders PhoneField
// but drops the verdict would submit an unusable number as no number at all,
// which is worse than the bug this all started with, so both halves are
// checked.
// ---------------------------------------------------------------------------
{
  const form = read("src/app/flying-dresses/_components/EnquiryForm.tsx");
  ok(
    "the enquiry form no longer renders the shared country-code field",
    /<PhoneField/.test(form)
  );
  ok(
    "the enquiry form takes the phone field's verdict but never acts on it, so an " +
      "unusable number would submit as no number at all",
    /setPhoneProblem/.test(form) && /next\.phone\s*=\s*phoneProblem/.test(form)
  );
  ok(
    "the phone field stopped being optional, which costs more enquiries than it saves",
    /label="Phone or WhatsApp"[\s\S]{0,400}?Optional/.test(form)
  );
}

// ---------------------------------------------------------------------------
// AN ENQUIRY IS NEVER LOST TO A SENDER THE PROVIDER REFUSES.
//
// Resend rejects any From on a domain it has not verified, so while
// flyingdressesegypt.com is unverified every enquiry failed and the visitor
// was sent to WhatsApp. The desk copy now retries from the platform's verified
// sender. The customer's receipt deliberately does NOT, because writing to a
// customer from the other brand's domain is worse than sending no receipt.
// ---------------------------------------------------------------------------
{
  const route = read("src/app/api/flying-dresses-enquiry/route.ts");
  ok(
    "the enquiry route does not retry the desk copy when the brand sender is refused",
    /sentFromFallbackSender/.test(route) && /let result = await sendEmail/.test(route)
  );
  ok(
    "the customer receipt is not skipped when only the fallback sender worked, so it would come from the wrong brand",
    /if \(sentFromFallbackSender\)[\s\S]{0,260}?return NextResponse\.json\(\{ ok: true \}\)/.test(route)
  );
}

// ---------------------------------------------------------------------------
// ON A PHONE THE COPY COMES FIRST AND THE HEADER STANDS CLEAR.
//
// Asked for directly, after the owner saw the film's darker frames sitting
// behind the header pill. Two things make it true and both are easy to undo
// by accident: the flex order that puts .fd-hero-body ahead of the media in
// the visual order, and the ABSENCE of the negative margin that used to pull
// the band up under the floating header. Put that margin back and the film
// slides under the bar again, which is exactly what was being complained
// about. Measured at 390px: the header ends at 70px and the copy begins at
// about 90.
// ---------------------------------------------------------------------------
{
  const css = read("src/app/flying-dresses/brand.css");
  // There are several media queries at this width; pick the one that actually
  // holds the hero, and stop at the next @media so a later rule cannot satisfy
  // these assertions from outside the block.
  const phoneBlock = (
    css.split(/@media\s*\(max-width:\s*47\.99rem\)\s*\{/).slice(1).find((chunk) =>
      chunk.includes(".fd-hero-media")
    ) ?? ""
  ).split("@media")[0];
  ok(
    "the phone hero block is missing entirely",
    phoneBlock.includes(".fd-hero-media")
  );
  ok(
    "the phone hero no longer puts the copy before the film",
    /\.fd-hero-body\s*\{[^}]*order:\s*1/.test(phoneBlock) &&
      /\.fd-hero-media\s*\{[^}]*order:\s*2/.test(phoneBlock)
  );
  ok(
    "the phone hero pulls the film back under the floating header with a negative margin",
    !/\.fd-hero-media\s*\{[^}]*margin-top:\s*-/.test(phoneBlock)
  );
}

// ---------------------------------------------------------------------------
// THE HERO ASKS THE BROWSER ABOUT THE CODEC THE FILE ACTUALLY IS.
//
// This guard exists because the component asked the wrong question for a
// while. It called canPlayType with 'avc1.42E01E' — Baseline, level 3.0 —
// and then set .src to a file that is High 4.0. A decoder that does Baseline
// but not High 4.0 answered yes, was handed a stream it could not decode, and
// had nowhere to go: the source is assigned directly rather than offered as
// <source> children, so there was no second candidate and no error handler.
// The result is a hero that shows its poster forever on some devices and
// plays perfectly on every device available to test it on.
//
// So the codec string is not hardcoded in this check either. It is read out
// of each file's own avcC box, which is where the profile and level actually
// live, and the component must contain that exact string. Re-encode the hero
// at a different profile and this goes red until the query is updated with
// it.
//
// PROVEN by putting 'avc1.42E01E' back in HeroVideo.tsx: red on both files.
// Proven again by deleting the error listener: red. Then restored.
// ---------------------------------------------------------------------------
{
  const componentRaw = read("src/app/flying-dresses/_components/HeroVideo.tsx");
  // COMMENTS STRIPPED FIRST, and that is not a detail. The first version of
  // this guard passed on the broken component, because the prose above the
  // fix names both codec strings to explain them — so `includes(codec)`
  // matched the explanation while the code underneath still asked for
  // Baseline. CLAUDE.md §4 lists that exact failure mode, and this is the
  // fourth time it has happened in this repository. Only live code counts.
  const component = componentRaw
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/(^|[^:])\/\/[^\n]*/g, "$1 ");

  // ISO/IEC 14496-15: the AVCDecoderConfigurationRecord that follows the
  // 'avcC' box tag is configurationVersion, AVCProfileIndication,
  // profile_compatibility, AVCLevelIndication — the three bytes after the
  // version are exactly the three the codecs= parameter spells in hex.
  const codecOf = (file: string): string | null => {
    const bytes = readFileSync(file);
    const at = bytes.indexOf("avcC", 0, "latin1");
    if (at < 0) return null;
    const hex = [...bytes.subarray(at + 5, at + 8)]
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    return `avc1.${hex}`;
  };

  for (const [label, file] of [
    ["the full master", "public/brand/flying-dresses/hero.mp4"],
    ["the phone cut", "public/brand/flying-dresses/hero-small.mp4"],
  ] as const) {
    const codec = existsSync(file) ? codecOf(file) : null;
    ok(`${label} (${file}) is missing or carries no readable avcC box`, codec !== null);
    if (codec) {
      ok(
        `HeroVideo asks the browser about a codec ${label} is not — the file is ${codec}, ` +
          "and no canPlayType call in the component asks about it, so a decoder that refuses " +
          "this profile can be handed it anyway",
        new RegExp(`codecs=\\s*\\\\?["']${codec.replace(".", "\\.")}`).test(component)
      );
    }
  }

  ok(
    "HeroVideo has no error listener, so a source the browser accepts and then fails to " +
      "decode leaves the poster up with no second candidate",
    /addEventListener\(\s*"error"/.test(component)
  );
  ok(
    "HeroVideo no longer falls back to a second source on failure",
    /const\s+queue\s*=/.test(component) && /index\s*\+=\s*1/.test(component)
  );
}

// ---------------------------------------------------------------------------
// THE URGENT ROUTE DIALS THE LIVE NUMBER, NOT A COPY OF IT.
//
// Asked for directly: urgent and last minute enquiries should ring the line
// rather than queue behind the form. The number is the brand's existing one,
// so nothing new was invented; what is new is that one surface puts the call
// ahead of the form.
//
// The guard is about WHICH number it dials. The phone is editable in the
// Studio, and once that document exists Sanity replaces the content file
// wholesale (CLAUDE.md §3). A display string or a tel: href frozen into the
// component would keep dialling a retired number on the one route meant for
// people who cannot afford a second try, and every page would still look
// right. So the component must take the number as a prop and the content
// block must not carry a bare one for it to reach for.
//
// It also must not grow a promise. The owner has stated no opening hours and
// no answering time, and an urgent card is exactly where an invented "we
// always pick up" would be most tempting and most costly.
//
// PROVEN by hardcoding contact.phones[0] inside UrgentCall (red), by dropping
// the phone prop from the enquire page (red), and by adding "24/7" to the
// blurb (red). Then restored.
// ---------------------------------------------------------------------------
{
  const component = read("src/app/flying-dresses/_components/UrgentCall.tsx");
  const code = component
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/(^|[^:])\/\/[^\n]*/g, "$1 ");

  ok(
    "UrgentCall does not take the number as a prop, so it cannot follow a Studio change",
    /phone\s*:\s*\{[^}]*tel/.test(code) && /phone\.tel/.test(code)
  );
  ok(
    "UrgentCall reaches for a number of its own instead of the one it is given",
    !/contact\.phones/.test(code) && !/urgentCall\.(display|tel)\b/.test(code)
  );
  ok(
    "the urgent card is a real tel: link, so it dials without JavaScript",
    /href=\{`tel:\$\{phone\.tel\}`\}/.test(code)
  );

  const page = read("src/app/flying-dresses/enquire/page.tsx");
  ok(
    "the enquire page no longer shows the urgent call route",
    /<UrgentCall/.test(page)
  );
  ok(
    "the enquire page shows the urgent route but not with the live settings number",
    /<UrgentCall\s+phone=\{urgentPhone\}/.test(page) &&
      /contact\.phones\.find\(/.test(page)
  );

  // A failed enquiry is the moment a phone number matters most, and WhatsApp
  // was the only way out of that state. WhatsApp needs an installed, signed-in
  // app; tel: needs neither.
  const form = read("src/app/flying-dresses/_components/EnquiryForm.tsx");
  ok(
    "the enquiry form's failure state offers no phone number, only WhatsApp",
    /tel:\$\{contactPhone\.tel\}/.test(form)
  );

  // No promise anybody has to keep.
  const PROMISES = [
    "24/7",
    "24 hours",
    "always available",
    "always answer",
    "we always pick up",
    "instant reply",
    "immediately",
    "any time of day",
    "round the clock",
  ];
  const copy = [urgentCall.eyebrow, urgentCall.heading, urgentCall.blurb, urgentCall.shortLabel]
    .join(" ")
    .toLowerCase();
  for (const phrase of PROMISES) {
    ok(
      `the urgent call copy promises "${phrase}", which the owner has not stated`,
      !copy.includes(phrase)
    );
  }
}

// ---------------------------------------------------------------------------
// A PACKAGE WITH NOTHING BEHIND IT MUST NOT SAY "RIGHT NOW".
//
// BookingRail has two ways of saying there is no deposit button, and they
// mean opposite things to somebody deciding whether to wait or to write:
//
//   "Online deposits are not open for this date right now"  -> come back
//   "This one is quoted rather than listed"                 -> ask us
//
// It chose between them on `pkg.priceUsd === null`, which was never the real
// question. That was a stand-in for "has no Egypt Eye product behind it",
// true of the Red Sea yacht only while the yacht had no figure. The owner
// gave it $399, the stand-in flipped, and the live page started telling
// customers that deposits on a shoot with no product behind it were shut
// "right now", for a date. Nobody had changed BookingRail.
//
// So this asserts the condition reads the product, never the price. The
// wording is checked too, because the bug was invisible in the diff that
// caused it: nothing in BookingRail changed at all.
//
// PROVEN by restoring `pkg.priceUsd === null`: red. Proven again by swapping
// the two sentences: red. Then restored.
// ---------------------------------------------------------------------------
{
  const rail = read("src/app/flying-dresses/_components/BookingRail.tsx");
  const code = rail
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, " ")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/(^|[^:])\/\/[^\n]*/g, "$1 ");

  ok(
    "BookingRail decides its no-deposit wording from the package's own price again — " +
      "a package that gains a price but still has no Egypt Eye product behind it will " +
      "tell customers to wait for a button that does not exist",
    !/pkg\.priceUsd\s*===\s*null\s*\n?\s*\?/.test(code)
  );
  ok(
    "BookingRail no longer chooses its no-deposit wording from whether a product exists",
    /\{!product\s*\n?\s*\?/.test(code)
  );
  // And the two sentences must stay the right way round.
  const quoted = code.indexOf("quoted rather than listed");
  const rightNow = code.indexOf("not open for this date right now");
  ok(
    "the no-deposit sentences are the wrong way round: no product must read " +
      "\"quoted rather than listed\", not \"right now\"",
    quoted !== -1 && rightNow !== -1 && quoted < rightNow
  );
}

// ---------------------------------------------------------------------------
// THE ACCESSORIES ARE SHOWN, NOT SOLD, AND NOT RENAMED.
//
// The owner photographed each piece and had it composited onto generated
// models, and states the pieces render identically to the wardrobe and that
// delivering the exact piece shown is theirs. That is their call and it is
// recorded in flyingDressAccessories.ts. What this guards is everything that is
// NOT theirs to assert later by accident:
//
//  1. Every frame must resolve to a file. A gallery of missing images is the
//     one failure that makes the collection look smaller than it is.
//  2. No piece may carry a price. The three hire services carry none by
//     design, and a figure here would be the first.
//  3. The references must stay references. The source names nothing — the
//     filenames are generative titles repeated across categories — so a
//     product name appearing here would be invented, which is CLAUDE.md §7.
//  4. The note saying what is generated must survive, and must still say it.
//     It is one string so it cannot drift between pages; a guard is what
//     stops it being quietly emptied.
//
// PROVEN by pointing a frame at a missing file, by adding priceUsd to an
// item, by renaming a ref to a product name, and by blanking the note. All
// red, then restored.
// ---------------------------------------------------------------------------
{
  const lookbook = read("src/content/flyingDressAccessories.ts");
  const lookbookComponent = read("src/app/flying-dresses/_components/AccessoryLookbook.tsx");

  ok(
    "the accessory lookbook is empty, so the collection page shows nothing",
    accessoryItems.length > 0 && accessoryCategories.length > 0
  );

  for (const item of accessoryItems) {
    const file = `public${item.src}`;
    ok(`accessory "${item.ref}" points at ${item.src}, which is not in public/`, existsSync(file));
    ok(
      `accessory "${item.ref}" has no alt text, so the piece is invisible to a screen reader`,
      item.alt.trim().length > 10
    );
  }

  // THE REFERENCE SURVIVES ALONGSIDE THE NAME.
  //
  // The pieces have names now — the owner asked for them, and naming your own
  // stock is branding rather than an invented fact. The reference is not
  // thereby redundant: it is stable when a name is reconsidered, it is
  // unambiguous read out over a phone line, and it is what the desk matches
  // an enquiry against. A name quietly replacing it would leave the desk with
  // "the gold one" and nothing to match.
  for (const item of accessoryItems) {
    ok(
      `accessory reference "${item.ref}" is no longer a reference — keep it as <category> <number>, ` +
        "which is what the desk matches and what stays put when a name changes.",
      /^[A-Z][a-z]+ \d+$/.test(item.ref)
    );
  }

  // ---------------------------------------------------------------------
  // NAMED, DESCRIBED, AND SAID TO BE WORN SOMEWHERE.
  //
  // All three were asked for together and they fail separately. A piece with
  // a name and no `worn` is the failure that matters most: "a wide gold cuff"
  // tells a customer nothing about whether it will even be visible in the
  // dress they picked, and "on the upper arm, above the elbow" tells them
  // exactly that. It is also the field most likely to be skipped when a
  // fourteenth piece is added in a hurry.
  //
  // A name must not be a reference wearing a name's clothes, either. If
  // `name` is allowed to read "Headpiece 1" then the whole request has been
  // satisfied on paper and not at all on the page.
  //
  // PROVEN by blanking one `worn`, by blanking one `description`, by setting
  // a `name` to "Headpiece 1", and by giving two pieces the same name. All
  // red, then restored.
  // ---------------------------------------------------------------------
  for (const item of accessoryItems) {
    ok(
      `accessory "${item.ref}" has no name, so the collection is a row of coordinates`,
      item.name.trim().length > 2
    );
    ok(
      `accessory "${item.ref}" has a name that is really a reference ("${item.name}") — the point of ` +
        "the name is that it is a name",
      !/^[A-Z][a-z]+ \d+$/.test(item.name)
    );
    ok(
      `accessory "${item.ref}" has no description, so the page shows a photograph and a name`,
      item.description.trim().length > 15
    );
    ok(
      `accessory "${item.ref}" does not say where it is worn, which is the one thing a customer ` +
        "cannot work out from the photograph",
      item.worn.trim().length > 15
    );
  }
  ok(
    "two accessories share a name, so an enquiry naming one is ambiguous",
    new Set(accessoryItems.map((i) => i.name.toLowerCase())).size === accessoryItems.length
  );

  // ---------------------------------------------------------------------
  // A NAME IS NOT A PROVENANCE CLAIM, AND THE PAGE HAS TO SAY SO.
  //
  // Calling a collar "Nefertiti" is branding. Letting a visitor read it as a
  // statement that the piece is an antiquity, or a documented reproduction of
  // one, is CLAUDE.md §7 arriving by implication rather than by sentence —
  // and implication is how it actually arrives. NAMING_NOTE is the sentence
  // that closes it, and it is one string so it cannot drift between the
  // collection page and the enquiry form.
  //
  // PROVEN by emptying NAMING_NOTE, by removing the word "ours" from it, and
  // by deleting it from the lookbook component. All red, then restored.
  // ---------------------------------------------------------------------
  ok(
    "the naming note is missing or too short to say anything, so the pieces carry invented-looking " +
      "names with nothing explaining them",
    NAMING_NOTE.trim().length > 60
  );
  ok(
    "the naming note no longer says the names are the studio's own, which is the only thing that " +
      "stops a name reading as a claim about an antiquity",
    /\bours\b|\bour own\b|\bwe (?:call|refer)\b/i.test(NAMING_NOTE)
  );
  ok(
    "the naming note no longer disowns the antiquity reading it exists to disown",
    /antiquit|artefact|artifact|not because/i.test(NAMING_NOTE)
  );
  ok(
    "the lookbook prints the names without the note saying whose names they are. (Matched as a " +
      "rendered expression, not a substring: the first version of this passed on a component that " +
      "imported NAMING_NOTE and never put it on the page.)",
    /\{NAMING_NOTE\}/.test(lookbookComponent)
  );
  ok(
    "the lookbook shows a photograph and a name but never says where the piece is worn",
    /item\.worn/.test(lookbookComponent) && /item\.description/.test(lookbookComponent)
  );

  // No price, anywhere near them.
  ok(
    "the accessory lookbook has grown a price field — the hire services carry no price by design",
    !/price|usd|\$\d/i.test(lookbook.replace(/\/\*[\s\S]*?\*\//g, " "))
  );

  // The note that says what is generated.
  ok(
    "the lookbook note is missing or empty, so the pages show generated imagery with nothing saying so",
    LOOKBOOK_NOTE.trim().length > 40
  );
  ok(
    "the lookbook note no longer says which part is created digitally",
    /digital/i.test(LOOKBOOK_NOTE) && /photograph/i.test(LOOKBOOK_NOTE)
  );
  ok(
    "the lookbook renders the pieces without the note about how the frames were made",
    /\{LOOKBOOK_NOTE\}/.test(lookbookComponent)
  );

  // And the accessories page must actually render them.
  const rentalPage = read("src/app/flying-dresses/rentals/[slug]/page.tsx");
  ok(
    "the accessories page no longer renders the collection",
    /<AccessoryLookbook/.test(rentalPage)
  );
  // They must not leak into the booking picker, which is a paid selection.
  const accessoriesService = rentalServices.find((r) => r.slug === "accessories");
  ok(
    "the accessories service now carries outfits, which the Egypt Eye booking picker reads — that " +
      "offers a customer a choice inside a paid booking that has no price or availability behind it",
    accessoriesService !== undefined && accessoriesService.outfits.length === 0
  );
}

// ---------------------------------------------------------------------------
// A STYLED COMPOSITE SAYS SO, AND NEVER CALLS ITSELF AGENCY WORK.
//
// "styled" was added for frames where the product is really ours and really
// photographed but the model and the setting are generated. It exists so that
// this kind of image has somewhere honest to go: the alternative was filing it
// as "agency", which is the one promotion assets.ts says nobody may make
// quietly, and which the file itself would contradict — these carry C2PA
// provenance naming OpenAI.
//
// So the kind has to earn itself. A styled slot must carry a credit, and that
// credit must say which part is generated. Without it the kind is just a label
// in a file nobody reads, and the page shows a composite with nothing saying
// so.
//
// PROVEN by removing the credit from the dress-rental slot (red), and by
// changing its kind to "agency" (red, on the agency allow-list guard above).
// ---------------------------------------------------------------------------
for (const [name, slot] of Object.entries(allSlots)) {
  if (slot.kind !== "styled") continue;
  ok(
    `the styled slot "${name}" carries no credit, so a generated scene renders with nothing saying so`,
    typeof slot.credit === "string" && slot.credit.trim().length > 20
  );
  ok(
    `the styled slot "${name}" has a credit that never says which part is generated`,
    /generated|digitally|composite/i.test(slot.credit ?? "")
  );
  ok(
    `the styled slot "${name}" has no image, which is what kind:"empty" is for`,
    typeof slot.src === "string" && slot.src.length > 0
  );
}

// A GENERATED SCENE SAYS SO, AND MAY NEVER CLAIM A CLIENT.
//
// kind:"reference" was added in October 2026 for the commercial shoots page.
// The owner art-directs these from their own roof, their own view and their
// own wardrobe, and takes responsibility for delivering what they show. They
// are legitimate for illustrating a LOCATION to a brand planning a shoot that
// has not happened yet, in the way a render illustrates a building.
//
// What they must never be is a portfolio. The whole risk of this kind is that
// a generated scene is persuasive enough to read as proof of past work, and
// on a photography site that is the worst thing the code can say.
//
// So the kind earns itself the same way "styled" does: a credit, saying it is
// generated, on every one. And one rule "styled" does not need, because a
// product composite is not mistakable for a client session the way a whole
// generated scene is: the credit must also deny the client claim outright.
//
// PROVEN by removing the credit from creatorPortrait (red), by writing a
// credit that says only "art-directed in house" with no mention of generation
// (red), by dropping the "not a photograph" sentence (red), and by changing
// one slot's kind to "agency" (red, on the agency allow-list guard above).
for (const [name, slot] of Object.entries(allSlots)) {
  if (slot.kind !== "reference") continue;
  ok(
    `the reference slot "${name}" carries no credit, so a generated scene renders with nothing saying so`,
    typeof slot.credit === "string" && slot.credit.trim().length > 20
  );
  ok(
    `the reference slot "${name}" has a credit that never says the image is generated`,
    /generated/i.test(slot.credit ?? "")
  );
  ok(
    `the reference slot "${name}" does not deny being client work. A generated scene on a photography site reads as a past session unless its credit says otherwise`,
    /not a photograph|not a client|no client/i.test(slot.credit ?? "")
  );
  ok(
    `the reference slot "${name}" has no image, which is what kind:"empty" is for`,
    typeof slot.src === "string" && slot.src.length > 0
  );
  ok(
    `the reference slot "${name}" names a shoot, a customer or a date in its alt text, which is the caption a generated scene may never carry`,
    !/\bshoot\b|\bsession\b|client|October|September|wedding of/i.test(slot.alt)
  );
}

// AND THE CREDIT HAS TO REACH THE PAGE.
//
// The three assertions above check the DATA, and the first version of this
// stopped there — which was not enough: Scene took no credit prop at all, so
// the dress-rental frame rendered a generated scene with the note sitting
// unread in assets.ts. A credit nothing renders is a note to ourselves.
//
// PROVEN by removing the credit prop from Scene's usage on the rentals page
// (red) and by deleting the figcaption from Scene (red). Then restored.
{
  const scene = read("src/app/flying-dresses/_components/Scene.tsx");
  ok(
    "Scene accepts no credit, so a styled frame's provenance note never reaches the page",
    /credit\?:/.test(scene) && /figcaption/.test(scene)
  );
  const rentalsPage = read("src/app/flying-dresses/rentals/[slug]/page.tsx");
  ok(
    "the rentals page renders its art without routing the credit through visibleCredit(), so " +
      "the switch that decides whether a caption prints cannot reach it",
    /credit=\{visibleCredit\(art\)/.test(rentalsPage)
  );
}

// ---------------------------------------------------------------------------
// A COMPOSITE NEVER CLAIMS A CLIENT SHOOT.
//
// The wardrobe tells a customer "From the Aroouj shoot. The dress is the one
// you would wear." That is true of the twelve dresses, which were taken at
// real client shoots with real customers, and false of the five gawns, where
// the garment is real and photographed but the model and the background are
// generated. There was no shoot and the person is nobody.
//
// Without the styled flag those five would have inherited that sentence word
// for word, which is the quietest kind of fabrication: nothing looks wrong,
// and the site has invented a photo session and a client.
//
// PROVEN by dropping styled from a gawn entry (red), and by deleting the
// branch from Wardrobe so every photograph claims a shoot again (red).
// ---------------------------------------------------------------------------
{
  const gawnIds = MENS_OUTFITS.map((o) => o.id);
  for (const id of gawnIds) {
    const photo = dressPhotos[id];
    ok(
      `the gawn "${id}" has no photograph, so the wardrobe still shows it as a gap`,
      photo !== undefined
    );
    if (!photo) continue;
    ok(
      `the gawn "${id}" is not marked styled, so the wardrobe will tell a customer it came from a ` +
        "client shoot that never happened",
      photo.styled === true
    );
  }

  // The dresses are the other half of the same rule: they ARE client work and
  // must not be relabelled as composites.
  for (const dress of FLYING_DRESS_COLLECTION) {
    const photo = dressPhotos[dress.id];
    if (!photo) continue;
    ok(
      `the dress "${dress.id}" is marked styled, which would hide real client work behind a ` +
        "generated-imagery note",
      photo.styled !== true
    );
  }

  // And the component must still make the distinction.
  const wardrobe = read("src/app/flying-dresses/_components/Wardrobe.tsx");
  ok(
    "Wardrobe no longer branches on styled, so every photograph claims a shoot",
    /\.styled/.test(wardrobe) && /created digitally/.test(wardrobe)
  );
}

// ---------------------------------------------------------------------------
// NOTHING TELLS A CUSTOMER THE PHOTOGRAPHS DO NOT EXIST WHILE SHOWING THEM.
//
// Three times now. The wardrobe paragraph said "the photography has not been
// shot yet" after twelve photographs landed. The lightbox caption said the
// same in the same component. The wardrobe FAQ said it a third time, one
// scroll further down, and survived both fixes because nobody reads an FAQ
// array while fixing a paragraph.
//
// The paragraph and the caption are conditional now, which is the real fix.
// This is the backstop for the flat assertions: while every garment has a
// photograph, no customer-facing string on this page may say otherwise.
//
// PROVEN by restoring the old FAQ answer: red.
// ---------------------------------------------------------------------------
{
  const everyGarmentPhotographed = [...FLYING_DRESS_COLLECTION, ...MENS_OUTFITS].every(
    (o) => dressPhotos[o.id] !== undefined
  );
  const wardrobePage = read("src/app/flying-dresses/wardrobe/page.tsx");
  const copy = wardrobePage
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, " ")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/(^|[^:])\/\/[^\n]*/g, "$1 ");

  // EVERY SURFACE, NOT THE ONE I HAPPENED TO NOTICE.
  //
  // The FAQ was found by screenshotting the page, and the screenshot then
  // showed two more: a paragraph under the men's list saying "we have not
  // photographed the gawns", and the empty-slot caption calling them "the
  // site's biggest missing asset", both rendering directly beneath the five
  // photographs. Four copies of one claim, in three files.
  //
  // So the sweep is the files, not the file. A denial may only survive inside
  // a branch that the data can still reach.
  const DENIALS = [
    "has not been shot yet",
    "photography for this page has not",
    "not photographed the gawns",
    "names them rather than showing",
    "biggest missing asset",
    "Not on this page yet",
  ];
  const surfaces: [string, string][] = [
    ["the wardrobe page", copy],
    ["the men's wear content", read("src/content/flyingDresses.ts")],
    ["the image slots", read("src/app/flying-dresses/_lib/assets.ts")],
  ];
  for (const [where, text] of surfaces) {
    const body = text
      .replace(/\{\/\*[\s\S]*?\*\/\}/g, " ")
      .replace(/\/\*[\s\S]*?\*\//g, " ")
      .replace(/(^|[^:])\/\/[^\n]*/g, "$1 ");
    for (const phrase of DENIALS) {
      ok(
        `${where} still tells a customer "${phrase}" while every garment is photographed`,
        !everyGarmentPhotographed || !body.toLowerCase().includes(phrase.toLowerCase())
      );
    }
  }
}

// ---------------------------------------------------------------------------
// Report.
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// The wardrobe photographs.
//
// Each dress card used to render "photo coming soon" — on a page where the
// photograph IS the product, because a customer picks the dress by looking at
// it. The twelve colours now carry the owner's own wardrobe shoot, matched
// folder by folder and checked by eye against the swatch.
//
// The assertion that matters is the LAST one. Two dresses sharing a photograph
// means a colour was mapped to the wrong folder, and the symptom is a customer
// choosing Emerald and being handed Verdant on the day — a mistake nobody
// notices until somebody is standing on a rooftop in the wrong dress.
// ---------------------------------------------------------------------------
const dressPhotoRefs = FLYING_DRESS_COLLECTION.map((d) => {
  const img = d.image as { asset?: { _ref?: string } } | string | undefined;
  return typeof img === "string" ? img : img?.asset?._ref;
});

ok(
  "every dress in the collection carries a photograph",
  dressPhotoRefs.every((r) => typeof r === "string" && r.length > 0)
);
ok(
  "every dress photograph is a Sanity asset, so it is served resized rather than at full capture size",
  dressPhotoRefs.every((r) => typeof r === "string" && r.startsWith("image-"))
);
ok(
  "no two dresses share a photograph",
  new Set(dressPhotoRefs).size === dressPhotoRefs.length
);
// The five gawns have no photographs yet — the wardrobe shoot covered the
// dresses only. Their cards still say "photo coming soon", which is true.
ok(
  "the men's gawns are honestly unphotographed rather than borrowing a dress",
  MENS_OUTFITS.every((o) => !o.image)
);

// ---------------------------------------------------------------------------
// THE ENQUIRY FORM ASKS WHAT FIRST, AND EVERYTHING AFTER IT FOLLOWS.
//
// Four products shared one undivided form, and the form read as one product
// with a lot of caveats: somebody hiring a dress for an afternoon scrolled
// past a photoshoot location, a headcount and eleven priced photoshoot extras
// before reaching anything that applied to them, and could tick "full makeup"
// on a dress rental on the way past. The desk then unpicked it by hand.
//
// What is guarded is the SHAPE, not the wording:
//
//  1. There is a first question, with the four things we sell behind it.
//  2. The hire branches do not offer photoshoot extras. This is the one that
//     produced wrong enquiries rather than merely long ones.
//  3. Switching away from a branch forgets what was typed into it. A rooftop
//     left behind in a dress-rental enquiry is a question somebody has to
//     ring up and resolve.
//  4. `service` stays DERIVED from the answer. The payload, the route, the
//     email and the analytics all still read a rental slug or an empty
//     string, and a second piece of state saying the same thing as the first
//     is a second thing that can disagree with it.
//
// Matched against the file with comments stripped, for the reason CLAUDE.md
// §4 gives and this change has now hit five times: a guard that matches its
// own explanatory prose passes on the broken code.
//
// PROVEN by deleting the fieldset, by moving the extras out of the isShoot
// branch, by emptying chooseIntent's resets, and by storing `service` in
// useState beside `intent`. All red, then restored.
// ---------------------------------------------------------------------------
{
  const formSource = read("src/app/flying-dresses/_components/EnquiryForm.tsx");
  const formCode = formSource
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, " ")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/(^|[^:])\/\/[^\n]*/g, "$1 ");

  ok(
    "the enquiry form no longer asks what the visitor wants before asking for anything else",
    /fd-intent-grid/.test(formCode) && /name="intent"/.test(formCode)
  );
  for (const id of ["photoshoot", "dress-rental", "accessories", "mens-wear"] as const) {
    ok(
      `the enquiry form's first question does not offer "${id}", so one of the four things we sell ` +
        "is unreachable from the form",
      new RegExp(`id: "${id}"`).test(formCode)
    );
  }

  ok(
    "the enquiry form offers photoshoot extras on a hire, so somebody renting a dress can ask for " +
      "makeup on a session that does not exist",
    /isShoot \? \(\s*<div className="fd-field fd-field-full">[\s\S]{0,600}?addOns\.map/.test(formCode)
  );

  ok(
    "the enquiry form keeps a photoshoot location, occasion, headcount or extras after the visitor " +
      "switches to a hire, so the desk receives an answer to a question that was un-asked",
    /const chooseIntent/.test(formCode) &&
      /setPkg\(""\)/.test(formCode) &&
      /setExperience\(""\)/.test(formCode) &&
      /setExtras\(\[\]\)/.test(formCode)
  );

  ok(
    "the enquiry form stores the hire slug beside the intent instead of deriving it, so the two can " +
      "disagree and the payload stops matching what the visitor chose",
    /const service = isShoot \? "" : intent/.test(formCode) &&
      !/useState\(initialService\)/.test(formCode)
  );

  // -------------------------------------------------------------------
  // THE TWO WARDROBES ARE GATED ON THE EXTRA THAT PAYS FOR THEM.
  //
  // Accessories and men's attire are each a priced extra AND a collection to
  // choose from, and the flat form offered the collection to everybody. That
  // is how a form implies something is included: a visitor who picks a gawn
  // from a dropdown that was simply there has not been told it costs more,
  // and the first they hear of it is the quote.
  //
  // Now the extra is the gate on a shoot, and the intent is the gate on a
  // hire, where the collection IS the enquiry. Both are checked because they
  // are separate conditions in the source and either can be lost alone.
  // -------------------------------------------------------------------
  ok(
    "the accessory collection is offered without the extra that pays for it being ticked",
    /const showAccessories = isShoot \? extras\.includes\(ACCESSORIES_EXTRA\)/.test(formCode)
  );
  ok(
    "the gawn picker is offered without the extra that pays for it being ticked",
    /const showMens = isShoot \? extras\.includes\(MENS_EXTRA\)/.test(formCode)
  );
  // Scoped to toggleExtra's own body. Matched against the whole file this
  // passed on a form that had gutted it, because chooseIntent further up
  // makes the same two calls for a different reason — a guard satisfied by
  // the wrong function is a guard that checks nothing.
  const toggleBody = /const toggleExtra[\s\S]*?\n  \};/.exec(formCode)?.[0] ?? "";
  ok(
    "unticking an extra leaves the collection open and its choices in the payload, so the desk is " +
      "quoted for pieces the visitor took back",
    /setAccessories\(\[\]\)/.test(toggleBody) && /setMens\(""\)/.test(toggleBody)
  );

  // The gawn costs extra, and this sentence is where most visitors find out.
  ok(
    "the gawn picker never says the attire is charged on top of the shoot, so a visitor who picks " +
      "one from a dropdown has been told nothing about what it costs",
    /Charged on top of the shoot, not included in it/.test(formCode)
  );
  const mensAddOn = addOns.find((a) => a.id === "mens-attire");
  ok(
    "the men's attire extra no longer says it is charged on top of the shoot",
    mensAddOn !== undefined && /on top of the shoot/i.test(mensAddOn.detail)
  );

  // And the chosen pieces must be resolved server-side, like everything else.
  const enquiryRoute = read("src/app/api/flying-dresses-enquiry/route.ts");
  ok(
    "the enquiry route takes the accessory labels from the request instead of resolving them " +
      "against the collection, so a crafted payload puts a piece we do not own into an email the " +
      "desk reads as fact",
    /accessoryByRef\(/.test(enquiryRoute) && !/body\.accessories[\s\S]{0,80}?join/.test(enquiryRoute)
  );
}

// ---------------------------------------------------------------------------
// THE PRIVATE PYRAMIDS PHOTOSHOOT, AND THE NAME THAT WAS ABANDONED.
//
// This guard used to require the opposite of what it requires now, and the
// history is the reason it still exists.
//
// The brochure called this "Nine Pyramids Lounge, within the Giza pyramid
// area". A separate instruction said a Nine Pyramids rooftop "offers pyramid
// views, it is not inside the archaeological complex". In October the owner
// resolved it as the Nine Pyramids VIEW, inside the complex, and this block
// enforced that. In November they called it the Lounge again. Two
// contradictory descriptions of somewhere whose location carries real
// ticketing and permit implications.
//
// On 3 November the owner dropped both: "Private Pyramids photoshoot instead
// of all that". So the entry no longer names a vantage point and no longer
// says anything about the archaeological complex, and this guard no longer
// requires it to. What it requires instead is that neither contested claim
// creeps back, because the reason they were contested has not gone away: the
// sister brand sells a named vantage point inside the complex, and there is a
// Stories article here whose whole subject is competitors blurring that line.
//
// The concept is checked too. The owner was specific that this is a SECOND
// photoshoot bought on top of the booked one, so the client gets both places,
// and a sentence that loses that sells a $99 add-on without saying what it
// adds.
//
// PROVEN by reinstating the "inside the Giza complex" wording (red), by
// renaming it back to a lounge (red), and by rewriting the detail so it no
// longer says a second shoot is added to the booked one (red).
// ---------------------------------------------------------------------------
{
  const pyramidsExtra = addOns.find((a) => a.id === "private-pyramids");
  ok(
    "the Private Pyramids extra is gone or has been renumbered, so the shoot the owner priced is " +
      "no longer offered",
    pyramidsExtra !== undefined
  );
  if (pyramidsExtra) {
    const prose = `${pyramidsExtra.label} ${pyramidsExtra.detail} ${pyramidsExtra.homeNote}`;
    ok(
      "the Private Pyramids extra calls itself a lounge again, which is the description the owner " +
        "corrected once and then abandoned",
      !/lounge/i.test(prose)
    );
    ok(
      "the Private Pyramids extra places itself inside the Giza archaeological complex again. That " +
        "claim carries ticketing and permit implications, it was contested twice, and the owner's " +
        "final answer was to stop making it",
      !/archaeological complex|giza complex|inside the complex/i.test(prose)
    );
    ok(
      "the Private Pyramids extra no longer says it is a SECOND shoot added to the one already " +
        "booked, which is the entire concept: the client pays extra and gets both locations",
      /second photoshoot/i.test(pyramidsExtra.detail) &&
        /already booked|on top of/i.test(prose)
    );
  }
  // Nowhere else in this brand's copy either.
  const brandContent = read("src/content/flyingDresses.ts").replace(/\/\/[^\n]*/g, " ");
  ok(
    'this brand\'s content still says "Nine Pyramids Lounge" somewhere',
    !/Nine Pyramids Lounge/i.test(brandContent)
  );
}

// ---------------------------------------------------------------------------
// THE URGENT CALL SITS UNDER THE FORM, TURNED DOWN.
//
// Asked for directly. It was a loud card above the form, so the first thing
// every visitor met on the page that sells the shoot was an alarm about a
// situation almost none of them were in. Below the form, the people it IS for
// reach it at the moment they would otherwise hit send and wait.
//
// Both halves are checked because they fail separately: moved but still loud
// is still an alarm, and quiet but still first is still first.
//
// PROVEN by putting the block back above <EnquiryForm> (red) and by dropping
// variant="quiet" (red).
// ---------------------------------------------------------------------------
{
  const page = read("src/app/flying-dresses/enquire/page.tsx").replace(
    /\{\/\*[\s\S]*?\*\/\}/g,
    " "
  );
  const form = page.indexOf("<EnquiryForm");
  const urgent = page.indexOf("<UrgentCall");
  ok(
    "the urgent call card is back above the enquiry form, where every visitor meets it whether " +
      "their date is tomorrow or next spring",
    form !== -1 && urgent !== -1 && urgent > form
  );
  ok(
    "the urgent call is under the form but still rendered at full volume",
    /<UrgentCall[^>]*variant="quiet"/.test(page)
  );
  const urgentComponent = read("src/app/flying-dresses/_components/UrgentCall.tsx");
  ok(
    "UrgentCall has no quiet variant, so the enquiry page's quieter block falls back to the loud one",
    /fd-urgent-quiet/.test(urgentComponent)
  );
  ok(
    "brand.css has no rule for the quiet urgent block, so the class renders as unstyled markup. " +
      "(Matched as a selector: a substring test passed when the rule was renamed to " +
      ".fd-urgent-quietX, which still contains it.)",
    /\.fd-urgent-quiet\s*\{/.test(read("src/app/flying-dresses/brand.css"))
  );
}

// ---------------------------------------------------------------------------
// THE STORIES ARE AN ENGINE, AND AN ENGINE HAS PARTS THAT CAN COME LOOSE.
//
// Six articles shipped here with three structural faults that nothing caught,
// because nothing was looking: the related rail was `slice(0, 3)` and handed
// every article the same three links, no article had a named commercial
// destination, and nothing on the site linked to any of them except the index.
// All three render perfectly. None of them is visible in a screenshot.
//
// What follows guards the parts of an editorial section that fail silently.
// PROVEN, each by breaking the thing it names and watching it go red: a link
// to a route that does not exist, a duplicate slug, a published article with
// no destination, a draft in the sitemap, a repeated heading, and a price in
// prose that no longer matches the catalogue. Then restored.
// ---------------------------------------------------------------------------
{
  const stories = flyingDressStories;
  const live = liveStories();
  const allSlugs = stories.map((s) => s.slug);

  ok(
    "the Stories section is empty, so the editorial engine has nothing in it",
    live.length > 0
  );

  // ---- Every link resolves. ------------------------------------------
  // The one that actually costs money: an article is written to send people
  // somewhere, and Next will happily build, deploy and render a <Link> to a
  // route that does not exist. It looks correct until it is clicked.
  for (const story of stories) {
    for (const target of storyLinkTargets(story)) {
      ok(
        `story "${story.slug}" links to ${target}, which is not a route on this site. ` +
          "See content/flyingDressRoutes.ts for what resolves.",
        isFlyingDressRoute(target, allSlugs)
      );
    }
  }

  // ---- Identity. ------------------------------------------------------
  ok(
    "two stories share a slug, so one of them is unreachable",
    new Set(allSlugs).size === allSlugs.length
  );
  const titles = stories.map((s) => s.title.toLowerCase());
  ok(
    "two stories share a title, which is how a library starts competing with itself in search",
    new Set(titles).size === titles.length
  );
  const seoTitles = live.map((s) => s.seoTitle.toLowerCase());
  ok(
    "two published stories share a <title>, so a result list shows the same blue link twice",
    new Set(seoTitles).size === seoTitles.length
  );

  // ---- What a published article owes the reader and the business. -----
  for (const story of live) {
    ok(
      `published story "${story.slug}" has no commercial destination. An editorial page the ` +
        "business pays to write and is never paid for is the default outcome, not a risk.",
      story.destination !== undefined
    );
    ok(
      `published story "${story.slug}" is an orphan: nothing on this site links to it except the ` +
        "index. Name the pages it should be linked from in `inboundFrom`.",
      (story.inboundFrom ?? []).length > 0
    );
    ok(
      `published story "${story.slug}" has no sections`,
      story.sections.length > 0
    );
    ok(
      `published story "${story.slug}" has a meta description of ${story.metaDescription.length} ` +
        "characters. Under 70 wastes the line; over 165 is cut off mid-sentence in a result.",
      story.metaDescription.length >= 70 && story.metaDescription.length <= 165
    );
    ok(
      `published story "${story.slug}" has an seoTitle of ${story.seoTitle.length} characters, and ` +
        "the brand name appended to it costs 23 more. Keep it under 40.",
      story.seoTitle.length > 0 && story.seoTitle.length <= 40
    );
    // The table of contents links to #headingId. Two identical headings in one
    // article means one of those anchors silently goes to the wrong place.
    const headings = story.sections.map((s) => s.heading);
    ok(
      `story "${story.slug}" repeats a section heading, so its contents list has two links to one anchor`,
      new Set(headings).size === headings.length
    );
  }

  // ---- `inboundFrom` has to mean something. ---------------------------
  //
  // THE FIRST VERSION OF THIS BLOCK PASSED ON BROKEN CODE, which is the
  // reason the guard is written this way.
  //
  // Naming a page in `inboundFrom` only produces a link if that page renders
  // <StoriesFromHere>. Nine paths were named across the articles and six
  // pages had been wired, so /packages, /celebrations and /faq silently
  // carried no link at all. The non-empty check above was green throughout:
  // it asserted that somebody had written down an intention, not that the
  // intention had been carried out. A browser found it.
  //
  // So the path is resolved to the file that serves it and the file is read.
  // A dynamic segment collapses to its one route file, which is correct: wire
  // /experiences/[slug] once and every package page has it.
  const PAGE_FOR_PATH = (path: string): string => {
    const segments = path.split("/").filter(Boolean);
    if (segments.length === 0) return "src/app/flying-dresses/page.tsx";
    if (segments.length === 1) return `src/app/flying-dresses/${segments[0]}/page.tsx`;
    return `src/app/flying-dresses/${segments[0]}/[slug]/page.tsx`;
  };
  const inboundPaths = new Set(live.flatMap((s) => s.inboundFrom ?? []));
  for (const path of inboundPaths) {
    const file = PAGE_FOR_PATH(path);
    ok(
      `a story asks to be linked from ${path}, but ${file} does not render <StoriesFromHere>, so ` +
        "the link does not exist. `inboundFrom` is a request, not a link.",
      existsSync(file) && read(file).includes("<StoriesFromHere")
    );
  }

  // A cited article without its citations is the failure the `basis` field
  // exists to prevent. This guard predates the engine and is kept.
  for (const story of stories) {
    if (story.basis !== "cited") continue;
    ok(
      `story "${story.slug}" says it is cited and carries no sources`,
      (story.sources ?? []).length > 0
    );
  }

  // ---- Drafts are not published. --------------------------------------
  const indexPage = read("src/app/flying-dresses/stories/page.tsx");
  const storyPage = read("src/app/flying-dresses/stories/[slug]/page.tsx");
  const storySitemap = read("src/app/flying-dresses/sitemap.xml/route.ts");
  for (const [label, source] of [
    ["the stories index", indexPage],
    ["the article route", storyPage],
    ["the sitemap", storySitemap],
  ] as const) {
    // Comments and the import SPECIFIER are stripped first. The first version
    // of this matched `from "@/content/flyingDressStories"` and a sentence in
    // a code comment, and failed on three files that were already correct —
    // a guard that cannot tell a module path from a use of the value is a
    // guard that gets switched off.
    const code = source
      .replace(/\/\*[\s\S]*?\*\//g, " ")
      .replace(/(^|[^:])\/\/[^\n]*/g, "$1 ")
      .replace(/from\s+"[^"]*"/g, " ");
    ok(
      `${label} reads flyingDressStories directly, so a draft or a researched brief would be ` +
        "published. It must go through liveStories().",
      !/\bflyingDressStories\b/.test(code)
    );
  }

  // ---- The related rail is scored, not sliced. ------------------------
  // Asserted on behaviour rather than on the source text: the bug was a rail
  // that returned the same thing for every article, so what is checked is
  // that two articles do not get identical rails.
  const rails = live.map((s) => relatedStories(s).map((r) => r.slug).join("|"));
  const distinct = new Set(rails.filter((r) => r.length > 0));
  ok(
    "every article shows the same related rail, which is what slice(0, 3) did before " +
      "relatedStories() replaced it. A reader learns in two articles that the rail is furniture.",
    live.length < 3 || distinct.size > 1
  );

  // ---- Inline link markup is well formed. -----------------------------
  //
  // A malformed `[label](path` renders as literal brackets in the middle of a
  // sentence. It survives review because it reads as a typo rather than as a
  // broken feature, and it is invisible in the content file, where square
  // brackets look like square brackets.
  //
  // Checked on the OUTPUT rather than by counting markers. The first version
  // compared `](` occurrences to parsed links, which passes on the commonest
  // malformation of all: drop the `]` and there are zero of each. What is
  // actually wrong is residue in the text a reader sees, so that is what is
  // asserted — after parsing, no bracket or `](` may survive into the prose.
  for (const story of stories) {
    const lines = [
      ...story.sections.flatMap((s) => [...s.body, ...(s.list ?? [])]),
      ...story.faqs.map((f) => f.answer),
    ];
    for (const line of lines) {
      const rendered = storyPlainText(line);
      ok(
        `story "${story.slug}" has link markup that did not parse, so a reader sees brackets in ` +
          `the middle of a sentence: "${rendered.slice(0, 70)}"`,
        !/[[\]]/.test(rendered) && !rendered.includes("](")
      );
    }
  }
}

// ---------------------------------------------------------------------------
// THE PROPOSAL PAGE SOLD SOMETHING IT HAD NEVER PHOTOGRAPHED, UNTIL IT DID.
//
// That was the fact the whole page was built around and the reason this block
// exists. The repository held real, credited agency work from the Giza
// rooftop (couples, an anniversary shoot, a gender reveal, groups) and not one
// frame of a proposal. The couples frames look exactly like proposal
// photography, which is precisely why a caption that forgets to say what they
// are becomes fabricated client work rather than an oversight.
//
// October 2026 supplied three real proposals, so the assertions below have
// been inverted rather than retired: the page must no longer carry the old
// disclaimer, and the one frame taken on the plateau instead of the roof must
// still admit it. The discipline did not change. The facts did.
//
// The other half is the venue. The owner supplied "Palm Hotel, Mansouriya
// Street, near the Sphinx Gate area" and asked, in the same message, for it to
// be verified before publishing. A street address is what somebody types into
// a map on the morning of their proposal. It stays held until a human confirms
// it, and the flag is the mechanism.
//
// PROVEN, each by breaking the thing it names: a price on the page, a venue
// fact flipped to published, a decoration entry with no photograph, a caption
// that stops saying what the frame is, and a lightbox stripped of its dialog
// role. All red, then restored.
// ---------------------------------------------------------------------------
{
  const proposalContent = read("src/content/flyingDressProposal.ts");
  const proposalPage = read("src/app/flying-dresses/_components/ProposalPage.tsx");
  const galleryComponent = read("src/app/flying-dresses/_components/PhotoGallery.tsx");
  const lightbox = read("src/app/flying-dresses/_components/Lightbox.tsx");
  const decorations = read("src/app/flying-dresses/_components/ProposalDecorations.tsx");

  const strip = (source: string) =>
    source
      .replace(/\{\/\*[\s\S]*?\*\/\}/g, " ")
      .replace(/\/\*[\s\S]*?\*\//g, " ")
      .replace(/(^|[^:])\/\/[^\n]*/g, "$1 ");

  // ---- No price. Anywhere. -------------------------------------------
  // No figure has been set for any proposal package. The page carries a
  // deposit SPLIT, which is a percentage and not a price, so the test is for
  // a currency amount rather than for digits.
  for (const [label, source] of [
    ["the proposal content file", proposalContent],
    ["the proposal page", proposalPage],
  ] as const) {
    const code = strip(source);
    const money = code.match(/[$£€]\s?\d/g) ?? [];
    ok(
      `${label} states a currency amount (${money.join(", ")}). No price has been set for any ` +
        "proposal package, so a figure here is an invented one. CLAUDE.md §7.",
      money.length === 0
    );
  }
  ok(
    "the proposal payment split no longer adds up to the whole booking",
    proposalPayment.depositPercent + proposalPayment.balancePercent === 100
  );
  ok(
    "the proposal page stopped saying the price is quoted rather than published, so a visitor " +
      "cannot tell whether a figure exists",
    /no published price/i.test(proposalPayment.quoteNote)
  );

  // ---- The held facts stay held. --------------------------------------
  //
  // This is the guard that matters most, because flipping one of these is a
  // one-character edit that silently publishes an unverified claim about
  // somebody else's building.
  const held: [string, { value: string; published: boolean; note?: string }][] = [
    ["the venue name", proposalVenue.name],
    ["the venue street address", proposalVenue.address],
    ["the free changing room", proposalVenue.changingRoom],
  ];
  for (const [label, fact] of held) {
    ok(
      `${label} has been marked published. The owner supplied it AND asked for it to be verified; ` +
        "until a human confirms it, it stays off the page. Flipping this flag is not the " +
        "verification.",
      fact.published === false
    );
    ok(
      `${label} is held with no note saying what would release it, so nobody knows what to check`,
      typeof fact.note === "string" && fact.note.length > 40
    );
    ok(
      `${label} is held but its text appears on the proposal page anyway`,
      !strip(proposalPage).includes(fact.value)
    );
  }

  // ---- The rooftop is not the archaeological complex. -----------------
  ok(
    "the proposal page no longer distinguishes a rooftop with a pyramid view from the " +
      "archaeological complex. That distinction is the one competitors blur and the one this " +
      "brand has a whole article about.",
    /archaeological complex/i.test(proposalVenue.notTheComplex) &&
      strip(proposalPage).includes("notTheComplex")
  );

  // ---- Every gallery frame says what it actually is. ------------------
  //
  // The page has five captions and none of the photographs is a proposal.
  // Each caption must name the real occasion, or the frame is passed off as
  // something it is not.
  // The vocabulary a caption may use to say what its frame actually is.
  //
  // "proposal" and "plateau" were added when the real proposals arrived. Note
  // what that does NOT relax: the rule is still that every caption names the
  // thing in the picture, and the plateau frame still has to admit it is not
  // the roof (the separate assertion below).
  const OCCASIONS = [
    "couples shoot",
    "anniversary shoot",
    "vow renewal",
    "gender reveal",
    "flying-dress session",
    "the roof",
    "proposal",
    "plateau",
    "heart arch",
    "ring",
  ];
  const captions = [...proposalPage.matchAll(/caption:\s*\n?\s*"([^"]+)"/g)].map((m) => m[1]);
  ok(
    `the proposal gallery has ${captions.length} captions, which is not the set the page composes. ` +
      "Every frame must carry one: a caption is the only thing stopping a couples shoot reading " +
      "as a proposal we photographed.",
    captions.length >= 5
  );
  for (const caption of captions) {
    ok(
      `a proposal gallery caption never says what the photograph actually is: "${caption.slice(0, 60)}". ` +
        `It must name one of: ${OCCASIONS.join(", ")}.`,
      OCCASIONS.some((occasion) => caption.toLowerCase().includes(occasion))
    );
  }
  // THIS ASSERTION USED TO BE ITS OWN OPPOSITE.
  //
  // Until October 2026 it required the page to say "we have not photographed
  // a proposal", because that was true and the couples frames would otherwise
  // have read as proposal work. Three real proposals then arrived, and the
  // sentence that made the section honest became the only dishonest sentence
  // in it. So the guard is inverted rather than deleted: the page must NOT
  // carry the disclaimer any more, and the check fails if somebody restores
  // it from an old draft.
  ok(
    "the proposal page still tells the visitor it has never photographed a proposal. It has: see " +
      "AGENCY_WORK. That sentence is now false and it is the kind of false that costs a booking.",
    !/not photographed a proposal|nothing below is one/i.test(strip(proposalPage))
  );

  // The replacement duty. One of the frames is NOT on the roof this page
  // sells, and the gallery has to say so in the caption rather than letting
  // the sand pass for the rooftop.
  const plateauCaption = captions.find((caption) => /plateau/i.test(caption));
  ok(
    "the proposal gallery shows the plateau proposal without a caption admitting it is not the " +
      "roof. This page books a private rooftop; a visitor who books it expecting the sand has " +
      "been mis-sold by omission.",
    Boolean(plateauCaption) && /not the roof|rather than up here|on the sand/i.test(plateauCaption ?? "")
  );

  // ---- The catalogue cannot grow a fake entry. ------------------------
  for (const decoration of proposalDecorations) {
    ok(
      `proposal decoration "${decoration.id}" points at ${decoration.src}, which is not in public/. ` +
        "A catalogue entry without its photograph is a list item pretending to be a design.",
      existsSync(`public${decoration.src}`)
    );
    ok(
      `proposal decoration "${decoration.id}" has no alt text`,
      decoration.alt.trim().length > 10
    );
  }
  ok(
    "the decoration catalogue has entries but the page no longer offers the interim copy for an " +
      "empty one, so emptying it would render a heading over nothing",
    // The interim sentence moved from a module constant to the merged page
    // object when the proposals page became editable, so the name the
    // component uses changed. The duty did not: an empty catalogue must
    // still render words rather than a heading over nothing.
    decorations.includes("interim") && /page\.decorationInterim/.test(proposalPage)
  );

  // ---- The lightbox is a real dialog. ---------------------------------
  //
  // A lightbox is the easiest component on a site to ship broken for keyboard
  // users, because it looks perfect to whoever built it with a mouse.
  // Comments stripped first. The block comment at the top of Lightbox.tsx
  // explains the component by NAMING every attribute this loop looks for, so
  // matched against the raw file the role check passed on a component whose
  // role had been changed to "group". CLAUDE.md §4.
  const lightboxCode = strip(lightbox);
  for (const [need, pattern] of [
    ['role="dialog"', /role="dialog"/],
    ["aria-modal", /aria-modal="true"/],
    ["an Escape handler", /"Escape"/],
    ["arrow-key navigation", /ArrowRight/],
    ["a focus trap on Tab", /"Tab"/],
    ["focus returned to the opener on close", /opener\?\.focus/],
  ] as const) {
    ok(
      `the lightbox has lost ${need}, so it is a picture viewer a keyboard user cannot operate`,
      pattern.test(lightboxCode)
    );
  }
  ok(
    "the gallery renders thumbnails that are not buttons, so the lightbox cannot be opened from " +
      "the keyboard at all",
    /<button[\s\S]{0,200}?fd-pgallery-btn/.test(galleryComponent)
  );

  // ---- The route still owns the URL. ----------------------------------
  const categoryRoute = read("src/app/flying-dresses/celebrations/[slug]/page.tsx");
  // Matched on the RENDER, not on the identifier. The first version tested
  // for `category.id === "proposals"` anywhere in the file, which is also how
  // the experience record is looked up two lines earlier — so switching the
  // render off left the guard green and the page back to the generic body.
  ok(
    "the proposal body is no longer rendered from the shared celebrations route: either it has " +
      "been forked to its own URL, taking the breadcrumbs and the FAQ structured data with it, " +
      "or the category has fallen back to the generic renderer",
    /category\.id === "proposals" && proposal \?[\s\S]{0,120}?<ProposalPage/.test(
      strip(categoryRoute)
    )
  );
}

// ---------------------------------------------------------------------------
// THE GENDER REVEAL PAGE
//
// The whole point of these guards is that this page is NOT the proposal page
// with the nouns changed. The owner supplied a deposit split, payment methods,
// a photograph count, a Google Drive gallery with a year of access and a hotel
// name FOR THE PROPOSAL. Nothing of the kind was said about a gender reveal,
// and the brief for this page warned twice against assuming it transfers.
//
// The cheapest possible mistake here is somebody later "finishing" this page by
// copying the file next door. Every one of these assertions exists to make that
// fail loudly instead of shipping invented terms to a paying customer.
//
// PROVEN, each by breaking the thing it names: a price in the content file, a
// currency amount on the page, termsSet flipped to true, an import of the
// proposal content, a hotel name, a named reveal effect advertised, the real
// reveal frame put back into the gallery, a caption that stops naming its
// occasion, a decoration entry with a missing photograph, a decoration entry
// carrying a price, an em-dash in visitor-facing copy, and the route's render
// switched off. All red, then restored.
// ---------------------------------------------------------------------------
{
  const revealContent = read("src/content/flyingDressGenderReveal.ts");
  const revealPage = read("src/app/flying-dresses/_components/GenderRevealPage.tsx");
  const revealThemesComponent = read("src/app/flying-dresses/_components/RevealThemes.tsx");
  const revealRoute = read("src/app/flying-dresses/celebrations/[slug]/page.tsx");
  const revealApi = read("src/app/api/flying-dresses-enquiry/route.ts");

  // Comments explain what the code must NOT do, which means an unstripped
  // match tests the explanation rather than the code. This has bitten this
  // script repeatedly; see the header. Import specifiers go too, because a
  // path like "@/content/flyingDressProposal" otherwise satisfies a guard
  // looking for proposal facts.
  const strip = (source: string) =>
    source
      .replace(/\{\/\*[\s\S]*?\*\/\}/g, " ")
      .replace(/\/\*[\s\S]*?\*\//g, " ")
      .replace(/(^|[^:])\/\/[^\n]*/g, "$1 ");
  const stripWithImports = (source: string) =>
    strip(source).replace(/from\s+"[^"]*"/g, " ");

  // ---- No price. Anywhere. -------------------------------------------
  // The record's first unanswered question is "PRICE. Nothing has been set
  // for a gender reveal, with or without video." Unlike the proposal page
  // there is not even a percentage split to allow for, so this is stricter:
  // no currency amount AND no percentage.
  for (const [label, source] of [
    ["the gender reveal content file", revealContent],
    ["the gender reveal page", revealPage],
  ] as const) {
    const code = strip(source);
    const money = code.match(/[$£€]\s?\d/g) ?? [];
    ok(
      `${label} states a currency amount (${money.join(", ")}). No price has been set for a ` +
        "gender reveal, with or without video, so a figure here is an invented one. CLAUDE.md §7.",
      money.length === 0
    );
    const percent = code.match(/\b\d{1,3}\s?(?:%|per cent)/g) ?? [];
    ok(
      `${label} states a percentage (${percent.join(", ")}). That is how the proposal page ` +
        "expresses its deposit split, and NO deposit, balance or payment term has been agreed " +
        "for a gender reveal. See revealPayment.teamNote.",
      percent.length === 0
    );
  }

  // ---- The absence of payment terms is recorded, not quietly filled. --
  ok(
    "revealPayment.termsSet is true, which says payment terms now exist for a gender reveal. " +
      "If the owner has genuinely set them, add them deliberately and update the page and this " +
      "guard together. If this was flipped to make a section look finished, that is the exact " +
      "mistake the flag is here to catch.",
    revealPayment.termsSet === false
  );

  // ---- STRUCTURAL: the proposal's facts cannot reach this page. -------
  // Stronger than searching for each string, because it stops the next one
  // too. If the gender reveal page cannot import the proposal content, it
  // cannot render a proposal fact by accident.
  for (const [label, source] of [
    ["the gender reveal content file", revealContent],
    ["the gender reveal page", revealPage],
  ] as const) {
    ok(
      `${label} imports from flyingDressProposal. Those facts were supplied for the proposal ` +
        "service: a 25/75 split, cash and PayPal, more than a hundred photographs, a Google " +
        "Drive gallery expiring after a year, a named hotel. None of it was said about a gender " +
        "reveal, and importing the module is how one of them ends up on this page.",
      !/from\s+"[^"]*flyingDressProposal"/.test(source)
    );
  }

  // ---- The proposal's specific claims, named, in case of a hand copy. -
  const proposalOnlyClaims: [string, RegExp][] = [
    ["a named hotel", /Palm Hotel/i],
    ["a street address", /Mansouriya/i],
    ["Google Drive delivery", /Google Drive/i],
    ["a year of gallery access", /for a year|one year from/i],
    ["a photograph count", /more than a hundred|over a hundred|100\+/i],
    ["a speaker on the roof", /speaker/i],
  ];
  for (const [what, pattern] of proposalOnlyClaims) {
    const code = stripWithImports(revealContent) + stripWithImports(revealPage);
    ok(
      `the gender reveal page or its content file claims ${what}. That was supplied for the ` +
        "proposal service and has never been stated about a gender reveal. Publishing it here " +
        "is inventing a term the first customer will hold us to.",
      !pattern.test(code)
    );
  }

  // ---- No reveal mechanism advertised as available. -------------------
  // The record says it twice: "We will not confirm a particular prop or
  // effect until they have" and "Nothing specific should be advertised until
  // this is answered." The section explains how a method gets AGREED.
  //
  // "balloon arch" is deliberately NOT in this list: the page describes one
  // in a photograph we actually took, as decoration, which is a statement
  // about a past evening rather than an offer. The named EFFECTS below are
  // what cannot be offered.
  const unconfirmedEffects: [string, RegExp][] = [
    ["confetti", /confetti/i],
    ["a smoke effect", /smoke/i],
    ["a cannon", /cannon/i],
    ["fireworks", /firework/i],
    ["sparklers", /sparkler/i],
    ["coloured powder", /powder/i],
  ];
  for (const [what, pattern] of unconfirmedEffects) {
    const code = strip(revealContent) + strip(revealPage) + strip(revealThemesComponent);
    ok(
      `the gender reveal page names ${what}. No venue has confirmed which reveal mechanisms it ` +
        "permits, and the experience record says plainly that nothing specific should be " +
        "advertised until that is answered. Somebody will arrive expecting it.",
      !pattern.test(code)
    );
  }

  // ---- THE ONE REAL PHOTOGRAPH IS NOT SPENT TWICE. -------------------
  // There is exactly one genuine gender reveal frame in this repository. It
  // is the hero, rendered by the shared route. Putting it in the gallery as
  // well makes one photograph look like two, and makes the gallery's own
  // first sentence ("nothing below is a reveal") false.
  ok(
    "the gender reveal gallery now includes agency.genderReveal. That frame is the hero. " +
      "Showing it in the gallery as well spends the hero photograph twice.",
    // ANCHORED. Written as /agency\.genderReveal/ this matched
    // agency.genderRevealGirl and agency.genderRevealCouple, which are two
    // DIFFERENT frames from the same evening, and failed the moment they were
    // added. A prefix is not a name.
    !/agency\.genderReveal\b(?!Girl|Couple)/.test(strip(revealPage))
  );
  // THE SITE NOW HAS THREE FRAMES OF ONE REAL REVEAL, not one.
  //
  // This assertion used to require the sentence "nothing below is a reveal",
  // which was true when the hero was the only reveal photograph in existence.
  // Two more arrived from the same Kayan evening. The duty it was protecting
  // has not changed: a visitor must still be able to tell which frames are
  // reveals and which are the roof on another day. So it now requires the
  // intro to make that split explicitly, and still forbids the old blanket
  // sentence, which would now be false.
  ok(
    "the gender reveal gallery intro still says nothing below it is a reveal. Two of the frames " +
      "are: they are from the same evening as the hero. That sentence is now false.",
    !/nothing below is a reveal/i.test(revealPage)
  );
  ok(
    "the gender reveal gallery intro no longer separates the frames that ARE the reveal from the " +
      "ones that are only the roof. Unqualified, four couples and flying-dress frames read as a " +
      "reveal portfolio several times the size of the real one.",
    /from that evening/i.test(revealPage) && /rather than the occasion/i.test(revealPage)
  );

  // ---- Every gallery caption names what the frame actually is. -------
  // Matched inside the caption STRINGS rather than across the file, so a
  // single occurrence of "vow renewal" elsewhere cannot satisfy all four.
  {
    const captions = [...revealPage.matchAll(/caption:\s*\n?\s*"((?:[^"\\]|\\.)*)"/g)].map(
      (match) => match[1]
    );
    ok(
      `the gender reveal gallery has ${captions.length} captions rather than the six frames it ` +
        "renders, so at least one photograph is shown without saying what it is",
      captions.length === 6
    );
    const occasion = /couples shoot|anniversary shoot|vow renewal|flying-dress session|gender reveal/i;
    for (const caption of captions) {
      ok(
        `a gender reveal gallery caption does not name the occasion it was photographed at: ` +
          `"${caption.slice(0, 70)}". None of these frames is a gender reveal, and a visitor ` +
          "must not have to guess which.",
        occasion.test(caption)
      );
    }
  }

  // ---- The decoration catalogue, whenever it fills up. ---------------
  for (const decoration of revealDecorations) {
    ok(
      `the gender reveal decoration "${decoration.id}" has no photograph at public${decoration.src}. ` +
        "A catalogue entry without one is a list item, and the page renders it as a card with a " +
        "broken image.",
      decoration.src.startsWith("/") && existsSync(`public${decoration.src}`)
    );
    const priced = `${decoration.name} ${decoration.description}`.match(/[$£€]\s?\d/g) ?? [];
    ok(
      `the gender reveal decoration "${decoration.id}" carries a price (${priced.join(", ")}). ` +
        "No price has been set for a gender reveal or for any decoration in it.",
      priced.length === 0
    );
  }

  // ---- The colour themes resolve, and promise nothing priced. --------
  ok(
    "the gender reveal colour themes are empty. Unlike the decoration catalogue this list is " +
      "CONFIRMED by the experience record (\"in a colour theme you pick\"), so an empty list is a " +
      "regression rather than an honest gap.",
    revealThemes.length > 0
  );
  for (const theme of revealThemes) {
    ok(
      `the gender reveal theme "${theme.id}" does not resolve through revealThemeById, so the ` +
        "enquiry handoff would silently drop it",
      revealThemeById(theme.id)?.id === theme.id
    );
  }
  ok(
    "revealThemeById resolves an id that is not in the catalogue, so a crafted query string " +
      "could put a theme we do not offer into an enquiry email the desk reads as fact",
    revealThemeById("not-a-real-theme") === undefined
  );

  // ---- The handoff is resolved server-side, never echoed. ------------
  ok(
    "the enquiry API no longer resolves the gender reveal theme through revealThemeById. " +
      "Whatever arrives in that field ends up in an email the business reads as fact, so the " +
      "LABEL must come off the catalogue rather than off the request.",
    /revealThemeById\(clean\(body\.theme/.test(strip(revealApi))
  );
  ok(
    "the enquiry API stopped putting the gender reveal colour theme in the desk email, so a " +
      "choice the visitor made on the page is collected and then thrown away",
    /push\("Gender reveal colour theme", theme\?\.label/.test(strip(revealApi))
  );

  // ---- No em-dashes in visitor-facing copy. --------------------------
  // Project rule. Checked on the content file's STRING LITERALS, because the
  // explanatory comments above them are not visitor-facing and legitimately
  // contain them.
  {
    const literals = [...revealContent.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]);
    const offenders = literals.filter((literal) => literal.includes("—"));
    ok(
      `the gender reveal content file uses an em-dash in visitor-facing copy: ` +
        `"${offenders[0]?.slice(0, 70) ?? ""}". Repunctuate by hand with a colon, a full stop, a ` +
        "comma or parentheses as the sentence needs.",
      offenders.length === 0
    );
  }

  // ---- The route still owns the URL. ---------------------------------
  // Matched on the RENDER, not the identifier: `category.id === "gender-reveal"`
  // also appears in the lookup two lines earlier, so testing for it anywhere
  // in the file would stay green with the render switched off.
  ok(
    "the gender reveal body is no longer rendered from the shared celebrations route: either it " +
      "has been forked to its own URL, taking the breadcrumbs and the FAQ structured data with " +
      "it, or the category has fallen back to the generic renderer",
    /category\.id === "gender-reveal" && genderReveal \?[\s\S]{0,140}?<GenderRevealPage/.test(
      strip(revealRoute)
    )
  );
}

// ---------------------------------------------------------------------------
// BIRTHDAYS AND PRIVATE CELEBRATIONS
//
// The money on this page is more complicated than on any other, and that is
// what these guard. Eight elements sit in four different charge positions, and
// ONE of them is the trap: transport is an ADDITIONAL charge on a celebration,
// while the flying dress photoshoot packages include door-to-door transport in
// their published price. A visitor who has read /experiences arrives believing
// the second thing, correctly, about a different product.
//
// PROVEN, each by breaking the thing it names: a price, a percentage, termsSet
// flipped, an import of the proposal content, a hotel name, transport
// reclassified as included, a photograph count, the hero repeated in the
// gallery, a caption that stops naming its occasion, the gallery's own
// disclaimer removed, the cake and music disclaimers removed, a decoration
// with a missing photograph, an occasion that does not resolve, the API
// trusting the request, an em-dash, and the route's render switched off. All
// red, then restored.
// ---------------------------------------------------------------------------
{
  const birthdayContent = read("src/content/flyingDressBirthday.ts");
  const birthdayPage = read("src/app/flying-dresses/_components/BirthdayPage.tsx");
  const birthdayChoices = read("src/app/flying-dresses/_components/CelebrationChoices.tsx");
  const birthdayRoute = read("src/app/flying-dresses/celebrations/[slug]/page.tsx");
  const birthdayApi = read("src/app/api/flying-dresses-enquiry/route.ts");
  const birthdayForm = read("src/app/flying-dresses/_components/EnquiryForm.tsx");

  const strip = (source: string) =>
    source
      .replace(/\{\/\*[\s\S]*?\*\/\}/g, " ")
      .replace(/\/\*[\s\S]*?\*\//g, " ")
      .replace(/(^|[^:])\/\/[^\n]*/g, "$1 ");
  const stripWithImports = (source: string) =>
    strip(source).replace(/from\s+"[^"]*"/g, " ");

  // ---- No price, and no percentage. ----------------------------------
  for (const [label, source] of [
    ["the celebration content file", birthdayContent],
    ["the celebration page", birthdayPage],
  ] as const) {
    const code = strip(source);
    const money = code.match(/[$£€]\s?\d/g) ?? [];
    ok(
      `${label} states a currency amount (${money.join(", ")}). The experience record's first ` +
        "unanswered question is \"PRICE. Nothing set for celebrations of any size\", and that is " +
        "still true of the decoration, the cake and the transport. CLAUDE.md §7.",
      money.length === 0
    );
    const percent = code.match(/\b\d{1,3}\s?(?:%|per cent)/g) ?? [];
    ok(
      `${label} states a percentage (${percent.join(", ")}). That is how the proposal page ` +
        "expresses its deposit split, and no deposit or payment term has been agreed for a " +
        "celebration.",
      percent.length === 0
    );
  }

  ok(
    "celebrationPayment.termsSet is true, which says payment terms now exist for a celebration. " +
      "If the owner has set them, add them deliberately and update the page and this guard " +
      "together rather than flipping a flag to make a section look finished.",
    celebrationPayment.termsSet === false
  );

  // ---- STRUCTURAL: the proposal's facts cannot reach this page. -------
  for (const [label, source] of [
    ["the celebration content file", birthdayContent],
    ["the celebration page", birthdayPage],
  ] as const) {
    ok(
      `${label} imports from flyingDressProposal. Those terms were supplied for the proposal ` +
        "service and the celebration brief says explicitly not to assume they apply here.",
      !/from\s+"[^"]*flyingDressProposal"/.test(source)
    );
  }

  // NOTE: "speaker" is deliberately NOT in this list. It IS a proposal fact,
  // and it is ALSO a confirmed celebration fact: the owner's brief states
  // that speakers are available so customers can play their own songs. The
  // gender reveal page, where nothing of the kind was said, still bans it.
  for (const [what, pattern] of [
    ["a named hotel", /Palm Hotel/i],
    ["a street address", /Mansouriya/i],
    ["Google Drive delivery", /Google Drive/i],
    ["a year of gallery access", /for a year|one year from/i],
    ["a photograph count", /more than a hundred|over a hundred|100\+|hundred-plus/i],
  ] as [string, RegExp][]) {
    const code = stripWithImports(birthdayContent) + stripWithImports(birthdayPage);
    ok(
      `the celebration page or its content file claims ${what}. That was supplied for a ` +
        "different service and has never been stated about a celebration.",
      !pattern.test(code)
    );
  }

  // ---- THE TRANSPORT TRAP. -------------------------------------------
  // The single most expensive thing to get wrong on this page.
  {
    const transportLine = celebrationLines.find((line) => /transport/i.test(line.title));
    ok(
      "the celebration's transport line has disappeared from celebrationLines, so the one " +
        "element the owner stated as an additional charge is no longer listed with the rest",
      Boolean(transportLine)
    );
    ok(
      `the celebration's transport line is classified "${transportLine?.charge}" rather than ` +
        '"extra". The owner stated transport as an ADDITIONAL charge. Our flying dress ' +
        "photoshoot packages include door-to-door transport in their published price, so a " +
        "visitor arriving from /experiences already believes it is included. Misclassifying it " +
        "here is how they find out in the quotation.",
      transportLine?.charge === "extra"
    );
    // MATCHED ON THE VALUE, NOT THE FILE. The first version of this tested
    // the file text for the phrase, and the same sentence also appears in the
    // transport FAQ answer further down: blanking `packagesDiffer` left the
    // guard green and the distinction off the transport section entirely.
    ok(
      "transport.packagesDiffer no longer tells the visitor that transport here is different " +
        "from the photoshoot packages, which DO include door-to-door transport in their " +
        "published price. That is the single most expensive misunderstanding available on " +
        "this page.",
      /different from our flying dress photoshoot packages/i.test(
        celebrationTransport.packagesDiffer
      )
    );
    ok(
      "the transport section stopped saying the charge is additional",
      /additional charge/i.test(celebrationTransport.lede)
    );
  }

  // ---- Every line is classified, and the labels exist. ---------------
  for (const line of celebrationLines) {
    ok(
      `the celebration line "${line.title}" carries no charge label the page can render, so a ` +
        "visitor cannot tell whether it is included or billed",
      Boolean(CHARGE_LABEL[line.charge])
    );
  }
  ok(
    "the celebration page renders its lines without the charge tag, so eight elements in four " +
      "different charge positions read as one undifferentiated included list",
    /<ChargeTag charge=\{line\.charge\} \/>/.test(birthdayPage)
  );

  // ---- Nothing promised that nobody has set. -------------------------
  ok(
    "the cake section stopped saying which terms are NOT published. Flavours, sizes, dietary " +
      "options, a price and an ordering deadline are exactly what a cake supplier fails on, and " +
      "none of them has been set.",
    /We do not publish flavours, sizes, dietary options/i.test(celebrationCake.notPromised)
  );
  ok(
    "the cake section stopped disclosing that cakes come through a supplier rather than our own " +
      "kitchen, which is what somebody with an allergy or a deadline needs to know",
    /supplier/i.test(celebrationCake.supplierNote)
  );
  ok(
    "the music section stopped declining to offer a DJ, a live musician or a professional sound " +
      "system. The owner's brief names all three as things not to advertise without separate " +
      "confirmation.",
    /not offering a DJ, a live musician or a professional sound system/i.test(
      celebrationMusic.notPromised
    )
  );
  ok(
    "the music section stopped saying that how loud and how late is the venue's decision. The " +
      "experience record is explicit that amplified music on a rooftop is never assumed.",
    /venue's decision/i.test(celebrationMusic.venueNote)
  );

  // ---- The gallery: no birthday photographs exist. -------------------
  ok(
    "the celebration gallery now includes agency.heroRooftop, which is the hero above it. " +
      "Showing it twice makes one photograph look like two on a page that has no birthday " +
      "photographs at all.",
    !/slot: agency\.heroRooftop,\s*\n\s*span:/.test(strip(birthdayPage))
  );
  ok(
    "the celebration gallery intro no longer tells the visitor that none of the frames is a " +
      "birthday. We have never photographed one on this roof, and five frames from couples " +
      "shoots and gender reveals read as a birthday portfolio unless the page says otherwise.",
    /We have not photographed a birthday on this roof yet/i.test(birthdayPage)
  );
  {
    const captions = [...birthdayPage.matchAll(/caption:\s*\n?\s*"((?:[^"\\]|\\.)*)"/g)].map(
      (m) => m[1]
    );
    ok(
      `the celebration gallery has ${captions.length} captions rather than the five frames it ` +
        "renders, so at least one photograph is shown without saying what it is",
      captions.length === 5
    );
    const occasion = /couples shoot|anniversary shoot|vow renewal|flying-dress session|gender reveal/i;
    for (const caption of captions) {
      ok(
        `a celebration gallery caption does not name the occasion it was photographed at: ` +
          `"${caption.slice(0, 70)}". None of these is a birthday.`,
        occasion.test(caption)
      );
    }
  }

  // ---- The decoration catalogue, whenever it fills up. ---------------
  for (const decoration of celebrationDecorations) {
    ok(
      `the celebration decoration "${decoration.id}" has no photograph at public${decoration.src}`,
      decoration.src.startsWith("/") && existsSync(`public${decoration.src}`)
    );
    const priced = `${decoration.name} ${decoration.description}`.match(/[$£€]\s?\d/g) ?? [];
    ok(
      `the celebration decoration "${decoration.id}" carries a price (${priced.join(", ")})`,
      priced.length === 0
    );
  }

  // ---- The occasions resolve. ----------------------------------------
  ok(
    "the celebration occasions are empty. They are confirmed by the experience record, which " +
      "names a birthday, a graduation and a reunion by hand, so an empty list is a regression " +
      "rather than an honest gap.",
    celebrationOccasions.length > 0
  );
  for (const occasion of celebrationOccasions) {
    ok(
      `the celebration occasion "${occasion.id}" does not resolve through ` +
        "celebrationOccasionById, so the enquiry handoff would silently drop it",
      celebrationOccasionById(occasion.id)?.id === occasion.id
    );
  }
  ok(
    "celebrationOccasionById resolves an id that is not in the catalogue, so a crafted query " +
      "string could put an occasion we do not offer into an enquiry email",
    celebrationOccasionById("not-a-real-occasion") === undefined
  );

  // ---- The enquiry handoff. ------------------------------------------
  ok(
    "the enquiry API no longer resolves the celebration occasion through " +
      "celebrationOccasionById, so whatever arrives in that field reaches an email the desk " +
      "reads as fact",
    /celebrationOccasionById\(clean\(body\.occasion/.test(strip(birthdayApi))
  );
  ok(
    "the enquiry API accepts the transport request as anything truthy rather than exactly " +
      "true, so a string in that field could turn into a transport booking the desk quotes for",
    /body\.transport === true/.test(strip(birthdayApi))
  );
  ok(
    "the enquiry API's transport row stopped saying the charge is additional. A bare \"Yes\" in " +
      "a row called Transport is the ambiguity that costs a customer the difference between a " +
      "celebration and a photoshoot package.",
    /push\("Transport", wantsTransport \? "Requested: additional charge/.test(strip(birthdayApi))
  );
  for (const [label, pattern] of [
    ["the cake", /push\("Cake", cakeRequest\)/],
    ["the music", /push\("Music", songs\)/],
    ["what is being celebrated", /push\("Celebrating", occasion\?\.label/],
  ] as [string, RegExp][]) {
    ok(
      `the enquiry API stopped putting ${label} in the desk email, so something the visitor ` +
        "typed on the celebration form is collected and then thrown away",
      pattern.test(strip(birthdayApi))
    );
  }

  // ---- The chooser actually hands its choice over. -------------------
  // Caught by lint, not by me: this file read CelebrationChoices.tsx and then
  // asserted nothing about it, which is a guard block that looks thorough and
  // checks nothing. A chooser that collects a selection and drops it on the
  // way to the enquiry is worse than no chooser, because the visitor believes
  // they have already told us.
  ok(
    "the celebration chooser no longer carries the chosen occasion into the enquiry link, so a " +
      "visitor who picks one is asked again on the form",
    /occasion \? `&occasion=\$\{encodeURIComponent\(occasion\)\}` : ""/.test(birthdayChoices)
  );
  ok(
    "the celebration chooser's enquiry link no longer names the celebration experience, so the " +
      "form opens without the celebration fields the chooser was leading towards",
    /experience=private-celebration/.test(birthdayChoices)
  );

  // ---- The form shows the celebration fields where they belong. ------
  ok(
    "the enquiry form no longer gates the celebration fields on the chosen occasion being a " +
      "celebration, so a dress-rental enquiry is asked about its cake",
    /const isCelebration = isShoot && isCelebrationExperience\(experience\)/.test(
      strip(birthdayForm)
    )
  );
  ok(
    "isCelebrationExperience no longer recognises the celebration itself, so the cake, the " +
      "songs and the transport request would never appear on the one enquiry that needs them",
    isCelebrationExperience("private-celebration") === true
  );
  ok(
    "isCelebrationExperience returns true for something that is not a celebration, so a " +
      "visitor hiring a dress is asked what they would like written on their cake",
    isCelebrationExperience("not-an-experience") === false
  );
  // BOTH TERNARIES, COUNTED. The pickup field adapts in two places, its
  // LABEL and its HINT, and the first version of this guard tested for one
  // match anywhere: breaking the label left the hint's copy of the same
  // expression behind and the guard stayed green with the field mislabelled.
  {
    const gates =
      strip(birthdayForm).match(/isCelebration\s*\n?\s*\?\s*transportWanted/g) ?? [];
    ok(
      `the enquiry form's pickup field adapts in ${gates.length} place(s) rather than two. Its ` +
        "label and its hint must BOTH change for a celebration: the default hint promises " +
        "door-to-door transport, which is true of the photoshoot packages and false here, " +
        "where transport is an additional charge.",
      gates.length === 2
    );
  }

  // ---- No em-dashes in visitor-facing copy. --------------------------
  {
    const literals = [...birthdayContent.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]);
    const offenders = literals.filter((literal) => literal.includes("—"));
    ok(
      `the celebration content file uses an em-dash in visitor-facing copy: ` +
        `"${offenders[0]?.slice(0, 70) ?? ""}"`,
      offenders.length === 0
    );
  }

  // ---- The route still owns the URL. ---------------------------------
  ok(
    "the celebration body is no longer rendered from the shared celebrations route: either it " +
      "has been forked to its own URL, taking the breadcrumbs and the FAQ structured data with " +
      "it, or the category has fallen back to the generic renderer",
    /category\.id === "celebrations" && celebration \?[\s\S]{0,140}?<BirthdayPage/.test(
      strip(birthdayRoute)
    )
  );
}

// ---------------------------------------------------------------------------
// THE ROOFTOP MUSIC SESSION
//
// The first Flying Dresses experience to carry a CONFIRMED PRICE, which makes
// it the first that can be wrong about money in a way a customer acts on. The
// rate is $150 AN HOUR for the ROOFTOP, and two mistakes are available:
// showing the number without its unit, and letting it read as though the
// production services are inside it.
//
// The other thing these protect is the record's loudest sentence: WE DO NOT
// SUPPLY A SOUND SYSTEM, DJ EQUIPMENT OR GENERATORS. A DJ who arrives
// expecting a booth has had their session ruined.
//
// PROVEN, each by breaking the thing it names: the rate unmoored from its
// unit, the rate changed, the exclusion sentence removed, the no-sound
// section gutted, the audio question answered, a camera count published, a
// delivery promise added, the gallery's gaps filled with a real photograph,
// a caption that stops naming its occasion, a setup with a missing image, the
// API trusting the request, the hours left unvalidated, and the route's
// render switched off. All red, then restored.
// ---------------------------------------------------------------------------
{
  const musicContent = read("src/content/flyingDressMusic.ts");
  const musicPage = read("src/app/flying-dresses/_components/MusicProductionPage.tsx");
  const musicRoute = read("src/app/flying-dresses/creative/[slug]/page.tsx");
  const musicApi = read("src/app/api/flying-dresses-enquiry/route.ts");
  const musicForm = read("src/app/flying-dresses/_components/EnquiryForm.tsx");
  const musicGallery = read("src/app/flying-dresses/_components/PhotoGallery.tsx");

  const strip = (source: string) =>
    source
      .replace(/\{\/\*[\s\S]*?\*\/\}/g, " ")
      .replace(/\/\*[\s\S]*?\*\//g, " ")
      .replace(/(^|[^:])\/\/[^\n]*/g, "$1 ");

  const musicExperience = flyingDressExperiences.find((e) => e.slug === "rooftop-music-session");
  ok("the rooftop-music-session experience has gone missing", Boolean(musicExperience));

  // ---- THE RATE, AND ITS UNIT. ---------------------------------------
  ok(
    `the music session's pricing is "${musicExperience?.pricing.kind}" rather than hourly. The ` +
      "owner confirmed $150 AN HOUR for the rooftop; any other shape renders the figure without " +
      "its unit somewhere, and a rate read as a session price is wrong by however many hours " +
      "somebody books.",
    musicExperience?.pricing.kind === "hourly"
  );
  if (musicExperience?.pricing.kind === "hourly") {
    ok(
      `the music session's rate is $${musicExperience.pricing.fromUsd} rather than the $150 the ` +
        "owner confirmed. A price may only change when the owner says so.",
      musicExperience.pricing.fromUsd === 150
    );
    ok(
      `the music session's rate unit is "${musicExperience.pricing.unit}" rather than "hour"`,
      musicExperience.pricing.unit === "hour"
    );
  }
  ok(
    `rooftopRate carries $${rooftopRate.fromUsd} per ${rooftopRate.unit}, which disagrees with ` +
      "the experience record. Two numbers for one rate is how a page and an email quote " +
      "different figures at the same customer.",
    rooftopRate.fromUsd === 150 && rooftopRate.unit === "hour"
  );
  // The display string is what a visitor actually reads.
  ok(
    `rooftopRate.display is "${rooftopRate.display}" and does not state the amount with its ` +
      'unit. It must read as a rate ("per hour"), not as a price.',
    /\$150/.test(rooftopRate.display) && /per hour/i.test(rooftopRate.display)
  );
  ok(
    "the music page shows the rate without its unit beside it, so $150 reads as the price of the " +
      "whole session rather than of one hour of it",
    /rooftopRate\.display/.test(musicPage)
  );

  // ---- The rate is the ROOF, not the production. ---------------------
  ok(
    "rooftopRate.excludes no longer lists what sits outside the hourly rate. Filming, audio, " +
      "editing, set dressing and the artist shoot are all quoted separately, and an hourly " +
      "figure with no exclusions reads as an all-in package.",
    /filming/i.test(rooftopRate.excludes) &&
      /editing/i.test(rooftopRate.excludes) &&
      /separately|outside|not inside/i.test(rooftopRate.excludes)
  );
  ok(
    "the music page no longer renders rooftopRate.excludes, so the hourly rate appears with " +
      "nothing saying what it does not buy",
    /rooftopRate\.excludes/.test(musicPage)
  );
  for (const service of productionServices) {
    const priced = `${service.name} ${service.detail}`.match(/[$£€]\s?\d/g) ?? [];
    ok(
      `the production service "${service.id}" carries a price (${priced.join(", ")}). None of ` +
        "them has a published figure; every one is quoted for the session.",
      priced.length === 0
    );
  }

  // ---- THE OPEN QUESTION STAYS OPEN. ---------------------------------
  // The owner explicitly flagged this one as unverified before publication.
  ok(
    "the audio recording service is no longer marked unconfirmed. The owner asked for its " +
      "commercial status to be verified before publication: nobody has said whether it is " +
      "inside the hourly rate or charged separately, so the page must offer it and claim " +
      "neither.",
    productionServices.find((service) => service.id === "audio")?.status === "unconfirmed"
  );
  ok(
    "audioRecording.pageWording now states whether recording equipment is included or charged. " +
      "That is the one question the owner named as unverified.",
    !/\bis included\b|\bincluded in the\b|\bcosts \$|\bfor \$/i.test(audioRecording.pageWording)
  );

  // ---- No invented production specifics. -----------------------------
  // The owner described "2 to 3 angles" as an INTENDED APPROACH. The brief is
  // explicit that it must not become a camera or crew count.
  {
    const code = strip(musicContent) + strip(musicPage);
    for (const [what, pattern] of [
      ["a camera count", /\b(two|three|2|3|four)\s+cameras?\b/i],
      ["a crew size", /\b(two|three|2|3)\s+(operators?|camera operators?|crew)\b/i],
      ["a photograph count", /\b\d{2,}\s+(edited\s+)?(photographs?|images?|frames?)\b/i],
      ["a delivery deadline", /within\s+\d+\s+(hours|days|weeks)/i],
      ["a video length", /\b\d+\s*(minute|min)\b/i],
    ] as [string, RegExp][]) {
      ok(
        `the music page or its content publishes ${what}. The owner described two or three ` +
          "ANGLES as an intended approach, and the brief is explicit that it must not be read " +
          "as a confirmed number of cameras or operators. Nothing about deliverables has been set.",
        !pattern.test(code)
      );
    }
  }
  ok(
    "shootApproach.notPublished no longer names the deliverables we do NOT publish. A production " +
      "customer asks for every one of them, and leaving the absence unsaid reads as an omission " +
      "rather than as a position.",
    /number of cameras/i.test(shootApproach.notPublished)
  );

  // ---- WE DO NOT SUPPLY SOUND. ---------------------------------------
  // MATCHED ON THE RENDER AND ON THE DATA, not on the identifier and not on
  // the file. The first versions of these two tested for `notSupplied`
  // anywhere in the page (the heading and lede kept it green with the list
  // gutted) and for the PA sentence anywhere in the content file (the FAQ
  // answer further down kept it green with the warning deleted). Both passed
  // on code with the warning removed, which is the one failure this whole
  // section exists to prevent.
  ok(
    "the music page no longer RENDERS notSupplied.points, so the warning that we do not supply " +
      "a sound system, decks or power has lost its list. The experience record states it in " +
      "capitals and it is the single most likely way this service ruins somebody's session.",
    /notSupplied\.points\.map/.test(strip(musicPage))
  );
  ok(
    "no entry in notSupplied.points names a PA, DJ equipment or generators. " +
      '"We provide cameras and lighting" is not the same warning as "we do not supply the PA", ' +
      "and a DJ who arrives expecting a booth has had their session ruined.",
    notSupplied.points.some((point) =>
      /PA, DJ equipment or generators/i.test(`${point.title} ${point.detail}`)
    )
  );
  ok(
    "no entry in notSupplied.points says filming inside the archaeological complex is not what " +
      "this is. That is a different, separately permitted activity and the record is explicit.",
    // The DETAIL, not the title. A heading reading "Not inside the pyramids
    // complex" matched the first version of this while the sentence
    // explaining that it is a separately permitted activity had been
    // deleted, which leaves the warning as a label with nothing behind it.
    notSupplied.points.some((point) => /separately permitted/i.test(point.detail))
  );
  ok(
    "the music content no longer says amplified sound is the venue's decision, which the " +
      "experience record is emphatic about",
    /venue's call|venue's decision/i.test(musicContent)
  );

  // ---- The gallery: designed gaps, never a borrowed photograph. ------
  ok(
    "PhotoGallery no longer renders a null-src frame as a designed labelled gap. The music page " +
      "has no DJ photography at all, and a gallery that cannot hold a gap either ships empty or " +
      "gets filled with somebody else's set.",
    /frame\.src === null/.test(musicGallery)
  );
  ok(
    "the lightbox is being handed the gaps as well as the photographs, so its arrows walk onto " +
      "an empty box and it miscounts how many frames there are",
    /frames=\{real\}/.test(musicGallery)
  );
  // THE FOUR GAPS ARE NOW ONE, AND THAT IS A REAL CHANGE RATHER THAN A
  // DELETION. This block used to require exactly four labelled gaps and an
  // intro saying no DJ set had ever been filmed on this roof, because none
  // had. In October 2026 the owner delivered a real production: four vertical
  // clips and a frame of the decks with the plateau behind them.
  //
  // So three of the four gaps are filled by actual footage and are gone. The
  // remaining one is still genuinely missing and still named. The rule the
  // block was written to enforce has not been relaxed: a gap may only
  // disappear because the photograph now EXISTS, which is why the count below
  // moved in lockstep with the clip guards that prove the files are there.
  {
    const gaps = [...musicPage.matchAll(/wanted:\s*\n?\s*"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]);
    ok(
      `the music gallery declares ${gaps.length} labelled gaps rather than the one shot it is ` +
        "still missing. Deleting one does not get the photograph taken; it hides that it is needed.",
      gaps.length === 1
    );
    for (const gap of gaps) {
      ok(
        `a music gallery gap has no description of the shot it wants: "${gap}"`,
        gap.trim().length > 10
      );
    }
  }
  {
    const captions = [...musicPage.matchAll(/caption:\s*\n?\s*"((?:[^"\\]|\\.)*)"/g)].map(
      (m) => m[1]
    );
    const real = captions.filter((c) => /Photographed at|flying-dress session/i.test(c));
    ok(
      `only ${real.length} of the music gallery's real frames name the occasion they were ` +
        "photographed at. Three of the four are from other occasions, and a visitor must not " +
        "have to guess which.",
      real.length === 4
    );
  }
  // The intro's duty flipped with the facts. It used to have to admit there
  // was no DJ footage; now it has to tell the visitor WHICH frame is the real
  // set, because three of the four beside it are from other occasions and a
  // gallery that does not say so reads as a music portfolio four times the
  // size of the real one.
  ok(
    "the music gallery intro no longer identifies which frame is the real set, so three frames " +
      "from other occasions read as music-session photography",
    /real set on this roof/i.test(musicPage)
  );
  ok(
    "the music page no longer shows the rooftop production clips, which are the only moving " +
      "evidence this service has that a set has been filmed here",
    /<ProductionReel/.test(musicPage) && /productionClips/.test(musicPage)
  );
  // THE CAPTION AND THE SLOT HAVE TO BE THE SAME PHOTOGRAPH.
  //
  // Found by break-testing: swapping agency.productionDecks for
  // agency.heroRooftop left every other guard green, because the caption
  // count did not change and the caption text was not touched. The result
  // would have been a flying-dress group portrait captioned "Photographed at
  // a music production on this roof, October 2026" — a fabricated claim about
  // a client shoot, produced by a one-word edit, with the whole gallery
  // discipline still nominally passing.
  //
  // So the one caption that claims a music production is pinned to the one
  // slot that is one. Proven by making exactly that swap (red).
  ok(
    'the music gallery\'s "music production" caption is attached to a frame that is not the ' +
      "production photograph. That caption on any other slot invents a client session.",
    /slot:\s*agency\.productionDecks,\s*\n\s*span:[^\n]*\n\s*caption:\s*\n?\s*"[^"]*music production[^"]*"/.test(
      musicPage
    )
  );

  // ---- The setup catalogue, whenever it fills up. --------------------
  for (const setup of musicSetups) {
    ok(
      `the music setup "${setup.id}" has no photograph at public${setup.src}`,
      setup.src.startsWith("/") && existsSync(`public${setup.src}`)
    );
    const priced = `${setup.name} ${setup.description}`.match(/[$£€]\s?\d/g) ?? [];
    ok(`the music setup "${setup.id}" carries a price (${priced.join(", ")})`, priced.length === 0);
  }

  // ---- The enquiry handoff. ------------------------------------------
  ok(
    "the enquiry API no longer resolves the requested production services against the " +
      "catalogue, so a crafted payload could put a service we do not offer into the desk email",
    /productionServices\.find\(\(service\) => service\.id === id\)/.test(strip(musicApi))
  );
  ok(
    "the enquiry API no longer validates the rooftop hours. That field is the one number on " +
      "this form that multiplies by a rate, so a negative or absurd value reaches a quotation.",
    /hoursRaw >= 1 && hoursRaw <= 12/.test(strip(musicApi))
  );
  ok(
    "the enquiry API's hours row no longer carries the rate, leaving a bare number in a row " +
      "called Hours beside every other number on the form",
    /rate: from \$150 per hour/.test(musicApi)
  );
  ok(
    "the enquiry form no longer gates the music fields on the music experience, so everybody " +
      "booking a photoshoot is asked how many rooftop hours they want",
    /const isMusic = isShoot && experience === "rooftop-music-session"/.test(strip(musicForm))
  );

  // ---- NO QUESTION IS ASKED TWICE. -----------------------------------
  // Caught by React, not by me: both custom pages concatenated their own FAQ
  // list with the experience record's and shipped two copies of the same
  // question a few lines apart. The duplicate-key error was the lucky part;
  // the visible symptom was a page answering itself twice.
  for (const [label, page, source] of [
    ["music", musicPage, "musicFaqs"],
    ["celebration", read("src/app/flying-dresses/_components/BirthdayPage.tsx"), "celebrationFaqs"],
  ] as [string, string, string][]) {
    ok(
      `the ${label} page concatenates its own questions with the record's instead of merging ` +
        "them, so a question answered in both renders twice and the FAQ structured data " +
        "disagrees with the page",
      new RegExp(`mergeFaqs\\(experience\\.faqs, ${source}\\)`).test(strip(page))
    );
  }
  {
    // The merge itself, exercised rather than trusted.
    const merged = mergeFaqs(
      [{ question: "Can I play loud on the rooftop?", answer: "record" }],
      [
        { question: "can i play loud on the rooftop", answer: "page duplicate" },
        { question: "Something else entirely?", answer: "page only" },
      ]
    );
    ok(
      `mergeFaqs returned ${merged.length} questions rather than 2, so a duplicate question ` +
        "survived the merge",
      merged.length === 2
    );
    ok(
      "mergeFaqs let a page answer displace the record's. The record drives the FAQ structured " +
        "data, and Google requires the marked-up answer to be the one visible on the page.",
      merged[0]?.answer === "record"
    );
  }

  // ---- The route still owns the URL. ---------------------------------
  ok(
    "the music body is no longer rendered from the shared creative route: either it has been " +
      "forked to its own URL, taking the breadcrumbs and the FAQ structured data with it, or " +
      "the category has fallen back to the generic renderer",
    /category\.id === "music-production" && experiences\[0\] \?[\s\S]{0,120}?<MusicProductionPage/.test(
      strip(musicRoute)
    )
  );
}

// ---------------------------------------------------------------------------
// THE THREE SHARED OCCASIONS: anniversaries, maternity, vow renewals
//
// All three now carry REAL PRICES, which makes this the first block where
// being wrong costs a customer money rather than goodwill. The owner's rate
// card, October 2026: the rooftop is $150 an hour, a flying dress photoshoot
// is $200 per person, a regular photoshoot is $100 per person, decoration is
// INCLUDED, and photography for an event is charged separately.
//
// Three ways to be wrong, and one guard each:
//   - a figure that disagrees with the rate card, because two sources for one
//     number is how two pages quote differently at one customer;
//   - a rate rendered without its unit, because $200 is PER PERSON and $150 is
//     PER HOUR and either read bare is wrong by a factor;
//   - a ceremony priced like a photoshoot, which drops the event photography
//     fee the owner was explicit about.
//
// PROVEN, each by breaking the thing it names: a rate changed, a display
// string stripped of its unit, the vow renewal repriced per person, the
// decoration line removed, a celebrant promised, dining reinstated, a gap
// filled, a caption emptied, and the route's render switched off. All red,
// then restored.
// ---------------------------------------------------------------------------
{
  const occasionPage = read("src/app/flying-dresses/_components/OccasionPage.tsx");
  const occasionContent = read("src/content/flyingDressOccasions.ts");
  const rateContent = read("src/content/flyingDressRates.ts");
  const occasionRoute = read("src/app/flying-dresses/celebrations/[slug]/page.tsx");

  const strip = (source: string) =>
    source
      .replace(/\{\/\*[\s\S]*?\*\/\}/g, " ")
      .replace(/\/\*[\s\S]*?\*\//g, " ")
      .replace(/(^|[^:])\/\/[^\n]*/g, "$1 ");

  // ---- THE RATE CARD IS THE OWNER'S, AND IT IS ONE SOURCE. -----------
  for (const [id, amount, unit] of [
    ["location", 150, "hour"],
    ["flyingDress", 199, "person"],
    ["regular", 100, "person"],
  ] as [keyof typeof rates, number, string][]) {
    const rate = rates[id];
    ok(
      `the ${id} rate is $${rate.amountUsd} per ${rate.unit} rather than $${amount} per ${unit}. ` +
        "These are the owner's figures from October 2026 and a price may only change when they " +
        "say so.",
      rate.amountUsd === amount && rate.unit === unit
    );
    // The display string is what a visitor reads, and it is the only place
    // the unit survives into the page.
    ok(
      `the ${id} rate's display string is "${rate.display}" and does not carry both the amount ` +
        `and the unit. A rate rendered bare is wrong by however many ${rate.unit}s somebody books.`,
      rate.display.includes(`$${amount}`) && new RegExp(`per ${unit}`, "i").test(rate.display)
    );
  }
  // One source: no page may hold its own copy of a figure.
  for (const [label, source] of [
    ["the occasion content", occasionContent],
    ["the occasion page", occasionPage],
  ] as const) {
    // THE ALLOWED FIGURES COME FROM THE RATE CARD, not a list typed here.
    // The previous version hardcoded 100/150/200, so when the owner corrected
    // the dress rate to $199 the guard would happily have passed three FAQ
    // answers still saying $200. The prose now interpolates the rate card, and
    // this derives what it may contain from the same place.
    const allowed = new Set(Object.values(rates).map((rate) => `$${rate.amountUsd}`));
    const money = strip(source).match(/[$£€]\s?\d+/g) ?? [];
    const unexpected = money.filter((m) => !allowed.has(m.replace(/\s/g, "")));
    ok(
      `${label} writes a currency figure of its own (${unexpected.join(", ")}) instead of reading ` +
        "it from flyingDressRates.ts. Two copies of one number is how two pages quote differently.",
      unexpected.length === 0
    );
  }
  ok(
    "the occasion page renders rate.display in fewer than two places. The hero and the money " +
      "section both show the figure, and a guard matching one occurrence anywhere stayed green " +
      "with either stripped: a rate without its unit is wrong by a factor.",
    (strip(occasionPage).match(/\{rate\.display\}/g) ?? []).length === 2
  );

  // ---- A CEREMONY IS AN EVENT, NOT A PHOTOSHOOT. ---------------------
  {
    const vows = occasionByCategory("vows-engagement");
    ok("the vows-engagement occasion has gone missing", Boolean(vows));
    ok(
      "the vow renewal is no longer marked as an event, so the page drops the line saying event " +
        "photography is charged on top of the rooftop hours. The owner's rate card is explicit " +
        "about that fee.",
      vows?.pricing.isEvent === true
    );
    ok(
      `the vow renewal is priced at ${vows?.pricing.applies.join(", ")} rather than by the hour. ` +
        "A ceremony is an event: pricing it per person like a photoshoot silently drops the event " +
        "photography fee.",
      vows?.pricing.applies.length === 1 &&
        localRateCard[vows.pricing.applies[0]!].unit === "hour"
    );
    ok(
      "the occasion page no longer renders the event-photography line for an event",
      /\{rateCard\.eventPhotography\}/.test(strip(occasionPage))
    );
    ok(
      "RATES_EVENT_PHOTOGRAPHY no longer makes BOTH halves of the point: that a photoshoot is " +
        "priced per person while an event is the room by the hour, AND that the photography is " +
        "charged on top. Dropping either half leaves a ceremony looking per-person priced.",
      /charged separately/i.test(RATES_EVENT_PHOTOGRAPHY) &&
        /per person/i.test(RATES_EVENT_PHOTOGRAPHY) &&
        /by the hour/i.test(RATES_EVENT_PHOTOGRAPHY)
    );
  }
  for (const occasion of occasions) {
    ok(
      `the ${occasion.categoryId} occasion applies no rates, so its page shows a visitor nothing ` +
        "about what it costs",
      occasion.pricing.applies.length > 0
    );
  }

  // ---- DECORATION IS INCLUDED, and that is unusual enough to state. --
  ok(
    "RATES_INCLUDE_DECORATION no longer says the decoration is included. The owner confirmed it " +
      "in October 2026 and it is a real advantage: comparable services charge for styling " +
      "separately or do not offer it.",
    /decoration is included/i.test(RATES_INCLUDE_DECORATION)
  );
  ok(
    "the occasion page no longer renders the included-decoration line, so the one genuinely " +
      "generous thing about this rate card is invisible",
    /\{rateCard\.decorationIncluded\}/.test(strip(occasionPage))
  );

  // ---- NOTHING UNVERIFIED IS PROMISED. -------------------------------
  // Both of these were explicitly decided in October 2026.
  {
    const vows = occasionByCategory("vows-engagement");
    const vowsText = JSON.stringify(vows);
    ok(
      "the vow renewal page now offers a celebrant. The record flags one as unverified and the " +
        "owner left the call open. A celebrant is a person who has to turn up to a ceremony: " +
        "promising one we cannot produce does not disappoint a customer, it ruins the event.",
      /not offering a celebrant/i.test(vows?.feature.note ?? "")
    );
    ok(
      "the vow renewal's FEATURE section no longer states that the ceremony creates no legal " +
        "marriage. It has to be the prominent statement, not only an answer buried in the " +
        "questions: the first version of this guard searched the whole record and the FAQ kept " +
        "it green while the prominent one had been deleted.",
      // THE DETAIL, NOT THE TITLE. A heading reading "It creates no legal
      // marriage" matched the previous version of this while the sentence
      // under it had been replaced, which leaves the most important claim on
      // the page as a label with nothing behind it. The same trap caught the
      // pyramids-complex warning on the music page.
      // ALL THREE CLAIMS, IN THE DETAILS. Two earlier versions of this guard
      // passed on a gutted section: one matched a heading that still read "It
      // creates no legal marriage", the other matched the word "embassy" in a
      // different point. The section only does its job if it says all three
      // things, so removing any one of them now goes red.
      ["legal officiation", "legal effect", "embassy"].every((claim) =>
        vows?.feature.points.some((point) =>
          new RegExp(claim, "i").test(point.detail)
        )
      )
    );
    ok(
      "the vow renewal's questions no longer carry the legal statement either",
      /creates no legal marriage/i.test(vowsText)
    );
  }
  {
    const romance = occasionByCategory("romance");
    ok(
      "the anniversary page mentions private dining. The owner confirmed in October 2026 that it " +
        "is unverified and should stay off the page until a venue has agreed it.",
      !/private dining|dinner on the roof|rooftop dinner/i.test(JSON.stringify(romance))
    );
  }

  // ---- THE GALLERIES: real frames captioned, gaps labelled. ---------
  {
    const occasionWords =
      /couples shoot|anniversary shoot|vow renewal|flying-dress session|gender reveal|Fayoum/i;
    for (const occasion of occasions) {
      const real = occasion.frames.filter((frame) => frame.slot !== null);
      const gaps = occasion.frames.filter((frame) => frame.slot === null);
      ok(
        `the ${occasion.categoryId} gallery has no photographs at all`,
        real.length > 0
      );
      for (const frame of real) {
        ok(
          `a ${occasion.categoryId} gallery frame does not name the occasion it was photographed ` +
            `at: "${frame.caption.slice(0, 64)}". None of these is the occasion the page sells.`,
          occasionWords.test(frame.caption)
        );
        ok(
          `the ${occasion.categoryId} gallery points at an asset key "${frame.slot}" that is not ` +
            "in the registry, so the frame would silently vanish",
          Object.prototype.hasOwnProperty.call(allSlots, frame.slot as string) ||
            Boolean(frame.slot && frame.slot in (allSlots as Record<string, unknown>))
        );
      }
      for (const gap of gaps) {
        ok(
          `a ${occasion.categoryId} gallery gap does not name the photograph it is waiting for`,
          Boolean(gap.wanted && gap.wanted.length > 10)
        );
        ok(
          `a ${occasion.categoryId} gallery gap has no alt text, so a screen reader hears nothing ` +
            "where a designed slot sits",
          Boolean(gap.alt && gap.alt.length > 10)
        );
      }
    }
    // The maternity page has no photograph of its own occasion, so its gaps
    // are the only honest way to show what is missing.
    const maternity = occasionByCategory("maternity-family");
    ok(
      "the maternity gallery has stopped declaring labelled gaps. There is no photograph of a " +
        "pregnancy, a family or a child anywhere in this repository, and deleting the gaps does " +
        "not get them taken, it hides that they are needed.",
      (maternity?.frames.filter((f) => f.slot === null).length ?? 0) >= 3
    );
  }

  // ---- No em-dashes in visitor-facing copy. --------------------------
  {
    const literals = [...occasionContent.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]);
    const offenders = literals.filter((literal) => literal.includes("—"));
    ok(
      `the occasion content uses an em-dash in visitor-facing copy: "${offenders[0]?.slice(0, 60) ?? ""}"`,
      offenders.length === 0
    );
  }
  {
    const literals = [...rateContent.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]);
    ok(
      "the rate card uses an em-dash in visitor-facing copy",
      literals.every((literal) => !literal.includes("—"))
    );
  }

  // ---- Each occasion matches a real experience and renders. ----------
  for (const occasion of occasions) {
    const experience = flyingDressExperiences.find((e) => e.slug === occasion.experienceSlug);
    ok(
      `the ${occasion.categoryId} occasion points at experience "${occasion.experienceSlug}", ` +
        "which does not exist, so its page would never render",
      Boolean(experience)
    );
    ok(
      `the ${occasion.categoryId} occasion's experience is in category "${experience?.category}" ` +
        `rather than "${occasion.categoryId}", so the route would hand it the wrong record`,
      experience?.category === occasion.categoryId
    );
  }
  // ---- DECORATION IS INCLUDED ONLY WHERE IT IS. ----------------------
  // The owner confirmed it IS included in these three and is NOT included in
  // birthdays and private celebrations, where it is arranged and quoted. A
  // shared "decoration is included" sentence is one import away from making
  // that false claim on the birthday page.
  for (const occasion of occasions) {
    ok(
      `the ${occasion.categoryId} occasion no longer marks decoration as included. The owner ` +
        "confirmed it is, and it is the one genuinely generous thing in this rate card.",
      occasion.pricing.decorationIncluded === true
    );
  }
  ok(
    "the occasion page renders the included-decoration line unconditionally instead of behind " +
      "pricing.decorationIncluded, so adding an occasion where it is not included would publish " +
      "a false claim",
    // `pricing.decorationIncluded` is the per-occasion flag; the sentence it
    // guards now comes off the rate card, so the two names look alike. The
    // flag is the one with `pricing.` in front of it.
    /pricing\.decorationIncluded \?[\s\S]{0,160}?rateCard\.decorationIncluded/.test(
      strip(occasionPage)
    )
  );
  {
    const birthdayBody = read("src/app/flying-dresses/_components/BirthdayPage.tsx");
    const birthdayData = read("src/content/flyingDressBirthday.ts");
    ok(
      "the celebration page claims decoration is included. The owner confirmed in October 2026 " +
        "that it is NOT included for birthdays and private celebrations: it is arranged and " +
        "priced in the quotation, which is what its charge label says.",
      !/decoration is included/i.test(birthdayBody + birthdayData)
    );
    ok(
      "the celebration page no longer classifies its decoration line as arranged-and-quoted, " +
        "which is what the owner confirmed it is",
      celebrationLines.some(
        (line) => /decoration/i.test(line.title) && line.charge === "arranged"
      )
    );
  }

  // ---- NO FRAME IS SHOWN TWICE ON ONE PAGE. --------------------------
  // Found by looking at the rendered page, not by a check. The shared route
  // renders `categoryPhoto[category.id]` large and uncaptioned above the
  // body, and two of these occasions then added a hero of their own and put
  // the same frame in the gallery underneath. One photograph appearing three
  // times reads as a portfolio of one.
  for (const occasion of occasions) {
    const routePhoto = categoryPhoto[occasion.categoryId];
    const gallerySlots = occasion.frames
      .map((frame) => frame.slot)
      .filter((slot): slot is string => typeof slot === "string");

    ok(
      `the ${occasion.categoryId} page renders its own hero AND the route renders a category ` +
        "photograph, so the page opens with two large photographs where it meant to open with " +
        "one. Set heroSlot to null when categoryPhoto carries this category.",
      !(routePhoto && occasion.heroSlot)
    );
    ok(
      `the ${occasion.categoryId} page has neither a category photograph nor a hero, so it opens ` +
        "on type alone. That is a deliberate choice for the vow renewal, whose only candidate " +
        "frame needs its caption to be honest, and a mistake anywhere else.",
      Boolean(routePhoto) || Boolean(occasion.heroSlot) || occasion.categoryId === "vows-engagement"
    );
    if (occasion.heroSlot) {
      ok(
        `the ${occasion.categoryId} gallery repeats its own hero (${occasion.heroSlot})`,
        !gallerySlots.includes(occasion.heroSlot)
      );
    }
    if (routePhoto) {
      const repeated = gallerySlots.filter(
        (slot) => agency[slot as keyof typeof agency]?.src === routePhoto.src
      );
      ok(
        `the ${occasion.categoryId} gallery repeats the photograph the route already shows above ` +
          `it (${repeated.join(", ")})`,
        repeated.length === 0
      );
    }
    const seen = new Set<string>();
    const dupes = gallerySlots.filter((slot) => (seen.has(slot) ? true : (seen.add(slot), false)));
    ok(
      `the ${occasion.categoryId} gallery shows the same frame twice (${dupes.join(", ")})`,
      dupes.length === 0
    );
  }

  // ---- A story reference that does not resolve renders NOTHING. ------
  // Found by looking at the page rather than by a check: the anniversary
  // occasion pointed at the Alessandra write-up, which is an Egypt Eye story,
  // so the section silently vanished. A dead slug has no visible symptom.
  for (const occasion of occasions) {
    if (!occasion.storySlug) continue;
    ok(
      `the ${occasion.categoryId} occasion links story "${occasion.storySlug}", which this site ` +
        "does not publish. The section renders nothing at all for a slug that does not resolve, " +
        "so the page quietly loses a whole section with no error anywhere.",
      Boolean(liveStoryBySlug(occasion.storySlug))
    );
  }

  ok(
    "the shared occasion body is no longer rendered from the celebrations route, so three " +
      "categories have fallen back to the generic renderer",
    /occasion && experiences\[0\] \?[\s\S]{0,120}?<OccasionPage/.test(strip(occasionRoute))
  );
}

// ---------------------------------------------------------------------------
// THE RATE CARD IS EDITABLE NOW, SO THE WAYS A PRICE CAN GO WRONG CHANGED.
//
// Until October 2026 the three figures were constants and the only risk was a
// second copy somewhere. A Studio document can now supply them, which adds
// three new ways to publish a wrong price:
//
//   a figure that is not a figure   -> "$NaN per person" on a live page
//   a figure stored beside its own display string -> the two disagree
//   a figure baked into prose at import -> the money row updates, the FAQ
//                                          answer underneath does not
//
// Each one gets an assertion. The third is the one that actually happened in
// the first draft of this work: the occasion answers were built with
// `${rates.regular.display}` at module load, which is correct while the
// content file is the only source and silently stale the moment Sanity can
// override it.
//
// Proven by: passing each junk value below through mergeRateCard and watching
// the fallback hold; by storing a display string in the schema (red); and by
// putting a literal $199 back into an occasion answer (red).
// ---------------------------------------------------------------------------
{
  const rateSchema = read("src/sanity/schemaTypes/flyingDressRates.ts");

  // ---- A figure that is not a figure never reaches a page. ------------
  //
  // The Studio validates, but validation runs in the EDITOR. It does not run
  // over a document written by the API, by a script, or by an older version
  // of this schema, and this merge is what every one of those passes through.
  const junk: { label: string; doc: FdRateCardDoc }[] = [
    { label: "a missing document", doc: null as unknown as FdRateCardDoc },
    { label: "every field null", doc: {} as FdRateCardDoc },
    { label: "NaN", doc: { flyingDressAmountUsd: Number.NaN } as FdRateCardDoc },
    { label: "Infinity", doc: { flyingDressAmountUsd: Number.POSITIVE_INFINITY } as FdRateCardDoc },
    { label: "zero", doc: { flyingDressAmountUsd: 0 } as FdRateCardDoc },
    { label: "a negative amount", doc: { flyingDressAmountUsd: -199 } as FdRateCardDoc },
    { label: "a fraction", doc: { flyingDressAmountUsd: 199.5 } as FdRateCardDoc },
    { label: "a string", doc: { flyingDressAmountUsd: "199" as unknown as number } as FdRateCardDoc },
  ];
  for (const { label, doc } of junk) {
    const card = mergeRateCard(doc);
    ok(
      `mergeRateCard publishes ${label} as a price: it rendered "${card.flyingDress.display}". ` +
        "A bad amount must fall back to the figure in the content file, never reach a page.",
      card.flyingDress.amountUsd === localRateCard.flyingDress.amountUsd &&
        /^\$\d+ per (hour|person)$/.test(card.flyingDress.display)
    );
  }

  // ---- A real edit DOES come through, or this whole exercise is theatre.
  const edited = mergeRateCard({ flyingDressAmountUsd: 249 } as FdRateCardDoc);
  ok(
    `mergeRateCard ignored an edited amount: it rendered "${edited.flyingDress.display}" for 249. ` +
      "The fallback is for junk, not for every value.",
    edited.flyingDress.amountUsd === 249 && edited.flyingDress.display === "$249 per person"
  );

  // ---- The display string is DERIVED, never stored. --------------------
  ok(
    "the rate card schema has a field that stores a rendered figure (display/priceText/amountLabel). " +
      "Two places to change one price, and when they disagree the page shows the old one. The " +
      "string must come from displayFor(amount, unit).",
    !/name:\s*"(.*display.*|.*priceText.*|.*amountLabel.*)"/i.test(rateSchema)
  );
  ok(
    "mergeRateCard no longer derives the display from the amount and the unit",
    /display: displayFor\(amountUsd, unit\)/.test(
      read("src/app/flying-dresses/_lib/contentMerge.ts")
    )
  );

  // ---- The unit stays out of the Studio. -------------------------------
  ok(
    "the rate card schema now lets an editor change a UNIT. The rooftop is let by the hour and a " +
      "session is priced per head; every occasion page carries copy built on that distinction, and " +
      "flipping one would make the copy false without the page noticing.",
    !/name:\s*"\w*[Uu]nit"/.test(rateSchema)
  );

  // ---- Prose quotes a rate by TOKEN, never by figure. ------------------
  const occasionSource = read("src/content/flyingDressOccasions.ts");
  const figures = [
    localRateCard.location.amountUsd,
    localRateCard.flyingDress.amountUsd,
    localRateCard.regular.amountUsd,
  ];
  for (const occasion of occasions) {
    const prose = [
      occasion.pricing.note,
      ...occasion.faqs.map((f) => f.answer),
      ...occasion.faqs.map((f) => f.question),
    ];
    for (const text of prose) {
      const baked = figures.find((f) => text.includes(`$${f}`));
      ok(
        `the ${occasion.categoryId} occasion bakes $${baked} into prose: "${text.slice(0, 60)}". ` +
          "That figure was captured at import and will not follow an edit in the Studio, so the " +
          "money row and this sentence will show different prices. Use {{flyingDress}}, " +
          "{{regular}} or {{location}}.",
        baked === undefined
      );
      for (const token of rateTokensIn(text)) {
        ok(
          `the ${occasion.categoryId} occasion uses the unknown rate token {{${token}}}, which ` +
            `renders to a visitor literally. Known tokens: ${RATE_TOKENS.join(", ")}.`,
          (RATE_TOKENS as readonly string[]).includes(token)
        );
      }
    }
  }

  // ---- Every applied rate id exists on the card. -----------------------
  for (const occasion of occasions) {
    for (const id of occasion.pricing.applies) {
      ok(
        `the ${occasion.categoryId} occasion applies the rate "${id}", which is not on the rate ` +
          "card, so its money section renders undefined",
        Boolean(localRateCard[id])
      );
    }
  }

  // ---- fillRates actually substitutes, and leaves strangers alone. -----
  const filled = fillRates(
    "A session is {{flyingDress}} and the roof is {{location}}. {{nonsense}} stays.",
    localRateCard
  );
  ok(
    `fillRates did not substitute a known token: "${filled}"`,
    filled.includes(localRateCard.flyingDress.display) &&
      filled.includes(localRateCard.location.display)
  );
  ok(
    "fillRates swallowed an unknown token. It must be left visible: a stray {{nonsense}} is a bug " +
      "report, while a sentence that quietly loses its price is a quotation nobody questions.",
    filled.includes("{{nonsense}}")
  );

  // ---- displayFor keeps the unit welded to the figure. -----------------
  ok(
    `displayFor dropped the unit: "${displayFor(150, "hour")}". A bare figure is wrong by however ` +
      "many hours or people.",
    displayFor(150, "hour") === "$150 per hour" && displayFor(199, "person") === "$199 per person"
  );

  // ---- The GROQ projection names the schema's real fields. -----------
  //
  // THIS IS THE FAILURE THAT CANNOT BE SEEN. A typo in a projection field
  // name does not error: GROQ returns null for the name it was given, the
  // merge treats null as "not set", falls back to the content file, and the
  // page renders EXACTLY what it rendered before. The owner edits a price in
  // the Studio, publishes, reloads, and the old figure is still there with
  // nothing anywhere saying why.
  //
  // It cannot be caught by looking at the site, and it cannot be caught here
  // by fetching, because the check scripts have no network. So the two lists
  // are compared as text: every field the schema defines must appear in the
  // projection, and every name in the projection must exist in the schema.
  //
  // Proven by renaming one field in the projection: red, naming the field.
  {
    // Field names arrive two ways in this schema, and reading only one of
    // them is how the first version of this check reported every projected
    // field as unknown: the three sentences are written out as
    // `name: "decorationIncluded"`, while the nine rate fields are the first
    // argument to the amountField/labelField/detailField helpers.
    const schemaFields = [
      ...[...rateSchema.matchAll(/name:\s*"([a-zA-Z]+)"/g)].map((m) => m[1]),
      ...[...rateSchema.matchAll(/(?:amountField|labelField|detailField)\(\s*\n?\s*"([a-zA-Z]+)"/g)].map(
        (m) => m[1]
      ),
    ].filter((n) => !["flyingDressRateCard", "rates", "sentences", "name"].includes(n));
    const fetchers = read("src/sanity/fetchers.ts");
    const projection =
      /_type == "flyingDressRateCard"\]\[0\]\{([\s\S]*?)\}`/.exec(fetchers)?.[1] ?? "";
    const projected = [...projection.matchAll(/[a-zA-Z]+/g)].map((m) => m[0]);

    ok(
      "the rate card GROQ projection could not be found in src/sanity/fetchers.ts, so the " +
        "assertions below are comparing against an empty string",
      projection.trim().length > 20
    );
    ok(
      `only ${schemaFields.length} field names were read out of the rate card schema, so the ` +
        "comparison below proves almost nothing. The schema defines twelve.",
      schemaFields.length >= 12
    );
    for (const field of schemaFields) {
      ok(
        `the rate card schema defines "${field}" but the GROQ projection does not ask for it, so ` +
          "it is always null and the Studio value is silently ignored. The page keeps rendering " +
          "the figure from the code and nothing says why.",
        projected.includes(field)
      );
    }
    for (const field of projected) {
      ok(
        `the rate card GROQ projection asks for "${field}", which is not a field on the schema. ` +
          "It returns null forever, which the merge reads as \"not set\".",
        schemaFields.includes(field)
      );
    }
  }

  // The occasion source must not import the rate VALUES any more, only the
  // id type: an import of `rates` is how the baked figures came back.
  ok(
    "src/content/flyingDressOccasions.ts imports the rate values again. It must import only the " +
      "RateId type: holding a rate object captures whatever the content file had at import, which " +
      "is stale as soon as the Studio changes a price.",
    !/import \{[^}]*\brates\b[^}]*\} from "\.\/flyingDressRates"/.test(occasionSource)
  );
}

// ---------------------------------------------------------------------------
// THE PROPOSALS PAGE IS EDITABLE, INCLUDING THE THREE HELD FACTS.
//
// The venue name, the street address and the changing room are recorded and
// kept OFF the page until somebody verifies them. That switch now lives in
// the Studio, because the owner is the only person who can do the verifying.
// Which means the release mechanism is no longer a code review: it is a
// toggle, and the toggle has to be impossible to trip by accident.
//
// `held()` is the whole mechanism, so it is tested directly rather than
// inferred from the page: a value with the switch off must not publish, and
// a switch ON with nothing behind it must publish NOTHING rather than an
// empty sentence where a hotel's name should be.
//
// Proven by making held() return the value whenever it is present: red.
// ---------------------------------------------------------------------------
{
  const proposalSchema = read("src/sanity/schemaTypes/flyingDressProposalPage.ts");
  const fetchers = read("src/sanity/fetchers.ts");

  // ---- A held fact stays held. ----------------------------------------
  const heldCases: { label: string; doc: FdProposalPageDoc; expect: string | null }[] = [
    { label: "no document at all", doc: null as unknown as FdProposalPageDoc, expect: null },
    { label: "a value with the switch off", doc: { venueName: "Palm Hotel", venueNamePublished: false } as FdProposalPageDoc, expect: null },
    { label: "a value with the switch unset", doc: { venueName: "Palm Hotel" } as FdProposalPageDoc, expect: null },
    { label: "the switch on with no value", doc: { venueNamePublished: true } as FdProposalPageDoc, expect: null },
    { label: "the switch on with blank space", doc: { venueName: "   ", venueNamePublished: true } as FdProposalPageDoc, expect: null },
    { label: "the switch on with a value", doc: { venueName: "Palm Hotel", venueNamePublished: true } as FdProposalPageDoc, expect: "Palm Hotel" },
  ];
  for (const { label, doc, expect } of heldCases) {
    const merged = mergeProposalPage(doc);
    ok(
      `mergeProposalPage published the venue name for "${label}": it returned ` +
        `${JSON.stringify(merged.venue.name)} and should have returned ${JSON.stringify(expect)}. ` +
        "Naming the hotel is a claim about somebody else's business and must take both a value " +
        "AND the switch.",
      merged.venue.name === expect
    );
  }

  // The page must never print a held fact's interim wording AND the fact.
  ok(
    "the proposals page no longer renders the changing-room interim sentence. With the switch " +
      "off there would be nothing in its place.",
    /page\.venue\.changingRoomInterim/.test(read("src/app/flying-dresses/_components/ProposalPage.tsx"))
  );

  // ---- A broken decoration entry is dropped, not rendered. -------------
  const halfDecoration = mergeProposalPage({
    decorations: [
      { id: "ok-one", name: "Red heart arch", description: "Roses", src: "/x.jpg", alt: "An arch" },
      { id: "no-photo", name: "White arch", description: "Roses", src: null, alt: null },
      { id: null, name: "Nameless", description: "Roses", src: "/y.jpg", alt: "An arch" },
    ],
  } as FdProposalPageDoc);
  ok(
    `mergeProposalPage kept ${halfDecoration.decorations.length} decorations when only one is ` +
      "complete. An entry with no photograph is a list item pretending to be a design, and one " +
      "with no id cannot be carried into the enquiry.",
    halfDecoration.decorations.length === 1 && halfDecoration.decorations[0]?.id === "ok-one"
  );

  // ---- An empty list clears; a missing list falls back. ----------------
  ok(
    "mergeProposalPage treats an EMPTY inclusions list as a fallback rather than a clearing. " +
      "Emptying the list is the only way to drop something you have stopped offering.",
    mergeProposalPage({ inclusions: [] } as unknown as FdProposalPageDoc).inclusions.length === 0
  );
  ok(
    "mergeProposalPage no longer falls back to the content file when the Studio holds no " +
      "inclusions, so the section would vanish for a document that simply has not been filled in",
    mergeProposalPage(null).inclusions.length > 0
  );

  // ---- The deposit stays out of the Studio. ----------------------------
  ok(
    "the proposals page schema now carries a deposit or a price. The deposit split is a money " +
      "authority and lives in the code with the others: a percentage edited here while the " +
      "sentence spelling it out in words sits elsewhere is two numbers that will disagree.",
    !/name:\s*"\w*(?:[Dd]eposit|[Pp]rice|[Pp]ercent)\w*"/.test(proposalSchema)
  );

  // ---- The projection names the schema's real fields. ------------------
  //
  // Same invisible failure as the rate card: a misspelt name returns null,
  // the merge reads null as "not set", and the page renders exactly what it
  // did before. See that block for the full argument.
  {
    const schemaFields = [
      ...[...proposalSchema.matchAll(/name:\s*"([a-zA-Z]+)"/g)].map((m) => m[1]),
      // heldFact("venueName", ...) declares BOTH venueName and
      // venueNamePublished, and neither appears as a name: literal.
      ...[...proposalSchema.matchAll(/heldFact\(\s*\n?\s*"([a-zA-Z]+)"/g)].flatMap((m) => [
        m[1],
        `${m[1]}Published`,
      ]),
    ].filter(
      (n) =>
        ![
          "flyingDressProposalPage",
          "fdDecoration",
          "hero",
          "included",
          "how",
          "venue",
          "decorations",
          "photos",
          "name",
          // fdDecoration's own inner fields are projected through a rename,
          // so they are checked by the decoration merge test above instead.
          "id",
          "description",
          "image",
          "alt",
          "title",
          "detail",
        ].includes(n)
    );
    const projection =
      /_type == "flyingDressProposalPage"\]\[0\]\{([\s\S]*?)\n    \}`/.exec(fetchers)?.[1] ?? "";

    ok(
      "the proposals page GROQ projection could not be found in src/sanity/fetchers.ts, so the " +
        "assertions below compare against an empty string",
      projection.trim().length > 50
    );
    ok(
      `only ${schemaFields.length} field names were read out of the proposals page schema, so the ` +
        "comparison below proves little. It defines more than twenty.",
      schemaFields.length >= 20
    );
    // EXACT TOKENS, never includes(). The first version of this used
    // projection.includes(field) and passed on a real typo: with
    // "venueNotTheComplexx" in the projection, includes("venueNotTheComplex")
    // is true, because the correct name is a substring of the broken one.
    // Found by making that exact typo and watching the check stay green.
    const projected = new Set(
      [...projection.matchAll(/[a-zA-Z]+/g)].map((m) => m[0])
    );
    // Names that belong to the GROQ itself or to a renamed sub-selection,
    // not to the document's own fields.
    const groqWords = new Set([
      "decorations", "image", "asset", "url", "src", "alt", "id", "name",
      "description", "title", "detail",
    ]);
    for (const field of schemaFields) {
      ok(
        `the proposals page schema defines "${field}" but the GROQ projection never asks for it, ` +
          "so it is always null and anything typed into it is silently ignored",
        projected.has(field)
      );
    }
    for (const word of projected) {
      if (groqWords.has(word)) continue;
      ok(
        `the proposals page GROQ projection asks for "${word}", which is not a field on the ` +
          "schema. It returns null forever, which the merge reads as \"not set\", so the page " +
          "silently keeps rendering the sentence from the code.",
        schemaFields.includes(word)
      );
    }
  }
}

// ---------------------------------------------------------------------------
// THE GENDER REVEAL PAGE IS EDITABLE.
//
// Its themes and decorations carry an ID into the enquiry, so an entry that
// lost one is worse than absent: the page renders a choice the handoff cannot
// name. Both lists drop an incomplete entry rather than render it.
//
// WHAT THESE CHECKS CANNOT DO, said plainly because it is new: they read the
// CODE. Once a field is editable, somebody can type a price into
// `quoteNote` from a browser and no offline check will see it. The schema
// warns in the field description, the fallback text here is still guarded,
// and that is the whole of the protection. It is a real change in what this
// file can promise.
// ---------------------------------------------------------------------------
{
  const revealSchema = read("src/sanity/schemaTypes/flyingDressRevealPage.ts");
  const fetchers = read("src/sanity/fetchers.ts");

  // ---- A half-filled theme or decoration is dropped. -------------------
  const broken = mergeRevealPage({
    themes: [
      { id: "neutral", label: "Neutral", detail: "Nothing gives it away." },
      { id: null, label: "Nameless", detail: "No id to carry." },
      { id: "no-label", label: null, detail: "An empty button." },
    ],
    decorations: [
      { id: "ok", name: "Arch", description: "Balloons", src: "/a.jpg", alt: "An arch" },
      { id: "no-photo", name: "Arch", description: "Balloons", src: null, alt: null },
    ],
  } as unknown as FdRevealPageDoc);
  ok(
    `mergeRevealPage kept ${broken.themes.length} themes when only one is complete. A theme with ` +
      "no id renders a choice the enquiry handoff cannot name, and one with no label is an empty " +
      "button.",
    broken.themes.length === 1 && broken.themes[0]?.id === "neutral"
  );
  ok(
    `mergeRevealPage kept ${broken.decorations.length} decorations when only one is complete`,
    broken.decorations.length === 1 && broken.decorations[0]?.id === "ok"
  );

  // ---- A missing document falls back; an empty list clears. ------------
  ok(
    "mergeRevealPage no longer falls back to the content file, so an unfilled document would " +
      "empty the whole page",
    mergeRevealPage(null).inclusions.length > 0 &&
      mergeRevealPage(null).themes.length > 0 &&
      mergeRevealPage(null).secret.steps.length > 0
  );
  ok(
    "mergeRevealPage treats an empty inclusions list as a fallback rather than a clearing",
    mergeRevealPage({ inclusions: [] } as unknown as FdRevealPageDoc).inclusions.length === 0
  );

  // ---- The absences stay absences in the fallback. ---------------------
  const fallback = mergeRevealPage(null);
  for (const [label, text] of [
    ["the photograph count", fallback.photography.noCountPromise],
    ["the delivery deadline", fallback.photography.noTurnaroundPromise],
    ["the quotation note", fallback.quoteNote],
  ] as const) {
    ok(
      `the gender reveal fallback for ${label} now contains a currency figure: "${text.slice(0, 70)}". ` +
        "Nothing has been priced for this service and the page's whole shape depends on saying so.",
      !/[$€£]\s?\d/.test(text)
    );
  }

  // ---- No payment terms were quietly copied from the proposal. ---------
  ok(
    "the gender reveal page schema now carries a deposit or payment split. No terms have EVER " +
      "been agreed for this service; the proposal's 25/75 was supplied for the proposal and does " +
      "not transfer. Copying it here invents a commitment.",
    !/name:\s*"\w*(?:[Dd]eposit|[Bb]alance|[Pp]ercent)\w*"/.test(revealSchema)
  );

  // ---- The projection names the schema's real fields. ------------------
  {
    const schemaFields = [...revealSchema.matchAll(/name:\s*"([a-zA-Z]+)"/g)]
      .map((m) => m[1])
      .filter(
        (n) =>
          ![
            "flyingDressRevealPage",
            "fdRevealTheme",
            "secret", "included", "mechanism", "themes", "how", "photos", "practical",
            "id", "label", "detail", "name",
          ].includes(n)
      );
    const projection =
      /_type == "flyingDressRevealPage"\]\[0\]\{([\s\S]*?)\n    \}`/.exec(fetchers)?.[1] ?? "";
    const projected = new Set([...projection.matchAll(/[a-zA-Z]+/g)].map((m) => m[0]));
    const groqWords = new Set([
      "decorations", "image", "asset", "url", "src", "alt", "id", "name",
      "description", "title", "detail", "label", "themes",
    ]);

    ok(
      "the gender reveal GROQ projection could not be found in src/sanity/fetchers.ts",
      projection.trim().length > 50
    );
    ok(
      `only ${schemaFields.length} field names were read out of the gender reveal schema, so the ` +
        "comparison below proves little. It defines more than twenty.",
      schemaFields.length >= 20
    );
    for (const field of schemaFields) {
      ok(
        `the gender reveal schema defines "${field}" but the GROQ projection never asks for it, ` +
          "so anything typed into it is silently ignored",
        projected.has(field)
      );
    }
    for (const word of projected) {
      if (groqWords.has(word)) continue;
      ok(
        `the gender reveal GROQ projection asks for "${word}", which is not a field on the schema`,
        schemaFields.includes(word)
      );
    }
  }
}

// ---------------------------------------------------------------------------
// THE CREATOR, EDITORIAL AND BRAND SHOOTS PAGE.
//
// The owner's October 2026 creator brief set FOUR money facts and warned about
// THREE things not to overstate. Every guard below defends one of them, and
// every one was proven by breaking it and watching it go red before it was
// left in place.
//
// THE BLOCK SITS ABOVE THE VERDICT ON PURPOSE. A previous guard block in this
// file was appended below `process.exit(1)` and never ran at all: three
// break-tests came back green and the mistake was invisible. Anything added
// here goes above this line.
// ---------------------------------------------------------------------------
{
  const creatorsSrc = readFileSync("src/content/flyingDressCreators.ts", "utf8");
  const pageSrc = readFileSync(
    "src/app/flying-dresses/_components/CreatorShootsPage.tsx",
    "utf8"
  );
  const reelSrc = readFileSync(
    "src/app/flying-dresses/_components/ProductionReel.tsx",
    "utf8"
  );

  // 1. THE DISCOUNTED HOUR IS DERIVED, NOT TYPED.
  //
  // The brief gave both the rate and the discounted figure. The single most
  // likely way this page rots is the owner changing $150 and leaving a
  // hand-typed $135 behind it, so the arithmetic is checked against the
  // brief's own stated answer.
  //
  // Proven by: changing ROOFTOP_HOURLY_USD to 200 (red here), and by
  // replacing the body of discountedHourCents() with a flat `return 13500`
  // (red on the derivation tests below, which is the point of parameterising
  // it — the same break-test against the OLD unparameterised assertion came
  // back green, and that is how this guard got rewritten).
  ok(
    `the rooftop rate has moved off the owner's brief: ROOFTOP_HOURLY_USD is ${ROOFTOP_HOURLY_USD}, the brief says 150`,
    ROOFTOP_HOURLY_USD === 150
  );
  ok(
    `the additional-hour discount has moved off the brief: ${ADDITIONAL_HOUR_DISCOUNT_PERCENT}%, the brief says 10%`,
    ADDITIONAL_HOUR_DISCOUNT_PERCENT === 10
  );
  ok(
    `the deposit has moved off the brief: ${DEPOSIT_PERCENT}%, the brief says 25%`,
    DEPOSIT_PERCENT === 25
  );
  ok(
    `additionalHourCents() returns ${additionalHourCents()}, but 10% off $150 is 13500 cents ($135), which is the figure the owner's brief states`,
    additionalHourCents() === 13500
  );
  // THE DERIVATION ITSELF, asked about figures that are NOT $150.
  //
  // The first version of this test compared additionalHourCents() against the
  // same arithmetic written out again, and replacing the function body with a
  // flat `return 13500` left it green: at $150 and 10% the hard-coded answer
  // and the correct one are the same number, so the assertion was restating
  // the implementation rather than testing it. CLAUDE.md §4, caught by running
  // the break-test instead of assuming it.
  //
  // discountedHourCents() takes the rate as an argument precisely so this can
  // ask about rates the page does not use. A hard-coded return now fails.
  for (const [full, expected] of [
    [15000, 13500], // the brief's own figures: $150 -> $135
    [20000, 18000],
    [9999, 8999], // rounds the discount, not the result
    [100, 90],
  ] as const) {
    ok(
      `discountedHourCents(${full}) returned ${discountedHourCents(full)}, not ${expected} — the discount is not being derived from the figure it is given`,
      discountedHourCents(full) === expected
    );
  }
  for (const [total, expected] of [
    [42000, 10500],
    [15000, 3750],
    [333, 83], // one rounding, half up
  ] as const) {
    ok(
      `depositOnCents(${total}) returned ${depositOnCents(total)}, not ${expected}`,
      depositOnCents(total) === expected
    );
  }
  ok(
    "additionalHourCents() does not agree with the shared discount function, so the page and the quote can disagree",
    additionalHourCents() === discountedHourCents(firstHourCents())
  );

  // 2. THE QUOTE IS INTEGER CENTS WITH ONE ROUNDING, AND REFUSES NONSENSE.
  //
  // CLAUDE.md §5. Proven by making rooftopQuote() accept a fractional hour
  // (red) and by returning a float total (red).
  {
    const three = rooftopQuote(3);
    ok("rooftopQuote(3) returned nothing for a perfectly ordinary booking", three !== null);
    if (three) {
      ok(
        `rooftopQuote(3) totals ${three.totalCents}, but one hour at 15000 plus two at 13500 is 42000`,
        three.totalCents === 42000
      );
      ok(
        `rooftopQuote(3) deposit is ${three.depositCents}, but 25% of 42000 is 10500`,
        three.depositCents === 10500
      );
      ok(
        "rooftopQuote() is returning a fractional number of cents, so a figure on the page can print a third of a penny",
        Number.isInteger(three.totalCents) && Number.isInteger(three.depositCents)
      );
      ok(
        "rooftopQuote() deposit and balance do not add back up to the total",
        three.depositCents + three.balanceCents === three.totalCents
      );
    }
    ok(
      "rooftopQuote() accepts a half hour, inventing a part-hour rate the owner has never set",
      rooftopQuote(1.5) === null
    );
    ok("rooftopQuote() accepts zero or negative hours", rooftopQuote(0) === null && rooftopQuote(-2) === null);
    const one = rooftopQuote(1);
    ok(
      "a single hour is not quoted at the plain hourly rate, but the brief says there is no minimum booking",
      one !== null && one.totalCents === 15000
    );
  }

  // 3. NO PRICE IS TYPED INTO THE PAGE OR THE COPY.
  //
  // Every figure a visitor reads comes through the computed display strings.
  // A literal dollar amount in either file would survive the owner changing
  // the rate, which is precisely the drift this page is built to avoid.
  //
  // Proven by: writing "$135 per additional hour" into the hero (red).
  for (const [label, src] of [
    ["CreatorShootsPage.tsx", stripComments(pageSrc)],
    ["flyingDressCreators.ts", stripComments(creatorsSrc)],
  ] as const) {
    const literal = src.match(/\$\d[\d,.]*/);
    ok(
      `${label} types a price literal (${literal?.[0]}) into text a visitor reads — it must come from the computed display strings so it follows the rate`,
      literal === null
    );
  }

  // 4. THE NINE PYRAMIDS, AND NOT THREE.
  //
  // The owner was explicit: the rooftop overlooks all nine pyramids of the
  // plateau and must not be described as simply overlooking the three main
  // ones. Proven by rewriting the venue lede to say "the three pyramids" (red).
  const creatorsCopy = stripComments(creatorsSrc) + stripComments(pageSrc);
  ok(
    "the creator page no longer says the rooftop overlooks all NINE pyramids, which is the positioning the owner's brief asked for by name",
    /nine pyramids/i.test(creatorsCopy)
  );
  ok(
    'the creator page describes the view as "the three pyramids", which is the exact reduction the owner\'s brief forbade',
    !/\bthe three (main )?pyramids\b/i.test(creatorsCopy)
  );

  // 5. THE PREPARATION ROOM IS NEVER AN INCLUSION.
  //
  // The owner named a five-star hotel room AND said its inclusion conditions
  // must be verified and not assumed for every booking. So it may appear, and
  // it may not appear in the list of what the hourly rate covers.
  //
  // Proven by moving the room into rooftopAccess.covers (red).
  ok(
    "the preparation room has been moved into what the hourly rate covers, but the owner's own brief says its inclusion conditions are unverified",
    !rooftopAccess.covers.some((line) => /hotel room|five-star|preparation room/i.test(line))
  );
  ok(
    "the preparation room is described without the condition that it is not automatically included",
    /not automatically included/i.test(creatorsVenue.preparationRoom)
  );

  // 6. THE DISCOUNT NEVER REACHES THE OPTIONAL SERVICES.
  //
  // The brief: "do not apply the additional-hour discount to optional
  // services". rooftopQuote() has no way to see them, and the page says so.
  // Proven by deleting optionalServicesNote from the terms section (red).
  ok(
    "the page no longer states that the additional-hour discount does not apply to the optional services, which the brief required",
    /does not apply to them/i.test(bookingTerms.optionalServicesNote) &&
      pageSrc.includes("optionalServicesNote")
  );
  ok(
    "an optional service has acquired a published price, but every one of them is quoted separately",
    !optionalServices.some((s) => /\$\d/.test(s.detail))
  );

  // 7. NO INVENTED TERMS.
  //
  // The brief forbade inventing cancellation policies, refund conditions,
  // overtime rules and restrictions. The record of their absence is what
  // proves the silence is deliberate. Proven by deleting termsNotSet (red).
  ok(
    "the record saying no cancellation policy, refund conditions or overtime rate has been set is gone from the creator page",
    /cancellation policy/i.test(bookingTerms.termsNotSet) &&
      /none has been set/i.test(bookingTerms.termsNotSet) &&
      pageSrc.includes("termsNotSet")
  );

  // 8. THE FOOTAGE IS REALLY THERE, AND REALLY SILENT.
  //
  // THE CLIPS LIVE ON THE MUSIC PAGE, NOT THIS ONE. They were briefly put on
  // the creator page, which was the wrong page: a DJ set is not the evidence
  // a fashion label or an agency is looking for, and this site already has a
  // complete page for DJs and music. The owner said so and they moved. The
  // guards travelled with them and now read the music component.
  //
  // Each clip claims three files. A path typo would render a dead poster and
  // a video that never starts, and nothing else would notice.
  //
  // THE AUDIO TEST IS THE IMPORTANT ONE. The clips were filmed at a live DJ
  // set, so their original audio is someone else's recorded music. They were
  // encoded without an audio track rather than muted in the player, because a
  // muted <video> still ships the soundtrack to every visitor.
  //
  // Proven by: pointing one clip at a missing file (red), and by re-encoding
  // one clip with its audio track left in (red).
  ok("the creator page lists no production clips at all", productionClips.length > 0);
  for (const clip of productionClips) {
    for (const [what, href] of [
      ["mp4", clip.mp4],
      ["webm", clip.webm],
      ["poster", clip.poster],
    ] as const) {
      ok(
        `production clip "${clip.id}" points at a ${what} that is not in public${href}`,
        existsSync(`public${href}`)
      );
    }
    const mp4 = `public${clip.mp4}`;
    if (existsSync(mp4)) {
      const bytes = readFileSync(mp4);
      // An MP4 names each track's handler in an 'hdlr' box: 'soun' is audio.
      ok(
        `production clip "${clip.id}" still carries an audio track. It was filmed at a live DJ set, so that audio is third-party recorded music being shipped to every visitor`,
        bytes.indexOf("soun", 0, "latin1") < 0
      );
      // The codec the player asks canPlayType about must be the codec the
      // file actually is. Same failure, and same fix, as the home page hero.
      const at = bytes.indexOf("avcC", 0, "latin1");
      const codec =
        at < 0
          ? null
          : `avc1.${[...bytes.subarray(at + 5, at + 8)].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
      ok(`production clip "${clip.id}" has no readable avcC box`, codec !== null);
      if (codec) {
        ok(
          `ProductionReel asks the browser about a codec clip "${clip.id}" is not — the file is ${codec}, and no canPlayType call in the component asks about it, so a decoder that refuses this profile is handed it anyway`,
          new RegExp(`codecs=\\s*\\\\?["']${codec.replace(".", "\\.")}`).test(stripComments(reelSrc))
        );
      }
    }
  }
  // The clips are decoration and must not cost a visitor who never sees them.
  // Proven by removing preload="none" (red) and the observer (red).
  ok(
    "ProductionReel fetches its clips eagerly — four files at well over a megabyte each, for a visitor who may never scroll to them",
    /preload="none"/.test(reelSrc) && /IntersectionObserver/.test(reelSrc)
  );
  ok(
    "ProductionReel ignores reduced motion or Save-Data, so a looping clip plays for somebody who asked for neither",
    /prefers-reduced-motion/.test(reelSrc) && /saveData/.test(reelSrc)
  );

  // 9. NO SENTENCE IS PRINTED TWICE.
  //
  // The terms card originally reused rooftopAccess.lede, which put the same
  // three lines on the page twice, two sections apart. It read exactly like
  // the copy-paste it was, and only looking at the rendered page caught it.
  //
  // Proven by pointing bookingTerms.hourly back at rooftopAccess.lede (red).
  {
    const visible: string[] = [
      creatorsVenue.lede,
      creatorsVenue.preparationRoom,
      creatorsVenue.dependency,
      ...creatorsVenue.points.flatMap((p) => [p.title, p.detail]),
      rooftopAccess.lede,
      rooftopAccess.excludes,
      ...rooftopAccess.covers,
      bookingTerms.hourly,
      bookingTerms.noMinimum,
      bookingTerms.additionalHours,
      bookingTerms.deposit,
      bookingTerms.optionalServicesNote,
      bookingTerms.termsNotSet,
      ...audiences.flatMap((a) => [a.detail, ...a.uses]),
      ...optionalServices.map((s) => s.detail),
      ...creatorSteps.flatMap((s) => [s.title, s.detail]),
      ...creatorFaqs.flatMap((f) => [f.question, f.answer]),
    ];
    const seen = new Map<string, number>();
    for (const line of visible) {
      const key = line.trim().toLowerCase();
      seen.set(key, (seen.get(key) ?? 0) + 1);
    }
    for (const [key, count] of seen) {
      ok(
        `the creator page prints the same sentence ${count} times: "${key.slice(0, 70)}"`,
        count === 1
      );
    }
  }

  // 10. THE DJ FOOTAGE IS ON THE DJ PAGE, AND NOT ON THIS ONE.
  //
  // Proven by putting <ProductionReel> back into CreatorShootsPage (red) and
  // by removing it from MusicProductionPage (red).
  {
    const musicSrc = stripComments(
      readFileSync("src/app/flying-dresses/_components/MusicProductionPage.tsx", "utf8")
    );
    ok(
      "the rooftop production clips are not on the music page, which is the page that sells a filmed DJ set",
      /<ProductionReel/.test(musicSrc) && /productionClips/.test(musicSrc)
    );
    ok(
      "the DJ production clips are back on the creator page. A filmed DJ set is not the evidence a fashion label or an agency is looking for, and the DJ page already exists",
      !/<ProductionReel/.test(stripComments(pageSrc))
    );
  }

  // 11. THE GENERATED SCENES ARE LABELLED WHEREVER THEY APPEAR.
  //
  // The creator page is the only page on this site built around kind
  // "reference" imagery. The slot-level guards below this block require the
  // credit; this one requires the PAGE to render it, because a credit nothing
  // prints is a note to ourselves.
  //
  // Proven by dropping the credit from the gallery caption builder (red) and
  // by removing the Scene credit prop from the hero (red).
  ok(
    "the creator page renders its frames without routing credits through visibleCredit(), so " +
      "the switch that decides whether a caption prints cannot reach them",
    /credit=\{visibleCredit\(hero\)/.test(pageSrc) && /visibleCredit\(e\.slot\)/.test(pageSrc)
  );
  ok(
    "the creator page intro claims a client session for frames that are generated. It may " +
      "describe the place; it may not describe them as work that was photographed",
    !/\bclient session\b|\bpast campaign\b|\bwe photographed these\b/i.test(pageSrc)
  );

  // 12. THE PAGE IS ACTUALLY WIRED UP.
  //
  // The composition can be perfect and unreachable. Proven by reverting the
  // route to render ExperienceDetail for this category (red).
  {
    const route = stripComments(
      readFileSync("src/app/flying-dresses/creative/[slug]/page.tsx", "utf8")
    );
    ok(
      "the creative route no longer renders CreatorShootsPage, so the upgraded page is in the repository and not on the site",
      /category\.id === "creators"/.test(route) && /<CreatorShootsPage/.test(route)
    );
  }
}


// ---------------------------------------------------------------------------
// THE SITEMAP'S DATES ARE REAL, OR ABSENT.
//
// Every URL in this sitemap used to carry `new Date().toISOString()`, so with
// revalidate = 3600 the whole brand claimed to have changed within the last
// hour, every hour, forever. Google uses lastmod only where it is
// consistently accurate; a site that reports everything as always-just-changed
// teaches the crawler to ignore the field here, including on the pages where
// it was true. A wrong date is worse than no date.
//
// This runs the real handler and parses the real XML rather than grepping the
// source, because the bug was in a template literal and a grep for "lastmod"
// would have passed on the broken version just as happily as on the fixed one.
//
// PROVEN by restoring the single generated timestamp (red on the stale-date
// test), and by dropping the lastmod from the story entries (red on the
// stories test).
{
  const { GET } = await import("../src/app/flying-dresses/sitemap.xml/route.js");
  const xml = await (GET() as Response).text();

  const blocks = [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].map((m) => m[1]);
  ok("the Flying Dresses sitemap generated no URLs at all", blocks.length > 0);

  const dated = blocks.filter((b) => /<lastmod>/.test(b));
  const now = Date.now();

  // 1. NOTHING CLAIMS TO HAVE CHANGED JUST NOW. Every real date on this site
  //    is a story's publishedAt or updatedAt, none of which is today.
  for (const b of dated) {
    const loc = b.match(/<loc>([^<]*)<\/loc>/)?.[1] ?? "?";
    const when = new Date(b.match(/<lastmod>([^<]*)<\/lastmod>/)?.[1] ?? "").getTime();
    ok(
      `the sitemap says ${loc} changed within the last hour, which is the generated-timestamp bug: ` +
        "it reports every page as always-just-edited and costs the field its credibility",
      Number.isFinite(when) && now - when > 3_600_000
    );
  }

  // 2. THE PAGES THAT DO KNOW THEIR DATE STILL PUBLISH IT. Deleting lastmod
  //    everywhere would pass test 1 and lose a real signal, so the stories,
  //    which are the only URLs with a genuine edit date, must carry one.
  for (const story of liveStories()) {
    const entry = blocks.find((b) => b.includes(`/stories/${story.slug}<`));
    ok(`the sitemap is missing the story "${story.slug}" entirely`, entry !== undefined);
    if (!entry) continue;
    const got = entry.match(/<lastmod>([^<]*)<\/lastmod>/)?.[1];
    const want = new Date(story.updatedAt ?? story.publishedAt).toISOString();
    ok(
      `the story "${story.slug}" publishes lastmod ${got ?? "(none)"} rather than its own ` +
        `${story.updatedAt ? "updatedAt" : "publishedAt"} of ${want}`,
      got === want
    );
  }

  // 3. A PAGE WITH NO KNOWN DATE SAYS NOTHING. The products and listings have
  //    no edit date anywhere in the content files, so inventing one for them
  //    is the original bug in a smaller coat.
  const undatedWithLastmod = blocks.filter(
    (b) => !/\/stories\//.test(b) && /<lastmod>/.test(b)
  );
  ok(
    `${undatedWithLastmod.length} sitemap entries publish a lastmod for a page whose edit date ` +
      "the content layer does not actually record",
    undatedWithLastmod.length === 0
  );
}


// ---------------------------------------------------------------------------
// URL CONSOLIDATION, from Search Console rather than from reading the code.
//
// Two bugs that no amount of inspecting this repository had surfaced, because
// both are invisible until something external crawls the site. The owner's
// three-month export on 1 November 2026 showed them immediately.
//
//   1. The whole brand indexed TWICE, at /x and at /flying-dresses/x, with
//      the two competing. /packages had 26 impressions against
//      /flying-dresses/packages' 12; /rentals 53 against 2.
//   2. The previous site's URLs 404ing while still taking clicks: /blog-post1
//      6 clicks and 37 impressions, /about-us 2 and 41.
//
// The logic lives in content/flyingDressRedirects.ts rather than in proxy.ts
// because the proxy is edge-runtime and out of reach of this script
// (CLAUDE.md §6), so the decisions are tested here directly.
// ---------------------------------------------------------------------------
{
  const proxySrc = stripComments(readFileSync("src/proxy.ts", "utf8"));

  // 1. THE LONG FORM RESOLVES TO THE SHORT FORM.
  //
  // Proven by making canonicalFlyingDressPath return null for everything
  // (red), and by making it return the path unchanged (red on the loop test).
  for (const [long, short] of [
    ["/flying-dresses", "/"],
    ["/flying-dresses/", "/"],
    ["/flying-dresses/wardrobe", "/wardrobe"],
    ["/flying-dresses/stories/how-a-flying-dress-flies", "/stories/how-a-flying-dress-flies"],
    ["/flying-dresses/celebrations/marriage-proposals", "/celebrations/marriage-proposals"],
    ["/flying-dresses/packages/", "/packages"],
  ] as const) {
    ok(
      `canonicalFlyingDressPath("${long}") returned ${JSON.stringify(canonicalFlyingDressPath(long))}, not "${short}" — the duplicate URL stays indexed`,
      canonicalFlyingDressPath(long) === short
    );
  }

  // A path that is ALREADY canonical must not be redirected, or the domain
  // redirects its own real URLs.
  for (const already of ["/", "/wardrobe", "/stories", "/celebrations/gender-reveals", "/about"]) {
    ok(
      `canonicalFlyingDressPath("${already}") wants to redirect a URL that is already canonical`,
      canonicalFlyingDressPath(already) === null
    );
  }

  // 1b. ASSETS ARE NOT REDIRECTED.
  //
  // Each brand has its own icon.png and apple-icon.png, and Next serves them
  // at the route segment they sit in. Redirecting /flying-dresses/icon.png to
  // /icon.png found EGYPT EYE's icon, answered 200, and put the travel
  // brand's favicon on the Flying Dresses site. The status code was green and
  // the bytes were wrong.
  //
  // Proven by deleting the extension guard from canonicalFlyingDressPath: red.
  for (const asset of [
    "/flying-dresses/icon.png",
    "/flying-dresses/apple-icon.png",
    "/flying-dresses/sitemap.xml",
    "/flying-dresses/robots.txt",
  ]) {
    ok(
      `canonicalFlyingDressPath("${asset}") redirects an ASSET. It would resolve against the other ` +
        "brand's file of the same name, answer 200, and serve the wrong bytes",
      canonicalFlyingDressPath(asset) === null
    );
  }
  // And the two icons really are different files, which is the only reason
  // the bug above was visible at all.
  {
    const fd = statSync("src/app/flying-dresses/icon.png").size;
    const eye = statSync("src/app/icon.png").size;
    ok(
      `both brands' icon.png are now ${fd} bytes, so nothing would reveal one being served for the other`,
      fd !== eye
    );
  }

  // 2. NO REDIRECT LOOP. This is the one that would take the site down, so it
  //    is tested as a property rather than on a handful of examples: whatever
  //    the function returns must itself be a destination, not another
  //    redirect. Proven by making it return the path unchanged: red.
  for (const long of [
    "/flying-dresses",
    "/flying-dresses/wardrobe",
    "/flying-dresses/stories/a-day-in-fayoum",
    "/flying-dresses/rentals/dress-rental",
  ]) {
    const once = canonicalFlyingDressPath(long);
    ok(`canonicalFlyingDressPath("${long}") returned nothing`, once !== null);
    if (once === null) continue;
    ok(
      `REDIRECT LOOP: "${long}" redirects to "${once}", which redirects again to ` +
        `"${canonicalFlyingDressPath(once)}"`,
      canonicalFlyingDressPath(once) === null
    );
    ok(
      `REDIRECT LOOP: "${long}" redirects to "${once}", which is itself a legacy redirect to ` +
        `"${legacyFlyingDressRedirect(once)}"`,
      legacyFlyingDressRedirect(once) === null
    );
  }

  // 3. THE FOUR URLS SEARCH CONSOLE SHOWS WITH REAL TRAFFIC.
  //
  // Named individually rather than spot-checked, because each one is a
  // measured number of clicks a quarter and a regression on any of them is a
  // regression on a known figure.
  //
  // Proven by deleting the /about-us entry from the map: red.
  for (const [from, to, why] of [
    ["/about-us", "/about", "2 clicks, 41 impressions a quarter"],
    ["/blog-post1", "/stories", "6 clicks, 37 impressions a quarter — the most-clicked legacy URL"],
    ["/blog-post5", "/stories", "1 click, 16 impressions a quarter"],
    ["/blog", "/stories", "3 impressions a quarter at position 2"],
    ["/about-us/", "/about", "the trailing-slash form of the same URL"],
    ["/blog-post12", "/stories", "the old blog numbered its posts and Google may hold others"],
    ["/blog/some-old-post", "/stories", "the old blog's child URLs"],
  ] as const) {
    ok(
      `legacyFlyingDressRedirect("${from}") returned ${JSON.stringify(legacyFlyingDressRedirect(from))}, not "${to}" — that URL 404s and it is worth ${why}`,
      legacyFlyingDressRedirect(from) === to
    );
  }

  // And a live URL must never be mistaken for a legacy one.
  for (const live of ["/stories", "/about", "/wardrobe", "/stories/rooftop-or-dunes", "/"]) {
    ok(
      `legacyFlyingDressRedirect("${live}") wants to redirect a page that exists`,
      legacyFlyingDressRedirect(live) === null
    );
  }

  // 4. THE PROXY ACTUALLY CALLS THEM.
  //
  // The functions can be perfect and unreachable. Proven by removing each
  // call from proxy.ts in turn: red.
  ok(
    "proxy.ts no longer redirects the long-form /flying-dresses/* URLs, so the brand is served at " +
      "two addresses again",
    /canonicalFlyingDressPath\(/.test(proxySrc)
  );
  ok(
    "proxy.ts no longer maps the previous site's URLs, so /blog-post1 and /about-us 404 again",
    /legacyFlyingDressRedirect\(/.test(proxySrc)
  );
  ok(
    "proxy.ts still passes /flying-dresses/* straight through, which is the duplicate-URL bug",
    !/pathname\.startsWith\(`\$\{FLYING_DRESSES_BASE\}\/`\)\)\s*\{\s*return NextResponse\.next/.test(
      proxySrc
    )
  );
}


// ---------------------------------------------------------------------------
// THE EMAIL-SIGNATURE LOGOS.
//
// Two files under public/images/ are served to the open internet and pasted
// into the owner's HTML email signature: the normal mark, and a light variant
// for dark-mode clients.
//
// NOTHING IN THIS REPOSITORY LINKS TO EITHER, which is why they need a guard.
// They look like orphans to anyone tidying public/, and the only person who
// would notice one going missing is whoever receives an email with a broken
// image in it. The owner has no terminal (CLAUDE.md §2) and would learn about
// it from a client.
//
// WHY THE LIGHT VARIANT EXISTS. Both tones in this logo are the SAME brown:
// the wordmark is #725047 at full alpha and the "Egypt" script is the same
// brown at 36% alpha, which composites over white as rose-gold. On a dark
// background that made the wordmark 2.25:1 against Gmail's #202124, which is
// unreadable. The light variant is the identical artwork recoloured to
// #f0ddd5, which measures 12.04:1 there.
//
// Read out of the PNG header rather than from filenames, because the two ways
// this breaks are both invisible in a file listing: a re-export flattened onto
// white, which looks right in an email on a white background and shows a white
// box everywhere else; and a resize down to something soft on a retina screen.
//
// PNG layout: 8-byte signature, then the IHDR chunk (4-byte length, 4-byte
// type), so IHDR's 13 bytes of data start at offset 16 — width at 16, height
// at 20, bit depth at 24, COLOUR TYPE at 25. Colour type 6 is truecolour with
// alpha, 4 is greyscale with alpha, 3 is a palette whose transparency lives in
// a separate tRNS chunk.
//
// WHAT THIS CANNOT SEE, stated rather than implied: it does not decode pixels,
// so it cannot confirm the light variant is actually light. `sharp` does not
// resolve from this repository and shelling out to ImageMagick would put a
// system binary in the middle of the offline check suite. What it can do is
// refuse the realistic version of that mistake, which is one file being copied
// over the other; a genuine recolour to the wrong tone would still get through
// and has to be looked at.
//
// Proven by: deleting each file (red), flattening one onto white with
// `-background white -alpha remove` (red on alpha), resizing one to 200px
// wide (red on width), pasting the untrimmed 1563x1563 original over one (red
// on aspect), and copying the dark file over the light one (red on the
// duplication test).
{
  const LOGOS = [
    ["public/images/flying-dresses-egypt-logo.png", "the normal mark"],
    ["public/images/flying-dresses-egypt-logo-light.png", "the dark-mode light variant"],
  ] as const;

  for (const [path, label] of LOGOS) {
    ok(
      `${path} is gone. It is ${label} for the owner's email signature and nothing in this ` +
        "repository links to it, so only an email recipient would ever notice",
      existsSync(path)
    );
    if (!existsSync(path)) continue;

    const png = readFileSync(path);
    ok(
      `${path} is not a PNG any more`,
      png.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    );
    const width = png.readUInt32BE(16);
    const height = png.readUInt32BE(20);
    const colourType = png[25];
    const hasAlpha = colourType === 6 || colourType === 4 || png.includes(Buffer.from("tRNS"));
    ok(
      `${path} has lost its transparency (PNG colour type ${colourType}, no tRNS). Flattened onto ` +
        "white it looks correct in an email on a white background and shows a white box on every " +
        "other background, which for the light variant is every background it is for",
      hasAlpha
    );
    ok(
      `${path} is ${width}x${height}. An email signature displays this around 200 to 240px wide, ` +
        "so it needs to be stored at roughly twice that to stay sharp on a retina screen",
      width >= 400 && width <= 1200
    );
    ok(
      `${path} is ${png.length} bytes, which is heavy for an image that loads on every email open`,
      png.length <= 200_000
    );
    // The logo is a wordmark over a script and much wider than it is tall. A
    // square or portrait file means somebody pasted back the untrimmed
    // original, which is 1563x1563 and 96% empty space.
    ok(
      `${path} is ${width}x${height}, which is not the wordmark's shape. The untrimmed original is ` +
        "square and almost entirely empty; this file should be the trimmed logo",
      width > height * 1.8
    );
  }

  // THE TWO MUST NOT BE THE SAME FILE.
  //
  // The realistic failure is somebody copying one over the other, which leaves
  // the signature looking perfect in whichever mode they happened to test and
  // invisible in the other. Byte equality catches exactly that.
  if (LOGOS.every(([path]) => existsSync(path))) {
    const [dark, light] = LOGOS.map(([path]) => readFileSync(path));
    ok(
      "the two email-signature logos are byte-identical, so one has been copied over the other and " +
        "the signature is unreadable in either light or dark mode depending on which survived",
      !dark.equals(light)
    );
    // Same artwork at the same size, so a mismatch means they have drifted
    // apart and will not sit interchangeably in one signature's markup.
    const dims = (b: Buffer) => `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`;
    ok(
      `the two email-signature logos are ${dims(dark)} and ${dims(light)}. They are the same artwork ` +
        "and swap into the same <img> width and height, so they have to match",
      dims(dark) === dims(light)
    );
  }
}


// ---------------------------------------------------------------------------
// A PRICED ADD-ON DOES NOT SAY IT HAS NO PRICE.
//
// Five of these were "price on request" until the owner sent figures on 2
// November 2026, and the sentences beside them said so in words: "Price on
// request, because it is quoted per booking", "the cost is on request",
// "Charged on top of the shoot, on request". Setting priceUsd without
// rewriting those left the table printing "$35" in one column and "Price on
// request" in the next, which is not a cosmetic problem: a customer reading
// the sentence rather than the number does not know what they owe.
//
// Proven by putting "Price on request" back into the professional-video
// detail while it carries $35: red.
for (const addOn of addOns) {
  if (addOn.priceUsd === null) continue;
  const prose = `${addOn.detail} ${addOn.homeNote}`;
  const claim = prose.match(/\bon request\b|\bprice on request\b|\bquoted per booking\b/i);
  ok(
    `add-on "${addOn.id}" prints $${addOn.priceUsd} and its own copy still says "${claim?.[0]}". ` +
      "The table shows the figure in one column and denies it in the next",
    claim === null
  );
}

// AND THE UNIT SURVIVES THE SANITY MERGE.
//
// CLAUDE.md §3, in the shape it usually takes: mergeAddOns rebuilds the object
// from the Studio document rather than spreading the local one, so a field
// added to content/flyingDresses.ts and not added to the merge silently
// becomes undefined the moment an add-on document exists in the dataset.
//
// It matters for exactly one add-on and it matters a lot: accessories are $5
// EACH, and "$5" printed beside the word "Accessories" reads as five dollars
// for all thirteen of them.
//
// Run over a REAL document set rather than asserted against the source, so a
// merge that drops the field fails here even though the local data still has
// it. Proven by deleting the `priceUnit: l?.priceUnit` line from
// mergeAddOns: red.
{
  const priced = addOns.filter((a) => a.priceUnit);
  ok(
    "no add-on carries a priceUnit any more, so the guard below is checking nothing. Accessories " +
      "were the reason it exists",
    priced.length > 0
  );
  const docs = addOns.map((a, i) => ({
    addOnId: a.id,
    label: a.label,
    priceUsd: a.priceUsd,
    priceIsFrom: a.fromPrice,
    homeNote: a.homeNote,
    detail: a.detail,
    order: i,
  }));
  const merged = mergeAddOns(docs);
  for (const a of priced) {
    const after = merged.find((m) => m.id === a.id);
    ok(
      `add-on "${a.id}" is $${a.priceUsd} per ${a.priceUnit}, but the Sanity merge returns it with ` +
        `priceUnit ${JSON.stringify(after?.priceUnit)}. Published, it reads as $${a.priceUsd} for all of them`,
      after?.priceUnit === a.priceUnit
    );
  }
  // And the unit has to reach the page, not just the data.
  // The first version of this searched the page for "priceUnit" and passed on
  // a page where the conditional had been replaced with `false ?` — because
  // the identifier still appeared inside the branch that no longer ran. It has
  // to see the test AND the output.
  {
    const pricing = stripComments(readFileSync("src/app/flying-dresses/packages/page.tsx", "utf8"));
    ok(
      "the pricing page no longer branches on priceUnit, so the per-piece figure prints as a flat price",
      /addOn\.priceUnit\s*\?/.test(pricing)
    );
    ok(
      'the pricing page branches on priceUnit but never prints "per <unit>", so $5 per piece renders as $5',
      /per \{addOn\.priceUnit\}/.test(pricing)
    );
  }
}


// ---------------------------------------------------------------------------
// THE DAY AROUND THE SHOOT.
//
// Two shoots now carry a `tourItinerary`, and they are priced in opposite
// ways: Fayoum's nine-hour excursion is a $75-per-person upgrade, the Ain
// Sokhna yacht day's activities are already inside its $399. The field
// distinguishes them with a number against null.
//
// NULL HERE DOES NOT MEAN WHAT NULL MEANS ON priceUsd, where it is "price on
// request". That collision is the whole risk: a reader who sees no figure on
// the yacht itinerary must not conclude the activities cost extra and will be
// quoted later. So the page has to SAY which case it is in words, and these
// guards check the words and not just the data.
// ---------------------------------------------------------------------------
{
  const detail = stripComments(
    readFileSync("src/app/flying-dresses/experiences/[slug]/page.tsx", "utf8")
  );

  ok(
    "no package carries a tourItinerary, so the two shoots that sit inside a whole excursion are " +
      "back to describing only the photoshoot",
    packages.some((pkg) => pkg.tourItinerary)
  );

  for (const pkg of packages) {
    const tour = pkg.tourItinerary;
    if (!tour) continue;

    ok(`${pkg.slug}: the tour itinerary has no steps in it`, tour.steps.length > 0);
    ok(
      `${pkg.slug}: a tour step is blank or near enough`,
      tour.steps.every((step) => step.trim().length > 8)
    );
    // AN UPGRADE WITH NO FIGURE MUST STILL READ AS AN UPGRADE.
    //
    // This is the state that broke the first version of the field, which had
    // only "a number" and "included" and used null for the second. The yacht
    // activities are an upgrade whose price is not set, and with the old
    // shape that was indistinguishable from free.
    //
    // So where no figure exists, the words have to carry it: the lede or the
    // duration note must say the day CHANGES, and the renderer prints
    // "Quoted on request" rather than nothing at all.
    if (tour.supplement.kind === "upgrade" && tour.supplement.usd === null) {
      ok(
        `${pkg.slug}: the tour is an upgrade with no price set, and nothing in its own copy says the ` +
          "day is different from the one already paid for. With no figure beside it, it reads as free",
        /\badd\b|\badds\b|\bupgrade\b|\bextra\b|\bon top\b|\bbecomes\b/i.test(
          `${tour.lede} ${tour.durationNote} ${tour.heading}`
        )
      );
    }
    ok(`${pkg.slug}: the tour itinerary has no heading`, tour.heading.trim().length > 0);
    ok(
      `${pkg.slug}: the tour itinerary has no lede, so the steps arrive with nothing saying what they are`,
      tour.lede.trim().length > 40
    );

    // THE UPGRADE PRICE IS PER PERSON AND MUST NOT CONTRADICT THE SHOOT'S OWN.
    if (tour.supplement.kind === "upgrade" && tour.supplement.usd !== null) {
      const usd = tour.supplement.usd;
      ok(
        `${pkg.slug}: the tour upgrade is $${usd}, which is not a positive whole number of dollars`,
        Number.isInteger(usd) && usd > 0
      );
      // A $75 upgrade on a $349 shoot is an upgrade. A $400 upgrade on it is a
      // different product wearing an add-on's clothes.
      if (pkg.priceUsd !== null) {
        ok(
          `${pkg.slug}: the tour upgrade is $${usd} against a $${pkg.priceUsd} shoot. ` +
            "At that share of the price it is not an add-on and should not be sold as one",
          usd < pkg.priceUsd
        );
      }
    }
  }

  // THE YACHT ACTIVITIES ARE AN UPGRADE, NOT AN INCLUSION, AND I HAD IT WRONG.
  //
  // The owner first asked for "ability to do all activities during the yacht
  // shoot" and I read that as the day already containing them, shipping it as
  // `included`. Their correction: the photoshoot alone is six hours, and the
  // activities are the added extra that makes the day open-ended.
  //
  // Nothing caught the first version, because every guard here only asked
  // whether the two cases were DISTINGUISHED, not which one each product was
  // in. A free-text correction is not a check; this is.
  //
  // Fayoum is pinned the same way, in the other direction: it is an upgrade
  // with a figure, and quietly folding $75 into the shoot price would be the
  // mirror of the same error.
  //
  // Proven by flipping each to the other kind: red both ways.
  for (const [slug, kind, why] of [
    [
      "red-sea-yacht",
      "upgrade",
      "the photoshoot alone is six hours and the activities are the extra that opens the day up",
    ],
    ["fayoum", "upgrade", "the nine-hour excursion is $75 on top of the shoot"],
  ] as const) {
    const pkg = packages.find((p) => p.slug === slug);
    ok(`${slug} is gone, so the guard pinning its supplement checks nothing`, pkg !== undefined);
    if (pkg?.tourItinerary) {
      ok(
        `${slug}: its day is marked "${pkg.tourItinerary.supplement.kind}" rather than "${kind}". ` +
          `The owner was explicit: ${why}`,
        pkg.tourItinerary.supplement.kind === kind
      );
    }
  }

  // THE RENDERER SAYS WHICH CASE IT IS.
  //
  // Checked as the test AND the output, because an earlier guard in this file
  // matched an identifier that still appeared inside a branch that no longer
  // ran. Proven by deleting the eyebrow ternary (red) and by deleting the
  // "+$" line (red).
  ok(
    "the experience page never renders tourItinerary, so the itinerary is in the data and not on the site",
    /pkg\.tourItinerary \?/.test(detail)
  );
  ok(
    "the experience page renders the itinerary without distinguishing an upgrade from an inclusion. " +
      "An absent figure then reads as free, which for the yacht activities is wrong",
    /supplement\.kind === "included"/.test(detail)
  );
  ok(
    "the experience page never prints the upgrade price, so Fayoum's $75 tour looks free",
    /\+\$\$\{pkg\.tourItinerary\.supplement\.usd\} per person/.test(detail)
  );
  ok(
    "an upgrade with no figure set renders nothing at all, so the yacht activities read as included",
    /Quoted on request/.test(detail)
  );
}


// ---------------------------------------------------------------------------
// PRICED BY PARTY SIZE.
//
// The White Desert is $500 for one traveller and $800 for two, which is $400
// each. Every other shoot here charges one rate per head, so `priceUsd` was
// the whole answer and both helpers printed it bare.
//
// THE FAILURE THIS PREVENTS IS QUOTING THE CHEAPER TIER TO SOMEBODY ALONE.
// `priceUsd` holds 400, the better of the two rates, so a hero reading "$400"
// and a sentence reading "$400 per person" are both wrong for a solo booking
// by a hundred dollars. Both helpers say "from" when tiers exist, and the
// tiers are printed in full on the page.
// ---------------------------------------------------------------------------
for (const pkg of packages) {
  const tiers = pkg.partyPricing;
  if (!tiers) continue;

  ok(`${pkg.slug}: partyPricing exists but is empty`, tiers.length > 0);
  ok(
    `${pkg.slug}: a party tier is for a non-positive number of people`,
    tiers.every((t) => Number.isInteger(t.people) && t.people > 0)
  );
  ok(
    `${pkg.slug}: a party tier total is not a positive whole number of dollars`,
    tiers.every((t) => Number.isInteger(t.totalUsd) && t.totalUsd > 0)
  );
  ok(
    `${pkg.slug}: two party tiers are for the same number of people`,
    new Set(tiers.map((t) => t.people)).size === tiers.length
  );

  // priceUsd MUST be the best per-person rate on offer. If it is higher than
  // one of the tiers works out at, the "from" is a lie in the other
  // direction and the page undersells nobody but confuses everybody.
  const perPerson = tiers.map((t) => Math.round(t.totalUsd / t.people));
  const best = Math.min(...perPerson);
  ok(
    `${pkg.slug}: priceUsd is $${pkg.priceUsd} but the best per-person tier works out at $${best}. ` +
      'It is rendered as "from", so it has to be the floor',
    pkg.priceUsd === best
  );

  // A bigger party must not cost more each. That would make "from" meaningless
  // and is the shape of a typo rather than a pricing decision.
  const sorted = [...tiers].sort((a, b) => a.people - b.people);
  for (let i = 1; i < sorted.length; i += 1) {
    const prev = Math.round(sorted[i - 1].totalUsd / sorted[i - 1].people);
    const here = Math.round(sorted[i].totalUsd / sorted[i].people);
    ok(
      `${pkg.slug}: ${sorted[i].people} people pay $${here} each against $${prev} each for ` +
        `${sorted[i - 1].people}. A larger party costing more per head is a typo, not a tier`,
      here <= prev
    );
  }
}

// THE HELPERS SAY "FROM", AND THE TIERS REACH THE PAGE.
//
// Proven by deleting the partyPricing branch from packagePriceLabel (red),
// from packagePricePhrase (red), and by removing the tier section from the
// experience page (red).
{
  const withTiers = packages.find((pkg) => pkg.partyPricing && pkg.partyPricing.length > 0);
  ok("no package is party-priced, so the guards above check nothing", withTiers !== undefined);
  if (withTiers) {
    ok(
      `packagePriceLabel renders "${packagePriceLabel(withTiers)}" for a party-priced shoot. Without ` +
        'a "from" the hero quotes the two-person rate to somebody travelling alone',
      packagePriceLabel(withTiers).startsWith("from $")
    );
    ok(
      `packagePricePhrase renders "${packagePricePhrase(withTiers)}" for a party-priced shoot, which ` +
        "states the cheaper tier as if it were the only one",
      packagePricePhrase(withTiers).startsWith("from $")
    );
    // And a per-head shoot must NOT acquire a "from" it has not earned.
    const flat = packages.find((pkg) => !pkg.partyPricing && pkg.priceUsd !== null);
    if (flat) {
      ok(
        `packagePriceLabel renders "${packagePriceLabel(flat)}" for ${flat.slug}, which is a single ` +
          'per-person rate and must not be hedged with "from"',
        !packagePriceLabel(flat).startsWith("from $")
      );
    }
  }
  const detail = stripComments(
    readFileSync("src/app/flying-dresses/experiences/[slug]/page.tsx", "utf8")
  );
  ok(
    "the experience page never renders partyPricing, so the only figure a party-priced shoot shows " +
      "is the hero's, and the tier a solo traveller actually pays appears nowhere",
    /pkg\.partyPricing && pkg\.partyPricing\.length > 0 \?/.test(detail)
  );
  ok(
    "the experience page renders the tiers without their totals",
    /\$\{tier\.totalUsd\}/.test(detail)
  );
}


// ---------------------------------------------------------------------------
// THE OVERNIGHT SHOOT SAYS WHERE YOU SLEEP.
//
// The White Desert is the only product here with a night in it, and the owner
// confirmed on 3 November 2026 that the camp is SHARED TENTS and the meals are
// included.
//
// Shared tents is the fact most likely to disappoint if it is not on the page.
// Somebody paying $500 for a two-day trip and picturing a private room finds
// out at the camp, in the dark, hours from Cairo, with no alternative. That is
// the same class of failure as the music page's "we do not supply a PA", and
// it gets the same treatment: stated in the copy a visitor actually reads, not
// only in an FAQ they may never open.
//
// It is checked in BOTH rendered places on purpose. The timeline is what
// somebody reads to picture the trip; the FAQ is what somebody scans when they
// are deciding. Either one alone can be edited away without the other
// noticing, and this fact is not one to lose quietly.
//
// Proven by deleting the sentence from the timeline (red), by deleting the
// FAQ (red), and by softening "shared tents" to "a desert camp" in the
// inclusions (red).
{
  const overnight = packages.find((pkg) => pkg.slug === "white-desert");
  ok(
    "the white-desert package is gone, so the overnight guards below check nothing",
    overnight !== undefined
  );
  if (overnight) {
    const SHARED = /shared tents?/i;

    const timeline = (overnight.timeline ?? []).map((step) => step.what).join(" ");
    ok(
      "the White Desert timeline no longer says the sleeping is shared tents. It is the one night " +
        "on this site, and somebody picturing a private room finds out at the camp",
      SHARED.test(timeline)
    );

    const faqs = overnight.faqs.map((f) => `${f.question} ${f.answer}`).join(" ");
    // THE QUESTION AND THE ANSWER ARE CHECKED SEPARATELY, because the first
    // version searched them joined together and passed on an FAQ whose
    // question had been changed to something unrelated while the answer still
    // happened to mention tents. An answer nobody can find by its question is
    // not an answer, and this is the fact that most needs finding.
    const sleeping = overnight.faqs.find((f) =>
      /sleep|stay the night|accommodation|tent/i.test(f.question)
    );
    ok(
      "no White Desert FAQ ASKS where you sleep, so the shared tents are only findable by reading " +
        "the timeline through, which a scanner will not do",
      sleeping !== undefined
    );
    ok(
      "the White Desert sleeping FAQ does not answer with the shared tents",
      sleeping !== undefined && SHARED.test(sleeping.answer)
    );

    ok(
      "the White Desert inclusions no longer say the camp is shared tents. 'All inclusive' plus 'a " +
        "night at the camp' reads as a room somebody has paid for",
      overnight.whyThis.some((line) => SHARED.test(line))
    );

    // The meals half of the same answer. "All inclusive" has to survive as a
    // statement about the meals specifically, because that is what was asked
    // and answered.
    ok(
      "the White Desert copy no longer says the meals are included, which was half of the owner's " +
        "answer and the half a two-day trip is judged on",
      /every meal|meals are included|the meals/i.test(
        `${overnight.whyThis.join(" ")} ${faqs}`
      )
    );
  }
}


// ---------------------------------------------------------------------------
// TWO DESERTS, 300km APART, CANNOT BE ONE TRIP.
//
// Egypt has two places a flying-dress trip calls "the white desert" and they
// are not near each other:
//
//   Fayoum          ~150km southwest of Cairo. Lake Qarun, Wadi El Rayan,
//                   the Magic Lake, Mudawara Mountain. Chalk formations and
//                   a camping area by the lake.
//   Bahariya to     ~365km west of Cairo and onward. The Black Desert,
//   Farafra         Panorama Mountain, Crystal Mountain, and the White
//                   Desert proper at Farafra.
//
// A single two-day itinerary cannot visit both, and this check exists because
// the attempt was made. On 3 November 2026 the owner, asked whether the
// overnight camp was a fixed site, answered that it is a fixed site beside the
// Magic Lake. The two-day page's own timeline names the Black Desert, Panorama
// Mountain, Jabal Al-Marsous, Crystal Mountain and the White Desert. Writing
// the camp onto that page as instructed would have published a trip that
// detours 400km in the middle of the night, which is the sort of invented
// logistics CLAUDE.md §7 is about: a customer books it, arrives, and the trip
// is not the one on the page.
//
// So the two vocabularies are kept apart until the owner says which trip this
// is. Whichever way it resolves, ONE of these name sets has to come off the
// page, and this is what makes that a failing check rather than a quiet
// contradiction nobody reads twice.
//
// Proven by adding "the camp sits beside the Magic Lake" to the white-desert
// whyThis (red, naming both regions), and by adding "Crystal Mountain" to the
// fayoum timeline (red, the same clash from the other side).
//
// IT PINS WHICH DESERT EACH PRODUCT IS IN rather than only noticing when both
// vocabularies collide. The first version compared the two sets and passed
// unless a page named something from each, which left a page naming NEITHER
// free to pick up the wrong one: adding "Crystal Mountain" to the Fayoum day
// was green, because that page names Wadi El Rayan nowhere and so had no
// Fayoum term for the clash to need. Naming the region per slug makes the
// wrong vocabulary wrong on its own, with nothing to pair against.
{
  const REGIONS = {
    // The region name itself belongs in its vocabulary. "Fayoum" is the word
    // that page actually uses; its lakes are mostly unnamed in the copy, and
    // the first version's list of them matched nothing there.
    fayoum: {
      pattern: /magic lake|wadi el[- ]rayan|lake qarun|mudawara|fayoum/i,
      where: "Fayoum, ~150km southwest of Cairo",
    },
    bahariya: {
      pattern: /bahariy|farafra|crystal mountain|black desert|panorama mountain/i,
      where: "the Bahariya to Farafra road, ~365km west of Cairo and beyond",
    },
  } as const;

  // Which desert each trip is in. The white-desert entry records what the page
  // CURRENTLY says, not a settled fact: its own `confirm` note is blocked on
  // exactly this, and if the owner says the trip is Fayoum-based then this
  // line moves and the Bahariya copy is what has to come off.
  const TRIP_REGION: [string, keyof typeof REGIONS][] = [
    ["fayoum", "fayoum"],
    ["white-desert", "bahariya"],
  ];

  // THE SCOPE IS THE ROUTE, NOT EVERY WORD ON THE PAGE, because naming the
  // other desert in order to DENY it is correct copy and the first strict
  // version went red on it. The two-day page carries "Is this the same as the
  // Fayoum shoot? No, and the two get confused constantly" — which is true,
  // useful, and the opposite of the error being guarded against.
  //
  // So the route fields, the ones that say where this trip actually goes, may
  // not name the other desert at all. The FAQs may, under the rule below.
  const route = (pkg: (typeof packages)[number]) =>
    [
      pkg.metaDescription ?? "",
      pkg.name,
      pkg.title,
      pkg.eyebrow,
      pkg.intro,
      pkg.gettingThere,
      ...pkg.whyThis,
      ...(pkg.timeline ?? []).flatMap((step) => [step.when, step.what]),
      pkg.tourItinerary?.heading ?? "",
      pkg.tourItinerary?.lede ?? "",
      pkg.tourItinerary?.durationNote ?? "",
      ...(pkg.tourItinerary?.steps ?? []),
    ].join("\n");

  for (const [slug, region] of TRIP_REGION) {
    const pkg = packages.find((p) => p.slug === slug);
    ok(`${slug} is gone, so the guard pinning its desert checks nothing`, pkg !== undefined);
    if (!pkg) continue;

    const text = route(pkg);
    const mine = REGIONS[region];
    const other = Object.entries(REGIONS).find(([key]) => key !== region)!;

    // Its own region has to be recognisable in the route copy, or the line
    // above is a label on nothing and the check below guards an empty claim.
    ok(
      `${slug} is pinned to ${region} but its route copy never says so, which leaves the ` +
        `pin unverifiable and the wrong-desert check with nothing to stand on`,
      mine.pattern.test(text)
    );

    const stray = other[1].pattern.exec(text);
    ok(
      `${slug} is a ${region} trip and its route copy names "${stray?.[0]}", which is in ` +
        `${other[1].where} rather than ${mine.where}. The two are roughly 300km apart, so ` +
        `one itinerary cannot visit both and this page describes a journey nobody can ` +
        `take. Either the pin above is wrong or the name is`,
      stray === null
    );

    // AN FAQ MAY NAME THE OTHER DESERT ONLY WHERE THE VISITOR'S QUESTION IS
    // ABOUT THE COMPARISON. That is the shape of honest contrast copy: the
    // question asks "is this the same as X", the answer says no. It is not the
    // shape of the error, which arrives as an answer quietly placing this
    // trip's own camp or route in the other region, under a question that
    // never mentions it ("Where do we sleep?" ... "beside the Magic Lake").
    for (const faq of pkg.faqs) {
      const named = other[1].pattern.exec(faq.answer);
      if (named === null) continue;
      ok(
        `${slug}: the FAQ "${faq.question}" answers with "${named[0]}", which is in ` +
          `${other[1].where}, and the question does not ask about that place. An answer ` +
          `naming the other desert is only safe where the visitor asked how the two ` +
          `differ; anywhere else it is putting this trip somewhere it does not go`,
        other[1].pattern.test(faq.question)
      );
    }
  }

  // ---------------------------------------------------------------------
  // THE DRIVE TIMES, which are what actually tell the two trips apart.
  //
  // Landmark names were the symptom; the drive time is the fact. The owner
  // gave both on 3 November 2026: Fayoum is an hour and a half to two hours
  // from Cairo or Giza, Bahariya is four to five. The brochure had said
  // Fayoum was THREE hours, and that wrong figure was not decoration. It was
  // the entire published reason the Fayoum day costs $349 rather than $199,
  // repeated on the package page, in its price story, in its FAQs and in
  // three articles, one of whose meta description was "six hours of driving".
  // Correcting the number meant rewriting the argument it was holding up.
  //
  // So the old figure is banned by name. A revert to "three hours" or "six
  // hours of driving" anywhere in the Fayoum copy puts a false reason for a
  // real price back in front of a customer, and it got there once already.
  //
  // Proven by restoring the old gettingThere (red), by restoring the old
  // price-story paragraph (red), by restoring the article's old meta
  // description (red), and by deleting the Bahariya hours (red).
  {
    const DRIVE = [
      {
        slug: "fayoum",
        states: /hour and a half to two hours|under two hours/i,
        band: "an hour and a half to two hours",
      },
      {
        slug: "white-desert",
        states: /four to five hours/i,
        band: "four to five hours",
      },
    ];
    for (const { slug, states, band } of DRIVE) {
      const pkg = packages.find((p) => p.slug === slug);
      ok(`${slug} is gone, so the guard on its drive time checks nothing`, pkg !== undefined);
      if (!pkg) continue;
      const copy = [
        pkg.metaDescription ?? "",
        pkg.eyebrow,
        pkg.gettingThere,
        ...pkg.whyThis,
        ...pkg.faqs.map((f) => f.answer),
      ].join("\n");
      ok(
        `${slug} no longer tells anybody how far it is. The owner confirmed ${band} from ` +
          `Cairo or Giza, and it is the fact that separates this trip from the other one`,
        states.test(copy)
      );
    }

    // The withdrawn figure, across every surface that carried it.
    const STALE = /three hours|six hours of driving/i;
    const fayoum = packages.find((p) => p.slug === "fayoum");
    if (fayoum) {
      const everything = [
        fayoum.metaDescription ?? "",
        fayoum.eyebrow,
        fayoum.intro,
        fayoum.gettingThere,
        fayoum.durationNote ?? "",
        ...fayoum.whyThis,
        ...fayoum.faqs.flatMap((f) => [f.question, f.answer]),
        fayoum.priceStory?.heading ?? "",
        ...(fayoum.priceStory?.body ?? []),
      ].join("\n");
      const stale = STALE.exec(everything);
      ok(
        `the Fayoum page says "${stale?.[0]}" again. That figure is withdrawn: the drive is ` +
          `an hour and a half to two hours, and the old one was the stated reason for the ` +
          `$349 price, so putting it back puts a false justification under a real number`,
        stale === null
      );
    }

    for (const story of flyingDressStories) {
      const prose = [
        story.metaDescription,
        story.excerpt,
        ...story.sections.flatMap((sec) => [sec.heading, ...sec.body, ...(sec.list ?? [])]),
        ...story.faqs.flatMap((f) => f.answer),
      ].join("\n");
      if (!/fayoum/i.test(prose)) continue;
      const stale = STALE.exec(prose);
      ok(
        `story ${story.slug} writes about Fayoum and says "${stale?.[0]}". That was the ` +
          `brochure's figure and it was roughly double the real one; the owner confirmed an ` +
          `hour and a half to two hours on 3 November 2026`,
        stale === null
      );
    }

    // The four shoot locations, which are what the price argument now rests
    // on in place of the mileage. Named by the owner, so the page may name
    // them; if they come off the page the argument has nothing under it.
    if (fayoum) {
      const copy = [fayoum.gettingThere, ...fayoum.whyThis, ...(fayoum.priceStory?.body ?? [])].join(
        "\n"
      );
      for (const site of ["Mudawara", "Wadi El Rayan", "Arab Castles", "Magic Lake"]) {
        ok(
          `the Fayoum page no longer names ${site}, one of the four shoot locations the owner ` +
            `confirmed. They are the stated reason the day costs more than a morning`,
          copy.includes(site)
        );
      }
    }
  }
}

// ---------------------------------------------------------------------------
// NO SLOT MAY BE SHADOWED OUT OF THE CHECKS BY A DUPLICATE KEY.
//
// allSlots is a flat spread of every group, so two groups using the same key
// silently drop one of them — and the one that disappears disappears from
// EVERY honesty check in this file, which is the worst possible thing to lose
// quietly.
//
// It happened immediately. shootRetouched.fayoum1 and shootGenerated.fayoum1
// were both added on 5 November 2026; the generated one came later in the
// spread, so the retouched slot vanished and allSlots reported kind
// "reference" for that key. Its break-test looked like a passing check.
//
// Counting is the whole guard: if the flat record is smaller than the sum of
// its parts, something was overwritten.
{
  const groups = { agency, location, reference, empty, shootPhoto, shootRetouched, shootGenerated };
  const counted = Object.values(groups).reduce((n, g) => n + Object.keys(g).length, 0);
  const seen = new Map<string, string[]>();
  for (const [name, group] of Object.entries(groups)) {
    for (const key of Object.keys(group)) seen.set(key, [...(seen.get(key) ?? []), name]);
  }
  const collisions = [...seen].filter(([, where]) => where.length > 1);
  ok(
    `image slot keys collide, so a slot is missing from every check in this file: ` +
      collisions.map(([k, w]) => `"${k}" in ${w.join(" and ")}`).join("; "),
    collisions.length === 0
  );
  // allSlots also carries wardrobeLineup, which is not one of the groups.
  ok(
    `allSlots holds ${Object.keys(allSlots).length} slots but the groups define ${counted} ` +
      "(plus wardrobeLineup). A slot was overwritten on the way in",
    Object.keys(allSlots).length >= counted
  );
}

// ---------------------------------------------------------------------------
// THE SHOOT FOLDERS: THE PATH SAYS WHAT THE FILE IS, AND THE BYTES AGREE.
//
// On 5 November 2026 the owner supplied three shoot folders and said the
// images "may look Ai but that is yes Ai modified but comes from my original
// work", and later that real and generated frames should be mixed because
// there are not enough real ones. Both are fine. What is not fine is losing
// track of which is which, and reading the folders showed THREE populations,
// not two:
//
//   real        no C2PA, no generator, Sony bodies in EXIF
//   retouched   c2pa.edited + compositeWithTrainedAlgorithmicMedia +
//               softwareAgent "Adobe Firefly", over a real exposure
//   generated   c2pa.created + trainedAlgorithmicMedia, OpenAI gpt-image
//               (stills) or Runway (clips)
//
// THE PROBLEM THIS SOLVES. The byte-level guard further up can only read what
// survives encoding. The Firefly JPEGs keep their manifests (15 c2pa hits
// each) and are checkable forever. The generated PNGs do NOT: the C2PA box
// does not cross PNG to JPEG, so once converted they look exactly as innocent
// as a camera original. Encoding quietly destroys the evidence for the one
// population it matters most for.
//
// So the directory carries the claim instead. It is in the path, in the diff,
// and in the URL a reviewer can read, and this check pins each directory to
// one kind in both directions.
//
// WHAT IT CATCHES: a LABEL that disagrees with its directory, a retouched
// slot whose bytes have lost the Firefly manifest, a missing retouching
// credit, and a file under photo/ that no camera produced.
//
// Proven by relabelling a retouched slot "agency" (red three ways: the
// allowlist, the Firefly manifest in its own bytes, and this table), by
// dropping the retouching from a credit (red), and by copying a generated
// file over one under photo/ (red on the EXIF rule below).
//
// WHAT IT DOES NOT CATCH, stated because the first version of this comment
// claimed it did and the break-test was green: nothing here verifies that a
// GENERATED file is still generated. Those files lose their manifests in
// conversion, so a generated frame moved into generated/ and relabelled is
// indistinguishable from any other. The exposure runs one way only, and it is
// the harmless way: the worst case is a real photograph wrongly credited as
// generated, never a generated one passing as client work.
{
  const DIR_KIND = [
    ["/shoots/photo/", "agency", "a real exposure with no generative claim in its bytes"],
    ["/shoots/retouched/", "retouched", "a real exposure with an Adobe Firefly edit composited in"],
    ["/shoots/generated/", "reference", "a fully generated frame"],
  ] as const;

  for (const [key, slot] of Object.entries(allSlots)) {
    if (!slot.src) continue;
    const dir = DIR_KIND.find(([d]) => slot.src!.includes(d));
    if (!dir) continue;
    const [segment, required, what] = dir;
    ok(
      `image slot "${key}" points at ${segment} — which is ${what} — but claims ` +
        `kind:"${slot.kind}". That directory only holds kind:"${required}"`,
      slot.kind === required
    );
  }

  // A PHOTOGRAPH CARRIES EXIF. A GENERATED FRAME DOES NOT.
  //
  // This is the rule that survives a file swap, which the directory table
  // above cannot: copying a generated frame over one of these keeps the path
  // and the label agreeing with each other and nothing notices.
  //
  // IT ASKS FOR EXIF, NOT FOR A CAMERA MAKE, and the difference matters. The
  // first version required Make, which held for the six frames then published
  // but was true of only 7 of the 29 real frames in the folder: most are the
  // brand's own Instagram re-downloads, which keep an EXIF block carrying
  // `Software: Instagram` and 1440x960 dimensions but no camera. Requiring
  // Make would have meant either throwing away 21 genuine photographs or
  // bolting on an exception list, and an exception list is how a rule like
  // this rots.
  //
  // Measured across the whole folder before being written this way: 28 of 28
  // real frames and 18 of 18 Firefly frames carry an EXIF block; 0 of the 19
  // published generated frames carry one, because the C2PA PNGs lose
  // everything crossing to JPEG. The separation is total, so the weaker-
  // sounding rule is in fact the complete one.
  //
  // Proven by copying generated/white-desert-1.jpg over photo/fayoum-1.jpg:
  // red, naming the file. Restored and byte-compared afterwards.
  {
    const dir = "public/photos/flying-dresses/shoots/photo";
    const frames = existsSync(dir)
      ? readdirSync(dir).filter((f) => f.endsWith(".jpg") && !f.startsWith("poster-"))
      : [];
    ok(`${dir} is empty, so the camera rule below checks nothing`, frames.length > 0);
    for (const file of frames) {
      const bytes = readFileSync(`${dir}/${file}`).toString("latin1");
      // The APP1 marker that opens a JFIF EXIF block. Present in every real
      // frame here whatever wrote it, absent from every generated one.
      ok(
        `${dir}/${file} carries no EXIF block. Every real frame in this directory kept ` +
          "one through conversion and no generated frame has one, so a file without EXIF " +
          "is either generated or has been re-saved by something that stripped it. " +
          "Neither may be published as the agency's own photography",
        bytes.slice(0, 200_000).includes("Exif\u0000\u0000")
      );
    }
  }

  // And the other direction, so a new kind cannot be smuggled in by putting
  // the file somewhere this table has never heard of.
  for (const [key, slot] of Object.entries(allSlots)) {
    if (slot.kind !== "retouched") continue;
    ok(
      `slot "${key}" is kind:"retouched" but does not live under /shoots/retouched/. ` +
        "That directory is how the claim stays visible in review",
      Boolean(slot.src?.includes("/shoots/retouched/"))
    );
    ok(
      `the retouched slot "${key}" has a credit that never mentions the retouching. ` +
        "A Firefly composite shipped as a straight photograph is the one promotion " +
        "the asset registry exists to prevent",
      /retouch|generative/i.test(slot.credit ?? "")
    );
    // The strong one: these files KEPT their manifests, so this is not a
    // promise about the file, it is the file.
    if (slot.src && existsSync(`public${slot.src}`)) {
      const bytes = readFileSync(`public${slot.src}`).toString("latin1");
      const hits = (bytes.match(/c2pa/gi) ?? []).length;
      ok(
        `the retouched slot "${key}" points at ${slot.src}, whose bytes carry no C2PA ` +
          `manifest (${hits} hits). Every frame in this group kept an Adobe Firefly ` +
          "manifest through encoding; one without it is not from that group",
        hits >= 5
      );
    }
  }

  // THE CLIPS' RECORD, NOT THEIR CAPTION.
  //
  // This used to require the visible caption to say "generated". On 5
  // November 2026 the owner decided generated imagery carries no visible
  // label, so the caption is now empty by design and asserting on it would
  // just be asserting on a styling choice.
  //
  // THE STRIP IS NO LONGER ALL GENERATED, which is what this loop had assumed
  // since it was written. On 4 December 2026 the four Runway yacht clips were
  // replaced by filmed footage from the owner's Ain Sokhna session, and the
  // old assertions — "provenance must match /generated/i" and "mp4 must be
  // under /shoots/generated/" — would have forced real footage to either lie
  // about itself or sit in the generated folder. Both are the exact confusion
  // the guard exists to prevent, so it now checks the PAIRING instead:
  //
  //   generated provenance  <->  served from /shoots/generated/
  //   filmed provenance     <->  served from /shoots/photo/ AND its bytes
  //                              carry no generative marker
  //
  // A clip that records neither is still a failure: silence about what a file
  // is remains the thing this is here to catch.
  //
  // The alt-text rule changed with it. "This generated motion may not claim a
  // session" is right for a Runway clip and wrong for footage of an actual
  // session, so it now applies only to the generated ones.
  //
  // Proven by blanking a provenance string (red), by swapping the two
  // directories over (red both ways), by giving a filmed clip the generated
  // provenance string (red), and by putting "session" in a generated alt
  // (red).
  for (const [slug, clips] of Object.entries(shootReels)) {
    for (const clip of clips) {
      const saysGenerated = /generated/i.test(clip.provenance);
      const saysFilmed = /^Filmed\b/.test(clip.provenance);
      ok(
        `reel "${clip.id}" on ${slug} records no provenance, so nothing in the repo ` +
          "says what the file is",
        saysGenerated || saysFilmed
      );
      ok(
        `reel "${clip.id}" records both generated and filmed provenance, which cannot both be true`,
        !(saysGenerated && saysFilmed)
      );
      if (saysGenerated) {
        ok(
          `reel "${clip.id}" records generated provenance but is not served from the ` +
            "generated directory, so the record and the file disagree",
          clip.mp4.includes("/shoots/generated/")
        );
        ok(
          `reel "${clip.id}" claims a session in its alt text, which generated motion may not`,
          !/\bshoot\b|\bsession\b|client/i.test(clip.alt)
        );
      }
      if (saysFilmed) {
        ok(
          `reel "${clip.id}" records filmed provenance but is served from the generated ` +
            "directory, so the record and the file disagree",
          clip.mp4.includes("/shoots/photo/") && clip.webm.includes("/shoots/photo/")
        );
        ok(
          `reel "${clip.id}" records filmed provenance but its poster sits in the generated directory`,
          clip.poster.includes("/shoots/photo/")
        );
        // THE FILE EXISTS. That is all that can be checked here, and the
        // reason is worth writing down because the obvious stronger check
        // was written, run, and deleted.
        //
        // It scanned each filmed clip's bytes for "c2pa", "jumbf",
        // "trainedAlgorithmicMedia", "Runway" and "Gen-4", on the reasoning
        // that a generated clip in a filmed slot is the one failure a
        // directory name cannot catch. It was then break-tested the only way
        // that means anything: by copying a genuinely generated clip
        // (white-desert-reel-1.mp4, Runway output) over a filmed one and
        // re-running. The check stayed GREEN.
        //
        // Every published clip in this repo, generated and filmed alike, went
        // through ffmpeg, and the transcode drops the C2PA manifest with the
        // rest of the source metadata — all four files report encoder
        // "Lavf60.16.100" and carry no marker at all. So the scan could never
        // fire on a published file. A check that passes on the broken version
        // checks nothing (CLAUDE.md section 4), and leaving it in would be
        // worse than not having it: it reads like protection.
        //
        // What actually carries video provenance here is the record beside
        // the file, which is why `provenance` is a field and why the pairing
        // above is asserted. The bytes are checked at the point they still
        // say something, which is on the ORIGINALS before conversion, by the
        // person installing them.
        for (const file of [clip.mp4, clip.webm]) {
          ok(`reel "${clip.id}" points at ${file}, which does not exist`, existsSync(`public${file}`));
        }
      }
    }
  }

  // The aerial is the opposite claim and needs the opposite check: it is the
  // only REAL video here, so it must not be sitting in the generated folder
  // and must not be captioned as generated.
  for (const [slug, plate] of Object.entries(shootAerial)) {
    ok(
      `the ${slug} aerial is presented as real footage but is served from the ` +
        "generated directory",
      plate.mp4.includes("/shoots/photo/")
    );
    ok(
      `the ${slug} aerial is real drone footage but its caption calls it generated`,
      !/generated/i.test(plate.caption)
    );
  }
}


// ---------------------------------------------------------------------------
// EVERY SHOOT HAS ITS OWN PICTURE, AND NO SHOOT WEARS ANOTHER ONE'S.
//
// This bug shipped three times because the per-slug art map was copied into
// three files that then drifted apart:
//
//   experiences/[slug]/page.tsx   fell back to `empty.redSeaYacht`, so the
//                                 White Desert page advertised "The yacht at
//                                 Ain Sokhna — photograph to come".
//   experiences/page.tsx          the same fallback on the listing cards.
//   page.tsx (home)               a ternary ending `: location.fayoumLake`,
//                                 so anything that was not sand-dunes or
//                                 pyramids-rooftop showed a photograph of a
//                                 lake in Fayoum — the White Desert and the
//                                 yacht included.
//
// Each was found and fixed separately while the other two kept rendering,
// because nothing connected them. They now read one map in _lib/shootArt.ts,
// and these two assertions are what keep it honest.
//
// The second is the one that matters. A fallback does not announce itself: it
// shows a real, attractive photograph of the wrong product, which looks fine
// in review. Two shoots sharing a picture is the signature it leaves, and on
// a site whose whole provenance system exists to stop one place being passed
// off as another, that is not cosmetic.
//
// Proven by deleting the white-desert entry (red, naming it) and by pointing
// white-desert's card at the yacht's hero (red, naming both).
{
  const art = shootArt as Record<string, { card: ImageSlot; hero: ImageSlot; detail: ImageSlot }>;
  for (const pkg of packages) {
    ok(
      `no picture is mapped for "${pkg.slug}" in _lib/shootArt.ts, so its card and its page ` +
        "both render a labelled gap. Every shoot the brand sells has an entry there",
      art[pkg.slug] !== undefined
    );
  }

  const seen = new Map<string, string[]>();
  for (const [slug, entry] of Object.entries(art)) {
    for (const which of ["card", "hero", "detail"] as const) {
      const src = entry[which]?.src;
      if (!src) continue;
      seen.set(src, [...(seen.get(src) ?? []), `${slug}.${which}`]);
    }
  }
  for (const [src, where] of seen) {
    const slugs = new Set(where.map((w) => w.split(".")[0]));
    ok(
      `${src} is used by more than one shoot (${where.join(", ")}). A picture shared between ` +
        "products is what a silent fallback looks like: it renders a real photograph of the " +
        "wrong place and nothing errors",
      slugs.size === 1
    );
  }
}

// ---------------------------------------------------------------------------
// NO COMPONENT PRINTS A CREDIT WITHOUT ASKING WHETHER IT SHOULD.
//
// visibleCredit() in _lib/assets.ts decides what a frame's caption says: with
// SHOW_GENERATED_CREDIT off, a generated frame prints nothing and a retouched
// or styled one prints the real half of its credit without the AI clause. A
// component reading `slot.credit` straight bypasses all of that.
//
// Which is what happened. The owner asked for the labels off, the shoot
// pages and the gallery were changed, and the HOME PAGE and the EXPERIENCES
// LISTING kept printing "Generated scene... Not a photograph of a client
// session" on the White Desert and yacht cards, found only by grepping the
// deployed HTML. Ten render sites existed; four had been looked at.
//
// A string search is the right shape of check here: the failure is not a
// wrong value anywhere in the data, it is a component reaching past the
// helper, and that is visible in the source and nowhere else.
//
// Proven by restoring `{art.credit}` in experiences/page.tsx: red, naming
// the file and the line.
{
  const tsxFiles = readdirSync("src/app/flying-dresses", {
    recursive: true,
    encoding: "utf8",
  }).filter((f) => f.endsWith(".tsx"));

  for (const file of tsxFiles) {
    const path = `src/app/flying-dresses/${file}`;
    const body = readFileSync(path, "utf8");
    body.split("\n").forEach((line, i) => {
      // `visibleCredit(x)` and `credit: "..."` in a data literal are fine;
      // reading `.credit` off a slot to render it is not.
      if (!/\.credit\b/.test(line)) return;
      if (/visibleCredit/.test(line)) return;
      ok(
        `${path}:${i + 1} reads .credit directly instead of visibleCredit(). That bypasses ` +
          "the switch that decides whether a generated frame's caption is printed, which is " +
          `how the White Desert and yacht cards kept their labels after they were removed ` +
          `everywhere else:  ${line.trim().slice(0, 80)}`,
        false
      );
    });
  }
}

// ---------------------------------------------------------------------------
// NO CAPTION THE VISITOR SEES NAMES IMAGE GENERATION, WHATEVER THE KIND IS.
//
// The source scan above proves every component asks visibleCredit(). This
// proves visibleCredit() actually answers correctly, which is a different
// claim and the one that was false.
//
// visibleCredit() used to switch on `kind`: "reference" printed nothing,
// "retouched" and "styled" were trimmed, and EVERYTHING ELSE fell through to
// `return frame.credit` unchanged. So the label was removed from the kinds
// that had been listed and printed in full by any kind that had not — a slot
// added later as kind:"agency" with a generated credit, or a Studio frame
// with a kind this repo has never seen, would print "Generated scene,
// art-directed by the owner. Not a photograph of a client session." with the
// source scan green and the data entirely correct.
//
// This check does not care about kind, which is the whole point: it runs the
// real function over every slot in the registry and reads what comes out.
//
// Proven by restoring the kind switch's fall-through (`return frame.credit`
// for an unlisted kind) and setting one generated slot to kind:"agency":
// red, naming the slot and the words that leaked.
{
  const bannedInCaption = /\b(generated|generative|\bAI\b|not a photograph)/i;

  for (const [name, slot] of Object.entries(allSlots)) {
    if (!slot.credit) continue;
    const shown = visibleCredit(slot);
    if (shown === null) continue;
    const hit = shown.match(bannedInCaption);
    ok(
      `allSlots.${name}: visibleCredit() returns a caption that still names generation ` +
        `(${hit ? `"${hit[0]}"` : ""}). The owner asked on 5 November 2026 for generated ` +
        `imagery to carry no visible label; the registry keeps the full record in .credit, ` +
        `but this is the string the visitor reads: ${JSON.stringify(shown)}`,
      hit === null
    );

    // And the honest half must survive. Dropping the whole credit to get rid
    // of the AI sentence would throw away a real attribution to real
    // customers, which is the opposite mistake and just as wrong.
    const hasRealHalf = slot.credit
      .split(/[.;]\s+|[.;]$/)
      .map((c) => c.trim())
      .some((c) => c.length > 0 && !bannedInCaption.test(c));
    ok(
      `allSlots.${name}: the credit ${JSON.stringify(slot.credit)} has a real attribution in ` +
        `it, but visibleCredit() printed nothing. The AI clause is what goes, not the ` +
        `credit to the people in the photograph`,
      !hasRealHalf || shown.length > 0
    );
  }
}

// ---------------------------------------------------------------------------
// A SHOOT COVER IS NOT CROPPED TO A SHAPE IT IS NOT.
//
// Asked for on 8 November 2026: photographs were losing heads and dress
// trains. The cause was not a bad crop, it was the box. Every cover was
// rendered at ratio="fd-ratio-landscape" (3:2) while the shoot folders are
// mostly 1050x1400 portrait, and `object-fit: cover` then removed a third of
// the height. ratio="auto" gives the box the photograph's own proportions, so
// there is nothing left to cut off.
//
// Checked as a string in the source because that is where the mistake lives:
// the data is right, the CSS is right, and a page passing the wrong constant
// renders a healthy-looking cropped picture that nothing else notices.
//
// Proven by putting ratio="fd-ratio-landscape" back on the home page's cover:
// red, naming the file.
{
  const coverSites: [string, string][] = [
    ["src/app/flying-dresses/page.tsx", "the home page's shoot panels"],
    ["src/app/flying-dresses/experiences/page.tsx", "the experiences listing"],
    ["src/app/flying-dresses/experiences/[slug]/page.tsx", "the shoot's own page"],
  ];
  for (const [file, where] of coverSites) {
    const body = readFileSync(file, "utf8");
    // The cover is whatever Scene is handed next to a `focus=` prop; that
    // pairing is what marks a frame as one of these rather than a decorative
    // image elsewhere on the page.
    const blocks = body.split("<Scene").slice(1);
    for (const block of blocks) {
      const head = block.slice(0, block.indexOf("/>") + 1);
      if (!/focus=\{/.test(head)) continue;
      ok(
        `${file}: ${where} renders a cover with a fixed ratio. A 3:2 box crops a portrait ` +
          `photograph by a third of its height whatever the crop is, which is what cut the ` +
          `tops off the dresses. Use ratio="auto" so the box takes the photograph's shape`,
        /ratio="auto"/.test(head)
      );
    }
  }
}

// ---------------------------------------------------------------------------
// CLICKING A SHOOT'S PHOTOGRAPH OPENS THAT SHOOT.
//
// Asked for on 8 November 2026: "Make the entire photoshoot card clickable,
// not just its title or a small button." The photograph is the part a visitor
// actually clicks and the part that did nothing.
//
// It is a plain <Link> wrapped round the frame rather than an overlay. The
// overlay version (a stretched link) was built first and removed; the long
// note on .fd-cardlink in brand.css records why, and the short version is
// that it could not be shown to receive a click and did stop the Enquire
// button working. So what is checked here is the boring mechanism, in both
// halves: the markup wraps the frame, and the stylesheet knows the class.
//
// Proven by removing the <Link> wrapper from the home page's figure: red.
// And by deleting the .fd-cardlink-figure rule from brand.css: red.
{
  const css = readFileSync("src/app/flying-dresses/brand.css", "utf8");

  ok(
    "brand.css has no .fd-cardlink-figure rule, so the link around each shoot photograph is " +
      "an inline element the size of its text rather than a block the size of the picture",
    /\.fd-cardlink-figure\s*\{[^}]*display:\s*block/m.test(css)
  );
  ok(
    "brand.css gives the photograph link no pointer cursor, so nothing tells a visitor the " +
      "picture is a link",
    /\.fd-cardlink-figure\s*\{[^}]*cursor:\s*pointer/m.test(css)
  );
  ok(
    "brand.css gives the shoot panel no visible keyboard focus. The link's own focus ring " +
      "outlines a small button while the panel is what responds, so the ring belongs on the " +
      "panel",
    /\.fd-cardlink:focus-within\s*\{[^}]*outline/m.test(css)
  );
  ok(
    "brand.css does not lift the panel's other controls above the photograph link. Enquire, " +
      "share and save must keep their own hit areas",
    /\.fd-cardlink a:not\(\.fd-cardlink-main\)/.test(css)
  );

  for (const file of [
    "src/app/flying-dresses/page.tsx",
    "src/app/flying-dresses/experiences/page.tsx",
  ]) {
    const body = readFileSync(file, "utf8");
    ok(
      `${file}: the shoot panels are not marked fd-cardlink, so the hover and focus treatment ` +
        `has nothing to hang on`,
      /fd-cardlink(?![-a-z])/.test(body)
    );
    ok(
      `${file}: the shoot photograph is not wrapped in a link. Clicking the picture is what ` +
        `the owner reported doing and getting nothing, and it is the largest target on the ` +
        `panel`,
      /className="fd-cardlink-figure"/.test(body)
    );
    // The wrapper must point at the shoot, not at some other page, and must
    // stay out of the tab order so the panel does not cost two tab stops.
    const wrapper = body.slice(body.indexOf('className="fd-cardlink-figure"'));
    ok(
      `${file}: the link around the photograph does not point at /experiences/<slug>`,
      /href=\{fdPath\(`\/experiences\/\$\{pkg\.slug\}`\)\}/.test(wrapper.slice(0, 220))
    );
    ok(
      `${file}: the link around the photograph is in the tab order. It is the second link to ` +
        `the same page in this panel, so a keyboard user would pass through both`,
      /tabIndex=\{-1\}/.test(wrapper.slice(0, 260))
    );
    ok(
      `${file}: nothing carries fd-cardlink-main, so the panel's own button is not marked and ` +
        `the hover treatment cannot find it`,
      /fd-cardlink-main/.test(body)
    );
  }

  // The overlay is gone on purpose. If somebody re-adds one without resolving
  // why a click and elementFromPoint disagreed on this page, they will break
  // the Enquire button again exactly as before.
  for (const file of [
    "src/app/flying-dresses/page.tsx",
    "src/app/flying-dresses/experiences/page.tsx",
  ]) {
    ok(
      `${file}: a panel-wide click overlay is back. One was removed on 8 November 2026 because ` +
        `it painted over the Enquire button and stopped it navigating, while never receiving a ` +
        `click itself. Read the note on .fd-cardlink in brand.css before re-adding one`,
      !/fd-cardlink-hit/.test(readFileSync(file, "utf8"))
    );
  }
}

// ---------------------------------------------------------------------------
// A COVER UPLOADED IN THE STUDIO WINS, AND BRINGS NOTHING OF THE OLD ONE.
//
// CLAUDE.md §2: the owner has no terminal. "Change the cover photograph of
// the White Desert shoot" has to be a file upload, not a commit. coverFor()
// is where that upload beats the hardcoded map in _lib/shootArt.ts.
//
// The second half matters as much as the first. A Studio cover must not
// inherit the registry entry's `credit`: that string describes the registry's
// FILE, and printing it under a photograph the owner uploaded would attribute
// one picture's provenance to another. That is the same class of mistake as
// the shared-picture fallback, in the one field where it is a false claim
// rather than a wrong image.
//
// Proven by making coverFor() return the fallback credit for a Studio cover:
// red, quoting the credit it would have printed.
{
  const uploaded = coverFor({
    slug: "white-desert",
    image: "https://cdn.sanity.io/images/x/y/uploaded-by-the-owner.jpg",
    imageAlt: "A dress among the chalk formations",
    imageWidth: 1600,
    imageHeight: 2000,
    imageFocus: "40% 25%",
  });
  ok(
    "coverFor() ignored a Studio cover and used the hardcoded one. The owner changes a " +
      "cover photograph by uploading it, and nothing in the frontend may outrank that",
    uploaded.src === "https://cdn.sanity.io/images/x/y/uploaded-by-the-owner.jpg"
  );
  ok(
    "coverFor() dropped the Studio cover's dimensions. Without them the frame has no shape " +
      "to take and falls back to a fixed box, which crops the upload",
    uploaded.width === 1600 && uploaded.height === 2000
  );
  ok(
    "coverFor() dropped the Studio hotspot. It is the only way the owner can say which part " +
      "of a cover survives where something has to be cropped",
    uploaded.focus === "40% 25%"
  );
  ok(
    `coverFor() carried the registry's credit onto an uploaded photograph ` +
      `(${JSON.stringify(uploaded.credit)}). That credit describes a different file, and ` +
      `printing it here attributes one picture's provenance to another`,
    uploaded.credit === undefined
  );

  // And with no upload, nothing changes: the registry entry is still the
  // cover, credit and all.
  const fallback = coverFor({ slug: "white-desert" });
  ok(
    "coverFor() returned no cover for a shoot with no Studio upload. The hardcoded map is " +
      "still the default and removing an upload must fall back to it, not to an empty slot",
    fallback.src === shootArt["white-desert"]!.card.src && fallback.fromStudio === false
  );

  // Independence. Changing one shoot's cover must not reach another.
  const other = coverFor({ slug: "fayoum", image: "https://cdn.sanity.io/images/x/y/only-fayoum.jpg" });
  ok(
    "coverFor() let one shoot's Studio cover leak into another's. Each shoot's cover is its " +
      "own document field and they cannot be allowed to share",
    other.src !== coverFor({ slug: "white-desert" }).src
  );

  // An upload with no alt text still gets one. An empty alt is an
  // accessibility failure, and the registry's alt describes the same shoot.
  const noAlt = coverFor({ slug: "white-desert", image: "https://cdn.sanity.io/x.jpg" });
  ok(
    "coverFor() returned an empty alt for an uploaded cover. Falling back to the shoot's " +
      "existing description is wrong only if it is missing too",
    noAlt.alt.trim().length > 0
  );
}

// ---------------------------------------------------------------------------
// THE WHOLE CHAIN FROM THE STUDIO UPLOAD TO THE RENDERED FRAME.
//
// coverFor() is tested above against a package object. This tests the step
// BEFORE it: that mergePackages() actually builds that object out of a Sanity
// document, with the URL, the dimensions and the hotspot all arriving
// together.
//
// It is a separate check because that is where the last four of these broke.
// `partyPricing` and `tourItinerary` were simply missing from the object
// mergePackages() returns, type checking passed because both are optional on
// FlyingDressPackage, and the owner's $75 Fayoum tour had never rendered in
// production. Three new optional fields on the same object is the same trap
// laid again, so it gets a check that reads the output rather than the type.
//
// Proven by deleting imageWidth from the merged object: red.
{
  const doc = {
    slug: "fayoum",
    name: null, title: null, eyebrow: null, order: null, priceUsd: null,
    durationNote: null, eyeSlug: null, priceStoryHeading: null, priceStoryBody: null,
    intro: null, metaDescription: null, whyThis: null, gettingThere: null,
    visualDirection: null,
    imageUrl: "https://cdn.sanity.io/images/x/y/cover.jpg",
    imageWidth: 1200,
    imageHeight: 1600,
    imageHotspotX: 0.5,
    imageHotspotY: 0.25,
    imageAlt: "A dress on the Fayoum dunes",
    tone: "fayoum",
    timeline: null, faqs: null,
  };
  const merged = mergePackages([doc])[0]!;

  ok(
    "mergePackages() dropped the Studio cover's URL, so uploading one in the Studio would " +
      "change nothing on the site",
    merged.image === "https://cdn.sanity.io/images/x/y/cover.jpg"
  );
  ok(
    `mergePackages() dropped the cover's pixel size (${merged.imageWidth}x${merged.imageHeight}). ` +
      "Without it the frame has no shape to take and falls back to a fixed box, which crops " +
      "the upload and shifts the layout as it loads",
    merged.imageWidth === 1200 && merged.imageHeight === 1600
  );
  ok(
    `mergePackages() did not turn the Studio hotspot into a focal point (${merged.imageFocus}). ` +
      "Expected \"50% 25%\" from x=0.5 y=0.25",
    merged.imageFocus === "50% 25%"
  );

  // And the dimensions must not be taken from the content file while the URL
  // comes from Studio: that describes one photograph with another's shape.
  const urlOnly = mergePackages([{ ...doc, imageWidth: null, imageHeight: null, imageHotspotX: null, imageHotspotY: null }])[0]!;
  ok(
    "mergePackages() filled a Studio cover's missing dimensions from the content file. Those " +
      "numbers belong to a different photograph; reserving that box and fitting this picture " +
      "into it is the cropping bug, not a fallback",
    urlOnly.imageWidth === null && urlOnly.imageHeight === null && urlOnly.imageFocus === undefined
  );

  // Half a hotspot is not a hotspot.
  ok(
    "hotspotToFocus() accepted a half-written hotspot. Sanity writes x and y together, and " +
      "centring one axis while honouring the other looks deliberate and is not",
    hotspotToFocus(0.5, null) === undefined && hotspotToFocus(null, 0.5) === undefined
  );
  ok(
    "hotspotToFocus() does not clamp out-of-range coordinates to the frame",
    hotspotToFocus(-1, 2) === "0% 100%"
  );
}

// ---------------------------------------------------------------------------
// EVERY DRESS KNOWS WHICH DRIVE FOLDER IT CAME FROM, AND YELLOW IS NOT ONE.
//
// The owner approved the colour mapping on 20 November 2026 after five of the
// thirteen were established by eye rather than from memory: Purple is
// Lavender and not Orchid, Magenta is Orchid, Em. Green is Emerald, Green is
// Verdant, Pink is Hot Pink. Those five are the ones a reader would notice
// immediately and a writer would never catch, because the error is invisible
// in text and obvious in a photograph.
//
// The mapping is checked rather than trusted because it is the thing that
// decides which folder a dress article pulls its pictures from. A drifted
// entry does not throw: it quietly illustrates an article about Emerald with
// photographs of Verdant.
//
// YELLOW IS THE POINT OF THE SECOND HALF. The Drive has a fourteenth colour
// folder with no dress to belong to. It is excluded until the owner says what
// it is, and this check is what stops it being added by someone who finds
// thirteen folders mapped, one spare, and assumes.
//
// Proven by pointing emerald at "Green": red, naming both dresses that then
// claim the same folder. And by adding a yellow entry: red.
{
  const folders = Object.values(DRIVE_COLOUR_FOLDER);

  for (const dress of FLYING_DRESS_COLLECTION) {
    ok(
      `dress "${dress.id}" has no Drive colour folder recorded in DRIVE_COLOUR_FOLDER, so nobody ` +
        `pulling photographs for it knows which of the fourteen folders to open`,
      typeof DRIVE_COLOUR_FOLDER[dress.id] === "string"
    );
  }

  const ids = new Set(FLYING_DRESS_COLLECTION.map((d) => d.id));
  for (const key of Object.keys(DRIVE_COLOUR_FOLDER)) {
    ok(
      `DRIVE_COLOUR_FOLDER maps "${key}", which is not a dress in the collection. If a dress was ` +
        `retired its mapping goes with it; if this is the Yellow folder, it stays out until the ` +
        `owner says whether it is Ginger, a second marigold, or discontinued`,
      ids.has(key)
    );
  }

  // Two dresses sharing a folder means one of them is about to be illustrated
  // with the other's photographs.
  for (const folder of new Set(folders)) {
    const claimants = Object.entries(DRIVE_COLOUR_FOLDER)
      .filter(([, f]) => f === folder)
      .map(([d]) => d);
    ok(
      `Drive folder "${folder}" is claimed by more than one dress (${claimants.join(", ")}). One of ` +
        `them will be illustrated with the other's photographs, which is invisible in the text ` +
        `and obvious in the picture`,
      claimants.length === 1
    );
  }

  ok(
    `the "Yellow" Drive folder is mapped to a dress. It is excluded on purpose: all thirteen ` +
      `dresses are accounted for without it, and until the owner confirms what it is, publishing ` +
      `it risks showing a customer a dress they cannot book`,
    !folders.includes("Yellow")
  );
}

// ---------------------------------------------------------------------------
// THE THIRTEEN PER-DRESS WARDROBE PAGES
//
// /wardrobe/[slug], one page per garment, each carrying real client frames
// resized out of the Drive colour folders. The failures worth catching here
// are the ones that are invisible on screen: a frame referenced but never
// installed, a declared dimension that no longer matches the file, a page
// quietly claiming more client sessions than it has, and a generated frame
// getting into a product gallery.
//
// Each assertion below was proven by breaking it and watching it go red, then
// restored. What broke what is recorded against each one.
// ---------------------------------------------------------------------------
{
  const WARDROBE_DIR = "public/photos/flying-dresses/wardrobe";

  // Both directions, so a dress added to the collection without a page shows
  // up, and so does a page for a dress that no longer exists.
  // Proven by deleting the Orchid entry from dressPages: red both ways.
  for (const outfit of FLYING_DRESS_COLLECTION) {
    ok(
      `the dress "${outfit.id}" is in the collection but has no /wardrobe/${outfit.id} page. ` +
        "Every dress gets a page or the wardrobe index links to a 404",
      dressPages.some((d) => d.id === outfit.id)
    );
  }
  for (const page of dressPages) {
    ok(
      `dressPages has an entry for "${page.id}", which is not a dress in FLYING_DRESS_COLLECTION`,
      FLYING_DRESS_COLLECTION.some((o) => o.id === page.id)
    );
  }

  const seenFiles = new Map<string, string>();
  for (const page of dressPages) {
    // A gallery of one is not a gallery, and more than six stops being a
    // product page and starts being a contact sheet.
    // Proven by slicing Cherry's frames to one: red.
    ok(
      `/wardrobe/${page.id} has ${page.frames.length} frames. A dress page carries between 2 and 6`,
      page.frames.length >= 2 && page.frames.length <= 6
    );

    // NAMED sessions only. The page's heading counts the same way, and the
    // two must not drift, because the heading is the claim and this is the
    // thing holding it up.
    const shoots = new Set(
      page.frames.filter((f) => f.shoot !== UNATTRIBUTED_SHOOT).map((f) => f.shoot)
    );
    // THE HONESTY RULE. "On N different people" is the whole argument these
    // pages make, so a page that cannot make it has to say so instead.
    //
    // Proven by deleting Golden's note: red, naming Golden.
    //
    // WHAT IT DOES NOT CATCH, stated because I wrote the opposite first and
    // the break test disagreed: relabelling an unattributed frame with an
    // invented person's name is GREEN here, because two names is two names
    // as far as this can tell. Nothing automatic can catch a fabricated
    // session; that is a judgement made when the frame is selected, and the
    // only defence is that UNATTRIBUTED_SHOOT exists so the honest option is
    // the easy one. This rule covers the case that is mechanical: a page that
    // cannot show a range and does not admit it.
    ok(
      `/wardrobe/${page.id} has frames from fewer than two named client sessions and carries no ` +
        "note saying so. A page showing one person while the gallery heading implies a range is " +
        "the quiet overclaim these pages exist to avoid",
      shoots.size > 1 || Boolean(page.note)
    );

    // An unattributed frame is a real photograph with no session recorded, so
    // it can never be the only thing a page rests on.
    // Proven by marking every Snowy frame unattributed: red.
    ok(
      `/wardrobe/${page.id} has no frame from a named client session at all`,
      page.frames.some((f) => f.shoot !== UNATTRIBUTED_SHOOT)
    );

    for (const frame of page.frames) {
      const path = `${WARDROBE_DIR}/${frame.file}`;

      // Proven by renaming aqua-estele-124.jpg: red, naming the file.
      ok(
        `/wardrobe/${page.id} references ${frame.file}, which is not in ${WARDROBE_DIR}`,
        existsSync(path)
      );
      if (!existsSync(path)) continue;

      // One frame, one dress. A file reused across two pages means one of the
      // two is showing a customer the wrong garment.
      // Proven by pointing Orchid's first frame at a Cherry file: red.
      const already = seenFiles.get(frame.file);
      ok(
        `${frame.file} is used by both /wardrobe/${already} and /wardrobe/${page.id}`,
        already === undefined
      );
      seenFiles.set(frame.file, page.id);

      // A PHOTOGRAPH CARRIES EXIF. A GENERATED FRAME DOES NOT.
      //
      // The same rule the /shoots/photo/ directory already runs, applied here
      // because the resize that installs these files preserves EXIF on
      // purpose. The older dress-*.jpg files predate that and were saved
      // without it, which is why this is scoped to this directory rather than
      // to the whole folder.
      //
      // Proven by re-saving aqua-estele-124.jpg through Pillow without the
      // exif argument: red, naming the file. Restored from the original.
      const bytes = readFileSync(path).toString("latin1");
      ok(
        `${path} carries no EXIF block. Every frame installed here kept one, and no generated ` +
          "frame has one, so a file without EXIF is either generated or has been re-saved by " +
          "something that stripped it. Neither may sit in a product gallery as client photography",
        bytes.slice(0, 200_000).includes("Exif\u0000\u0000")
      );

      // And the other half: no generative assertion in the bytes.
      //
      // WHAT IT CATCHES AND WHAT IT DOES NOT, because the break test taught
      // me the difference. Copying the rejected Firefly Fayoum frame over one
      // of these byte for byte is red on this line, naming the file. Copying
      // it through the Pillow resize that installs these frames is NOT: that
      // re-encode drops the APP11 segment the manifest lives in, so the file
      // arrives looking as innocent as a camera original and only the EXIF
      // rule above still applies to it.
      //
      // So this catches a frame dropped into the directory by hand, which is
      // the realistic mistake, and it cannot catch one laundered through the
      // install script. The same one-way exposure the /shoots/ table has, and
      // in the same harmless direction.
      ok(
        `${path} carries a generative provenance assertion. These pages show client photography ` +
          "only; a composited frame belongs under /shoots/retouched/ with a credit that says so",
        !/c2pa\.created|trainedAlgorithmicMedia/i.test(bytes.slice(0, 400_000))
      );

      // Declared dimensions are what stops the gallery distorting a frame or
      // shifting layout. They are only useful while they are true.
      // Proven by changing one h to 1000: red, naming the file and both pairs.
      const dim = imageSizeOf(path);
      ok(
        `${frame.file} is declared ${frame.w}x${frame.h} but the file is ${dim.width}x${dim.height}`,
        dim.width === frame.w && dim.height === frame.h
      );
    }

    // Proven by pointing Cherry's first related entry at "cherry": red.
    for (const rel of page.related) {
      ok(
        `/wardrobe/${page.id} lists "${rel.id}" as a related dress, which is not a dress id`,
        FLYING_DRESS_COLLECTION.some((o) => o.id === rel.id)
      );
      ok(
        `/wardrobe/${page.id} lists itself as a related dress`,
        rel.id !== page.id
      );
    }
  }

  // Every installed file is used. An orphan here is 175KB of dead weight and,
  // more usefully, a sign that a frame was swapped and the old one left.
  // Proven by copying a file to wardrobe/unused.jpg: red, naming it.
  for (const file of readdirSync(WARDROBE_DIR).filter((f) => f.endsWith(".jpg"))) {
    ok(
      `${WARDROBE_DIR}/${file} is not referenced by any dress page`,
      seenFiles.has(file)
    );
  }

  // THE PRICE. One figure, the published one, stated once and shared by all
  // thirteen so no page can drift into implying a colour surcharge.
  // Proven by changing the note to $209: red.
  ok(
    `the shared wardrobe price note does not state the published $199 per person. It reads: ` +
      `"${WARDROBE_PRICE_NOTE}"`,
    WARDROBE_PRICE_NOTE.includes("$199 per person")
  );
  for (const page of dressPages) {
    const prose = [page.colour, page.fabric, ...page.againstTheGround, page.note ?? ""].join(" ");
    const prices = prose.match(/\$\d+/g) ?? [];
    ok(
      `/wardrobe/${page.id} states a price in its prose (${prices.join(", ")}). The price lives in ` +
        "one shared note so thirteen pages cannot disagree about it",
      prices.length === 0
    );
  }
}

// ---------------------------------------------------------------------------
// PHOTOGRAPHS INSIDE ARTICLES
//
// Added with the field itself on 25 November 2026. The articles are the one
// place on this site where a frame is chosen by whoever is writing rather
// than pulled from a registry that is already guarded, so the same rules the
// wardrobe pages live under apply here: the file exists, its declared size is
// its real size, it carries EXIF, it carries no generative assertion, and it
// names the session it came from.
//
// Each proven by breaking it and watching it go red. The file-exists one was
// written because a break test found it missing: pointing a frame at a file
// that is not there was GREEN before this block existed.
// ---------------------------------------------------------------------------
{
  const STORY_DIR = "public/photos/flying-dresses/stories";
  const storyFrames: { story: string; frame: StoryFrame }[] = [];
  for (const story of flyingDressStories) {
    if (story.hero) storyFrames.push({ story: story.slug, frame: story.hero });
    for (const section of story.sections) {
      if (section.image) storyFrames.push({ story: story.slug, frame: section.image });
    }
  }

  for (const { story, frame } of storyFrames) {
    const path = frame.src.startsWith("/")
      ? `public${frame.src}`
      : `${STORY_DIR}/${frame.src}`;

    // Proven by renaming proposal-rose-heart.jpg in the content file: red.
    ok(
      `story ${story} shows "${frame.src}", which is not a file at ${path}`,
      existsSync(path)
    );
    if (!existsSync(path)) continue;

    // Proven by emptying a frame's shoot: red.
    ok(
      `story ${story} shows "${frame.src}" with no session named. Every frame of a person on ` +
        "this site is a real client shoot and the caption says which; a frame that cannot be " +
        `traced uses UNATTRIBUTED_STORY_SHOOT instead of a name that sounds plausible`,
      frame.shoot.trim().length > 0
    );

    // Proven by changing a declared h to 900: red, naming both pairs.
    const dim = imageSizeOf(path);
    ok(
      `story ${story} declares "${frame.src}" as ${frame.w}x${frame.h}, but the file is ` +
        `${dim.width}x${dim.height}`,
      dim.width === frame.w && dim.height === frame.h
    );

    const bytes = readFileSync(path).toString("latin1");
    // Proven by re-saving a frame through Pillow with no exif argument: red.
    ok(
      `${path} carries no EXIF block. Every frame installed for an article kept one, and no ` +
        "generated frame has one, so a file without EXIF is either generated or has been " +
        "re-saved by something that stripped it",
      bytes.slice(0, 200_000).includes("Exif\u0000\u0000")
    );
    // Proven by copying the rejected Firefly composite over a frame: red on
    // this line, naming the file. Note what it matched on, because it is not
    // what the pattern looks like it says: that file carries no literal
    // "trainedAlgorithmicMedia", it carries "compositeWithTrainedAlgorithmicMedia",
    // and the case-insensitive flag is what catches it. Both belong here.
    //
    // The generated Rooftop Birthday PNG also goes red, but on the dimension
    // rule above rather than this one, because a PNG has no JPEG frame header
    // to read. Worth saying rather than claiming a cleaner result than the
    // test gave.
    //
    // Same one-way limitation as the wardrobe rule: a file laundered through
    // the Pillow resize loses its manifest, and only the EXIF rule still
    // applies to it.
    ok(
      `${path} carries a generative provenance assertion. Articles show client photography only`,
      !/c2pa\.created|trainedAlgorithmicMedia/i.test(bytes.slice(0, 400_000))
    );
  }

  // Everything installed is used. An orphan means a frame was swapped and the
  // old one left behind.
  // Proven by copying a frame to stories/unused.jpg: red, naming it.
  const used = new Set(
    storyFrames.map(({ frame }) =>
      frame.src.startsWith("/") ? frame.src.split("/").pop()! : frame.src
    )
  );
  if (existsSync(STORY_DIR)) {
    for (const file of readdirSync(STORY_DIR).filter((f) => f.endsWith(".jpg"))) {
      ok(`${STORY_DIR}/${file} is not shown by any article`, used.has(file));
    }
  }
}

// ---------------------------------------------------------------------------
// THE BRAND'S *.vercel.app HOSTNAMES MUST NOT BE INDEXABLE.
//
// Measured on 3 December 2026: https://flying-dresses-egypt.vercel.app/
// robots.txt answered 200, publicly, with `Allow: /` and NO x-robots-tag —
// cached, so crawlers had already had it. Egypt Eye tags its own deployment
// hostnames `noindex, nofollow` near the bottom of src/proxy.ts; this brand
// returns from its branch before reaching that line, so its three generated
// hostnames were a complete, crawlable second copy of the site, competing
// with a domain that is new and has the least authority to win.
//
// Asserted on the code rather than over the network because the guard has to
// run offline. Comments are stripped first: this file's own note above
// contains every phrase a naive grep would match.
{
  const proxySource = withoutComments(read("src/proxy.ts"));
  const brandBranch = /isFlyingDressesHost\(host\)\)\s*\{([\s\S]{0,900}?)\n  \}/.exec(proxySource);
  ok(
    "could not find the Flying Dresses branch in src/proxy.ts to check its noindex header",
    brandBranch !== null
  );
  if (brandBranch) {
    const branch = brandBranch[1];
    ok(
      "the Flying Dresses branch no longer sets x-robots-tag on its *.vercel.app hostnames — the whole brand becomes a crawlable duplicate on a second hostname",
      /x-robots-tag/i.test(branch) && /noindex/i.test(branch)
    );
    ok(
      "the noindex is not restricted to .vercel.app hosts — tagging the real domain noindex would remove the brand from Google entirely",
      /\.vercel\.app/.test(branch)
    );
  }
}

if (errors.length > 0) {
  console.error("check-flying-dresses: FAILED\n");
  for (const error of errors) console.error(`  ✗ ${error}`);
  console.error("");
  process.exit(1);
}

console.log(
  `check-flying-dresses: ok — ${packages.length} photoshoots all pointing at a real bookable product, ` +
    `${rentalServices.length} hire services none of which can carry a price, ` +
    `${FLYING_DRESS_COLLECTION.length} dresses and ${MENS_OUTFITS.length} gawns from one shared wardrobe, ` +
    `${Object.values(allSlots).filter((s) => s.kind === "agency" || s.kind === "location").length} ` +
    `photographs, ${Object.values(allSlots).filter((s) => s.kind === "reference").length} credited generated scenes and ${Object.values(allSlots).filter((s) => s.kind === "styled").length} styled ` +
    `composites all present, ${Object.values(allSlots).filter((s) => s.kind === "empty").length} ` +
    "labelled gaps, " +
    `${flyingDressStories.length} stories none of which duplicate a slug on egypteyetravel.com, ` +
    `${marqueePlaces.length + marqueeColours.length} ribbon frames all present and parked under reduced motion, ` +
    "reduced motion disables the timelines, and no enquiry claims to be a booking."
);
