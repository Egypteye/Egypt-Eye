/**
 * ECLIPSE READY 2027 — the pre-order product, as an editable config.
 *
 * Everything the page says about the product comes from this file, so prices,
 * certification details and availability can change without touching layout.
 *
 * THE RULES THIS FILE ENFORCES
 * - No price is invented. `amount: null` renders "Price confirmed when we
 *   reply". Fill in a number only once it has been agreed.
 * - No certification is claimed. A product's certification block shows its
 *   details only when its `status` is "verified", and every field must have
 *   been copied from the supplier's documentation. Until then the page says
 *   the documentation is being collected.
 * - No limited-availability message unless `availabilityNote` is set to a
 *   statement the inventory actually supports.
 * - Delivery is never promised at a terminal or time. The airport delivery
 *   copy below says so, and the enquiry email asks the team to confirm it.
 *
 * Only two products are sold. Do not add camera filters, tripods or other
 * packages here without an explicit decision.
 */

export const ECLIPSE_CAMPAIGN = {
  name: "ECLIPSE READY 2027",
  /** Public path. Changing it changes the URL, so do so only deliberately. */
  path: "/eclipse-ready-2027",
  eventDate: "August 2, 2027",
  eventDescription: "Total solar eclipse, Egypt",
  /**
   * Set to false to stop the form accepting pre-orders. The page stays up so
   * an old link does not 404, but the buttons and the route both refuse.
   */
  preorderOpen: true,
  /** Null = no limited-availability message. Set only if inventory supports it. */
  availabilityNote: null as string | null,
  /** Where pre-orders are emailed. Confirm this mailbox exists before launch. */
  preorderEmail: "Solar_Eclipse@egypteyetravel.com",
  /** WhatsApp in international format, digits only. */
  whatsappNumber: "+201229007981",
  currency: "USD" as const,
} as const;

export type CertificationStatus = "pending" | "verified";

export type CertificationRecord = {
  status: CertificationStatus;
  manufacturer: string | null;
  model: string | null;
  /** E.g. "ISO 12312-2:2015". Copy exactly as the supplier states it. */
  applicableStandard: string | null;
  testingLaboratory: string | null;
  /** The supplier's test report or certificate number. */
  documentationReference: string | null;
};

export type EclipseProduct = {
  id: "complete-kit" | "eye-protection";
  number: "01" | "02";
  name: string;
  summary: string;
  includes: string[];
  price: { amount: number | null; note?: string };
  /** Null shows a neutral placeholder card until product photography is supplied. */
  image: string | null;
  imageAlt: string;
  certification: { glasses: CertificationRecord; filter: CertificationRecord | null };
};

const PENDING: CertificationRecord = {
  status: "pending",
  manufacturer: null,
  model: null,
  applicableStandard: null,
  testingLaboratory: null,
  documentationReference: null,
};

export const ECLIPSE_PRODUCTS: EclipseProduct[] = [
  {
    id: "complete-kit",
    number: "01",
    name: "Complete Eclipse Kit",
    summary: "Everything for watching and photographing the eclipse safely from one kit.",
    includes: [
      "Solar eclipse viewing glasses",
      "Smartphone solar photography filter",
      "Mobile filter attachment",
    ],
    price: { amount: null, note: "Price confirmed when we reply" },
    image: "/photos/eclipse/kit-complete-kit.webp",
    imageAlt: "Complete Eclipse Kit: solar viewing glasses and a smartphone solar filter",
    certification: { glasses: { ...PENDING }, filter: { ...PENDING } },
  },
  {
    id: "eye-protection",
    number: "02",
    name: "Eclipse Eye Protection",
    summary: "Solar eclipse viewing glasses, for watching the eclipse safely.",
    includes: ["Solar eclipse viewing glasses"],
    price: { amount: null, note: "Price confirmed when we reply" },
    image: "/photos/eclipse/kit-eye-protection.webp",
    imageAlt: "Solar eclipse viewing glasses held up in front of a Luxor temple",
    certification: { glasses: { ...PENDING }, filter: null },
  },
];

/**
 * Copy for the airport delivery feature. Deliberately makes no promise about a
 * terminal, a time or a hand-over point. Those are confirmed per order.
 */
export const AIRPORT_DELIVERY = {
  kicker: "Special airport delivery",
  headline: "YOUR ECLIPSE KIT. READY WHEN YOU ARRIVE.",
  body: "Pre-order before your trip and receive your protection kit through specially arranged airport delivery in Egypt.",
  caveat:
    "We confirm the delivery point and time with you individually after your pre-order. We do not promise a specific terminal or time until it is arranged.",
} as const;

/**
 * The safety statements. Each one is a claim the page makes to a buyer, so
 * each must stay true. Do not add a statement about our own glasses here.
 */
export const SAFETY_POINTS: string[] = [
  "Solar eclipse glasses must conform to ISO 12312-2, the standard for products used to view the Sun directly.",
  "We source only from manufacturers with verifiable conformity and testing documentation.",
  "The ISO standard itself does not certify individual glasses. A logo or a claim on a label is not proof, so we check the documentation.",
  "Ordinary sunglasses are not safe for viewing the Sun, however dark the lenses.",
  "Smartphone solar photography filters are separate accessories. They must be suitable for solar photography.",
  "Never photograph or observe the Sun through unfiltered optical equipment such as binoculars, telescopes or camera lenses.",
];

export const NASA_SAFETY_URL = "https://eclipse.gsfc.nasa.gov/";
export const NASA_SAFETY_LABEL = "NASA eclipse safety guidance";
