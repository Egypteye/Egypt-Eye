import { unsplashUrl } from "./unsplash";
import type { Photoshoot } from "./types";
import { FLYING_DRESS_OUTFITS } from "./outfitCollection";

// The wardrobe — thirteen flying dresses and five traditional men's gawns —
// used to be declared here. It now lives in content/outfitCollection.ts,
// because Flying Dresses Egypt (content/flyingDresses.ts) sells the same
// physical garments and a second copy of the list would let the two brands
// drift until they disagreed about one wardrobe. That file carries the
// reasoning for every value in it, including why the men's outfits are
// photo-less and why `BronZey` keeps its capital.

/**
 * The times the Sand Dunes and Fayoum shoots offer, and the add-ons all three
 * sell. The rooftop keeps its own list below, which stops at 3pm because the
 * roof closes at four and a session runs 30-45 minutes; the Studio currently
 * offers it a 4pm slot the roof cannot accommodate, which is flagged to the
 * owner rather than copied in here.
 *
 * SANITY IS THE AUTHORITY FOR BOTH. These are the fallback, and they exist
 * because the fallback is not theoretical: a cold lambda whose first Sanity
 * fetch fails renders from this file, and that is exactly what the Fayoum
 * checkout did for the first minute after a deploy. With these fields absent
 * it served a free-text "Time of day" box and no add-ons at all — the booking
 * form quietly missing two of its sections, on the page that takes the money.
 *
 * Kept in step with the Studio deliberately, for the same reason the prices
 * below were corrected against it: a fallback that disagrees with the CMS is
 * invisible until the moment it is load-bearing.
 */
const FLYING_DRESS_TIME_SLOTS = [
  "7:00 AM",
  "8:00 AM",
  "9:00 AM",
  "10:00 AM",
  "11:00 AM",
  "12:00 PM",
  "1:00 PM",
  "2:00 PM",
  "3:00 PM",
  "4:00 PM",
];

/**
 * Only the fixed-price add-ons, and that is the rule rather than the current
 * contents. Light makeup, the hairdresser and the custom dress are all quoted
 * "from", and a price that moves after payment is the one thing the deposit
 * flow must never do — they stay in each product's `addOns` prose and are
 * handled by enquiry. See lib/booking/extras.ts.
 */
const FLYING_DRESS_EXTRAS = [
  { label: "Full Makeup", priceUsd: 45 },
  { label: "2 Instagram Reels", priceUsd: 25 },
  { label: "Extra Dress", priceUsd: 99 },
];

// Photoshoot Packages — Egypt Eye's signature products.

export const photoshoots: Photoshoot[] = [
  {
    slug: "exclusive-pyramids-photoshoot",
    title: "Exclusive Pyramids Photoshoot",
    duration: "1–2 hours",
    price: { amount: 75, originalAmount: 100, currency: "USD" },
    locations: ["Giza Pyramids", "Nine Pyramids View"],
    imageLabel: "Pyramids Photoshoot",
    imageTone: "giza",
    image: "https://images.unsplash.com/photo-1566288623394-377af472d81b?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&q=80&w=1600",
    description:
      "A private, professionally directed photoshoot at the Pyramids of Giza — built for travelers who want cinematic, Instagram-ready memories, not just snapshots.",
    goodFor: ["Solo travelers", "Couples", "Families", "Influencers & content creators"],
    included: [
      "Private professional photographer",
      "Professional camera equipment",
      "Private transportation",
      "Parking & road tolls",
      "80+ edited pictures",
      "24-hour follow-up service",
    ],
    addOns: [
      "Professional video Reel",
      "Arabian horse photography",
      "Camel experience",
      "Group photoshoot",
    ],

    // The booking popup's dropdown. Giza is shot in the morning: the light is
    // usable and the plateau is bearable to walk on, which is why there is no
    // afternoon slot to offer. "Request another time" is always available in
    // the popup itself, so this is the shortlist rather than the limit.
    timeSlots: ["9:00 AM", "11:00 AM"],

    // Priced extras, selectable while booking. These overlap the prose
    // `addOns` list above on purpose: that list is what the page describes,
    // this one is what a customer can actually tick and be quoted for.
    //
    // Settled with the balance, never taken with the deposit — the PayPal
    // payment link is one fixed amount per tier and cannot charge a variable
    // total. See lib/booking/extras.ts.
    extras: [
      { label: "Camel Ride", priceUsd: 25 },
      { label: "Running Horse Ride", priceUsd: 60 },
      { label: "Jumping Horse", priceUsd: 25 },
      { label: "Egyptian Scarf", priceUsd: 20 },
      { label: "Video Reels", priceUsd: 25 },
    ],
    delivery: [
      "80+ edited pictures",
      "Raw, unedited photos the same day",
      "Optional larger gallery: 100+ high-resolution edited images within 5 days",
    ],
    faqs: [
      {
        question: "How long is the session, and how many photos do I get?",
        answer:
          "One to two hours at Giza. You receive 80+ edited pictures, plus the raw, unedited files the same day. If you want a larger set, there is an optional gallery of 100+ high-resolution edited images delivered within five days.",
      },
      {
        question: "Where exactly do you shoot?",
        answer:
          "Two locations: the Pyramids of Giza themselves, and the Nine Pyramids View, the vantage point that lines all nine up in a single frame. Private transport between them, parking and road tolls are included.",
      },
      {
        question: "Can I add a horse or a camel?",
        answer:
          "Yes. Arabian horse photography, a camel experience, a professional video Reel and a group photoshoot are all available as add-ons. Tell us when you book so we can build the time in.",
      },
      {
        question: "Do I need to know how to pose?",
        answer:
          "No. The photographer directs the whole session. Bring shoes you can walk in \\u2014 the ground around the plateau is uneven sand and stone \\u2014 and a second outfit if you want one, since a two-hour session has room for a change.",
      },
    ],
    destinations: ["Giza"],
  },
  {
    slug: "flying-dress-photoshoot",
    // The dress collection. The same one for all three Flying Dress products;
    // switch any off per product in the Studio.
    outfits: FLYING_DRESS_OUTFITS,
    timeSlots: FLYING_DRESS_TIME_SLOTS,
    extras: FLYING_DRESS_EXTRAS,
    title: "Sand Dunes Flying Dress Photoshoot",
    duration: "1 hour",
    // Verified against the live Sanity dataset (project eoashi0y, production)
    // rather than guessed: price.amount 179, originalAmount 179, no discount.
    //
    // This fallback used to read $199 with an originalAmount of $250 — a price
    // this shoot has not charged and a strike-through discount Sanity does
    // not have. Sanity wins wholesale, so it was invisible in production and
    // would only have surfaced if the CMS were unreachable: the one moment a
    // wrong price is most expensive and least likely to be noticed. It also
    // made the two brands disagree, because Flying Dresses Egypt reads the
    // same figure from content/flyingDresses.ts and had the live one.
    price: { amount: 179, currency: "USD" },
    locations: ["Sand Dunes"],
    imageLabel: "Flying Dress in the Sand Dunes",
    imageTone: "desert",
    image: "https://images.unsplash.com/photo-1771480432108-f4dc7bee6461?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&q=80&w=1600",
    description:
      "Egypt's first Flying Dress experience — a dramatic, editorial-style shoot in a flowing dress of your chosen color, out among the desert's sand dunes, directed by our photographers at secret, uncrowded locations away from the crowds.",
    goodFor: [
      "Solo travelers",
      "Engagements & proposals",
      "Couples",
      "Fashion shoots",
      "Personal content",
    ],
    included: [
      "Flying dress in your chosen color",
      "Professional photographer & posing direction",
      "Private transportation, pickup and return",
      "Secret, less crowded locations",
      "Edited images",
      "Egyptian souvenir",
    ],
    addOns: ["High-end retouching upgrade"],
    delivery: ["Professionally edited image gallery", "Optional high-end retouching"],
    faqs: [
      {
        question: "Do I need to bring the dress?",
        answer:
          "No. The flying dress is included, in the colour you choose. Tell us which when you book.",
      },
      {
        question: "How long is it, and where?",
        answer:
          "One hour among the desert's sand dunes, at locations we keep off the usual route so you are not shooting around other people. Private transport there and back is included.",
      },
      {
        question: "I have never modelled. Will I know what to do?",
        answer:
          "You do not need to. The photographer directs the entire session \\u2014 where to stand, how to hold the dress, when to move \\u2014 and the dress does most of the work once the wind catches it.",
      },
      {
        question: "What do I get afterwards?",
        answer:
          "A professionally edited image gallery, and an Egyptian souvenir to take home. High-end retouching is available as an upgrade.",
      },
    ],
    destinations: ["Giza"],
  },
  {
    slug: "fayoum-flying-dress-photoshoot",
    // The dress collection. The same one for all three Flying Dress products;
    // switch any off per product in the Studio.
    outfits: FLYING_DRESS_OUTFITS,
    timeSlots: FLYING_DRESS_TIME_SLOTS,
    extras: FLYING_DRESS_EXTRAS,
    title: "Fayoum Flying Dress Photoshoot",
    duration: "1 hour",
    // Verified against the live Sanity dataset (project eoashi0y, production)
    // rather than guessed: price.amount 349, originalAmount 349, no discount.
    //
    // This fallback used to read $219 with an originalAmount of $270 — a price
    // this shoot has not charged and a strike-through discount Sanity does
    // not have. Sanity wins wholesale, so it was invisible in production and
    // would only have surfaced if the CMS were unreachable: the one moment a
    // wrong price is most expensive and least likely to be noticed. It also
    // made the two brands disagree, because Flying Dresses Egypt reads the
    // same figure from content/flyingDresses.ts and had the live one.
    price: { amount: 349, currency: "USD" },
    locations: ["Fayoum — Wadi El Rayan & the Magic Lake"],
    imageLabel: "Flying Dress in Fayoum",
    imageTone: "desert",
    image: "https://images.unsplash.com/photo-1762604407380-87bff2e28eca?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&q=80&w=1600",
    description:
      "The Flying Dress experience out at Fayoum's Wadi El Rayan and the Magic Lake — a flowing dress of your chosen color against the oasis's water and dunes, directed by our photographers away from the crowds.",
    goodFor: [
      "Solo travelers",
      "Engagements & proposals",
      "Couples",
      "Fashion shoots",
      "Personal content",
    ],
    included: [
      "Flying dress in your chosen color",
      "Professional photographer & posing direction",
      "Private transportation, pickup and return from Cairo",
      "Wadi El Rayan & Magic Lake access",
      "Edited images",
      "Egyptian souvenir",
    ],
    addOns: ["High-end retouching upgrade"],
    delivery: ["Professionally edited image gallery", "Optional high-end retouching"],
    faqs: [
      {
        question: "How far is Fayoum from Cairo?",
        answer:
          "Roughly a two-hour drive each way. Private transport, pickup and return from Cairo are included, so the journey is part of the booking rather than something to arrange separately.",
      },
      {
        question: "How is this different from the sand dunes shoot?",
        answer:
          "The setting. The dunes session is pure desert; Fayoum puts the dress against water \\u2014 Wadi El Rayan and the Magic Lake \\u2014 with dunes behind. Access to both sites is included here.",
      },
      {
        question: "Is the dress included?",
        answer:
          "Yes, in the colour you choose, along with the photographer and posing direction throughout the hour.",
      },
      {
        question: "What do I receive?",
        answer:
          "A professionally edited image gallery and an Egyptian souvenir. High-end retouching is an optional upgrade.",
      },
    ],
    destinations: ["Fayoum"],
  },
  {
    slug: "jumping-horse-photoshoot",
    title: "Jumping Horse Photoshoot",
    duration: "1–2 hours",
    price: { amount: 120, originalAmount: 150, currency: "USD" },
    locations: ["Giza Pyramids", "Nine Pyramids View"],
    imageLabel: "Jumping Horse at the Pyramids",
    imageTone: "giza",
    image: "https://images.unsplash.com/photo-1782938397690-fca3ac1a3158?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&q=80&w=1600",
    description:
      "A high-energy, action photoshoot at the Nine Pyramids View — you and a trained horse mid-jump against the Pyramids, directed and timed by our photographers for the shot.",
    goodFor: ["Solo travelers", "Couples", "Equestrians", "Influencers & content creators"],
    included: [
      "Private transfer to the Pyramids area",
      "Access to the Nine Pyramids View",
      "Trained horse & professional handler",
      "Private professional photographer",
      "Edited images",
    ],
    addOns: ["Horse riding experience through the desert"],
    delivery: ["Professionally edited image gallery", "Raw, unedited photos the same day"],
    faqs: [
      {
        question: "Do I have to ride the horse?",
        answer:
          "No. A professional handler is with the horse throughout, and the shot is built around you and the horse in frame together. If you do want to ride, a desert riding experience is available as an add-on.",
      },
      {
        question: "Is the horse trained for this?",
        answer:
          "Yes. A trained horse and its handler are included, and the jump is timed by the photographer rather than left to chance \\u2014 which is what the one-to-two-hour window is for.",
      },
      {
        question: "Where is the Nine Pyramids View?",
        answer:
          "A vantage point in the Giza desert where all nine pyramids of the plateau line up in one frame. Private transfer there and access are both included.",
      },
      {
        question: "When do I get the photos?",
        answer:
          "The raw, unedited files the same day, and a professionally edited gallery after that.",
      },
    ],
    destinations: ["Giza"],
  },
  {
    slug: "running-horse-video-jumping-horse-photoshoot",
    title: "Running Horse Video + Jumping Horse Photoshoot",
    duration: "1–2 hours",
    price: { amount: 160, originalAmount: 195, currency: "USD" },
    locations: ["Giza Pyramids", "Nine Pyramids View"],
    imageLabel: "Running Horse at the Pyramids",
    imageTone: "giza",
    image: "https://images.unsplash.com/photo-1778402634289-f434588c4e68?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&q=80&w=1600",
    description:
      "The Jumping Horse Photoshoot at the Nine Pyramids View, paired with a cinematic running-horse video — the horse galloping at full stride with the Pyramids in the background, filmed and directed by our team.",
    goodFor: ["Solo travelers", "Couples", "Equestrians", "Influencers & content creators"],
    included: [
      "Private transfer to the Pyramids area",
      "Access to the Nine Pyramids View",
      "Trained horse & professional handler",
      "Private professional photographer",
      "Jumping horse photoshoot with the Pyramids",
      "Edited images",
    ],
    addOns: ["Running horse video experience with the Pyramids in the background"],
    // "Horse galloping" is the phrase people are searching for; "Running
    // Horse" is the phrase this product has always been sold under and is
    // referenced by in half a dozen articles. Both are carried, neither is
    // repeated for its own sake.
    //
    // Set in BOTH places on purpose. hardenPhotoshoot() gap-fills the arrays
    // and mergePhotoshootWithLocal() gap-fills the image, but nothing
    // gap-fills `seo` — so for a slug that has a Studio document, the value
    // that reaches the page is Sanity's, and this copy is the fallback and
    // the string the i18n pipeline extracts.
    seo: {
      // No "| Egypt Eye" here: [locale]/layout.tsx sets
      // `template: "%s | ${site.shortName}"`, so the brand is appended to
      // every title already. Including it produced
      // "... | Egypt Eye | Egypt Eye" on the live page.
      seoTitle: "Horse Galloping at the Pyramids \u2014 Running Horse Video",
      seoDescription:
        "A cinematic horse galloping video at the Nine Pyramids View, paired with the Jumping Horse Photoshoot \u2014 a running horse at full stride with the Giza Pyramids behind it, filmed by our team.",
    },
    delivery: ["Professionally edited image gallery", "Raw, unedited photos the same day"],
    faqs: [
      {
        question: "What does this add over the jumping horse photoshoot?",
        answer:
          "A cinematic video of the horse at full gallop with the Pyramids behind it, filmed and directed by our team, on top of the same jumping-horse stills.",
      },
      {
        question: "How long does it take?",
        answer:
          "One to two hours at the Nine Pyramids View \\u2014 the same window as the stills-only session, since the video is filmed in the same setup.",
      },
      {
        question: "Is riding involved?",
        answer:
          "Not unless you want it to be. A trained horse and handler are included, and the galloping shots are theirs to run.",
      },
      {
        question: "What do I receive?",
        answer:
          "The raw, unedited photos the same day, a professionally edited image gallery, and the running-horse video.",
      },
    ],
    destinations: ["Giza"],
  },
  {
    slug: "pyramids-proposal-romance-setup",
    title: "Pyramids Proposal Romance Setup",
    duration: "1 hour",
    price: { amount: 150, currency: "USD" },
    locations: ["Giza Pyramids", "Nine Pyramids View"],
    imageLabel: "Pyramids Proposal Setup",
    imageTone: "giza",
    image: "https://images.unsplash.com/photo-1597500993730-613ee0eab73b?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&q=80&w=1600",
    description:
      "A private, beautifully styled proposal setup overlooking the Pyramids of Giza — romantic decorations, flowers, and candlelight, arranged and ready before you arrive, so all that's left is the moment itself. Pricing depends on the setup and style you choose. This is enquiry-only — our team confirms your setup, styling, and pricing directly with you.",
    goodFor: ["Engagements & proposals", "Couples"],
    included: [
      "Romantic decorations",
      "Flowers and floral arrangements",
      "Candles and romantic lighting",
      "Elegant proposal setup",
      "Personalized decoration options",
      "Professional setup completed before you arrive",
    ],
    addOns: ["Pyramids Proposal Photoshoot — professional photography & fully edited photos"],
    delivery: [
      "The setup fully styled and ready before you arrive",
      "Optional: professional photography and a fully edited photo gallery with the Pyramids Proposal Photoshoot add-on",
    ],
    faqs: [
      {
        question: "Is photography included?",
        answer:
          "Not in the setup itself. The Pyramids Proposal Photoshoot is an add-on that brings a professional photographer and a fully edited gallery. Most people booking a proposal add it, but the setup stands alone if you would rather keep the moment private.",
      },
      {
        question: "When is everything set up?",
        answer:
          "Before you arrive. The decorations, flowers and candles are styled and ready, so you walk into a finished scene rather than waiting while it is built.",
      },
      {
        question: "Can we choose how it looks?",
        answer:
          "Yes \\u2014 personalised decoration options are part of it. Pricing depends on the setup and style you choose, which is why this one is enquiry-only: our team confirms the styling and the price with you directly.",
      },
      {
        question: "Where does it happen?",
        answer:
          "Overlooking the Pyramids of Giza, at the Nine Pyramids View.",
      },
    ],
    destinations: ["Giza"],
  },
  {
    slug: "pyramids-rooftop-flying-dress-photoshoot",
    // The dress collection. The same one for all three Flying Dress products;
    // switch any off per product in the Studio.
    outfits: FLYING_DRESS_OUTFITS,
    title: "Pyramids Rooftop Flying Dress Photoshoot",
    duration: "30\u201345 minutes",
    price: { amount: 199, currency: "USD" },
    locations: ["Giza Rooftop"],
    imageLabel: "Flying Dress on a Giza Rooftop",
    imageTone: "giza",
    // A licensed stand-in until Egypt Eye's own rooftop photography is
    // uploaded in the Studio \u2014 a real rooftop view of the pyramids, which is
    // the one thing this product has to show. Nothing from the partner rate
    // card is used: those frames are watermarked and about 640px wide.
    //
    // Swapping in Egypt Eye's own photo is the upgrade path unsplash.ts
    // describes \u2014 replace the image and drop the credit. A Studio upload wins
    // outright, since withLocalImageFallback() only reaches for this field
    // when Sanity leaves its own empty.
    //
    // Photo: Artfox Photography on Unsplash, "The Pyramids of Giza from a
    // Rooftop Restaurant at sunset" \u2014 unsplash.com/photos/
    // the-pyramids-of-giza-are-seen-in-the-distance-S066vM8eWa4
    // Recorded here rather than in an `imageCredit` field because Photoshoot
    // has no such field yet, unlike Activity and Story. The other six
    // photoshoots carry uncredited Unsplash images for the same reason.
    image: unsplashUrl("photo-1734461255986-048992c9d15d"),
    // Hourly, 7am to 3pm, which is the roof's real booking window.
    //
    // Written out one per entry on purpose. All three used to sit in a single
    // Studio row as "6:00 AM, 9:00 AM, 1:00 PM", which the dropdown rendered
    // as one unusable option; sanityShape.ts now splits that shape, but the
    // repo's own copy should still show what the field expects.
    //
    // 7am leads because it is the one slot no photoshoot inside the Giza
    // complex can match: the site does not open until 8, so the first hour of
    // the day belongs to the roof. It is not quite sunrise \u2014 the sun is up
    // by 06:58 even in October \u2014 but between October and February a seven
    // o'clock start is only minutes into the day.
    //
    // 3pm is last because the session runs 30\u201345 minutes and has to finish
    // before the roof closes at four. It is also the better end of the day in
    // winter: a three o'clock session finishes about 1h15m before sunset in
    // November and December. In June it is four hours short, so the light is
    // high and hard.
    //
    // Sunset is never offered. The earliest sunset of the year is 16:58 in
    // December, after the roof has shut. Anyone wanting a time outside this
    // list uses "Request another time" in the booking sheet.
    timeSlots: [
      "7:00 AM",
      "8:00 AM",
      "9:00 AM",
      "10:00 AM",
      "11:00 AM",
      "12:00 PM",
      "1:00 PM",
      "2:00 PM",
      "3:00 PM",
    ],
    // The same three add-ons as the other two shoots; the rule for what may
    // live here is on FLYING_DRESS_EXTRAS.
    extras: FLYING_DRESS_EXTRAS,
    // `bookable` is deliberately absent, as it is on every other entry here.
    // The listing renders only Sanity documents, but the product PAGE falls
    // back to this entry, so a bookable local copy would take real deposits at
    // a URL nothing links to before anyone had configured the product.
    // isInstantBookable() needs both a price and the switch, and the switch
    // belongs in the Studio.
    description:
      "A flowing dress on a rooftop above Giza, with the pyramids across the skyline and nobody else in the frame. Shot in the early morning, a clear hour before the site below opens \u2014 and you leave with more than a hundred edited photographs rather than a handful.",
    goodFor: [
      "Solo travelers",
      "Couples",
      "Honeymoons",
      "Birthdays",
      "Content creators",
    ],
    included: [
      "Flying dress from our collection, in the colour you choose",
      "Professional photographer and full posing direction",
      "An assistant to manage the dress throughout",
      "Door-to-door transport, pickup and return",
      "100+ colour-graded photographs",
      "Delivered within 6\u201310 days",
    ],
    addOns: [
      "Light makeup",
      "Hairdresser",
      "Keep a custom-made dress",
    ],
    delivery: ["100+ colour-graded photographs", "Delivered within 6\u201310 days"],
    faqs: [
      {
        question: "How many photos do I get, and when?",
        answer:
          "More than a hundred, colour-graded, delivered within 6 to 10 days.",
      },
      {
        question: "Why so early?",
        answer:
          "The Giza site does not open until 8am, so the first hour of the day is one no photoshoot inside the complex can offer. From the roof there is no gate: at seven the pyramids are catching the low sun and the plateau below is still empty. Between October and February the sun has only been up a few minutes when you start.",
      },
      {
        question: "Do I need a ticket for the pyramids?",
        answer:
          "No. The shoot is on a private rooftop, not inside the archaeological site, so there is no entry ticket and no queue.",
      },
      {
        question: "Do I bring the dress?",
        answer:
          "No. The dress is included and it is yours for the session. There are thirteen in the collection, all of them available: Cherry, Emerald, Navy, Black, Verdant, Ginger, Snowy, Golden, BronZey, Aqua, Lavender, Hot Pink and Orchid. Tell us which one you would like when you book.",
      },
      {
        question: "Can my partner be in the photos?",
        answer:
          "Yes. We have traditional Egyptian attire for men in five styles. Let us know when you book.",
      },
      {
        question: "I have never modelled. Will I know what to do?",
        answer:
          "You do not need to. The photographer directs the whole session, and an assistant handles the dress \u2014 which is most of the work once the wind catches it.",
      },
      {
        question: "Can we shoot in the afternoon, or at sunset?",
        answer:
          "Afternoon, yes \u2014 the last session starts at three. In November and December that finishes about an hour before the sun goes down, which is the best light the afternoon has. The roof closes at four, so we cannot promise the sunset itself. If you want a time that is not listed, choose \u201cRequest another time\u201d when you book and we will tell you what is possible for your date.",
      },
      {
        question: "How long does it take?",
        answer:
          "Thirty to forty-five minutes on the roof, plus the drive each way, which is included door to door.",
      },
    ],
    destinations: ["Giza"],
  },
];

export function getPhotoshootBySlug(slug: string) {
  return photoshoots.find((p) => p.slug === slug);
}
