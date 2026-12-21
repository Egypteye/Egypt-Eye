import type { Story } from "./types";
import { authors } from "./authors";
import { p, h2, h3, bullets, callout, photo, cta } from "./storyBlocks";

// A separate guide from the Luxor eclipse story. This one is about protecting
// your eyes and your camera, and it points at the pre-order page. The search
// title and description are written to differ from the other story's, so the
// two do not compete for the same searches.

const editorialTeam = authors[0];

export const eclipseProtectionGuide: Story = {
  status: "published",
  featured: false,
  slug: "solar-eclipse-protection-guide-egypt-2027",
  title: "The Great Egyptian Eclipse 2027: Are You Ready to Witness It?",
  category: "Celestial Events",
  tags: ["Solar Eclipse", "Luxor", "2027", "Astronomy", "Egypt Travel", "Eclipse Glasses", "Solar Filter", "Travel Preparation"],
  author: editorialTeam,
  excerpt:
    "A once-in-a-lifetime celestial experience is coming to Egypt. Make sure you're prepared to see it safely.",
  imageTone: "luxor",
  image: "/photos/eclipse/article/eclipse-guide-cover.webp",
  publishedAt: "2026-12-21T00:00:00.000Z",
  destinations: ["Luxor", "Egypt"],
  seoTitle: "Solar Eclipse Protection Guide for Egypt, 2 August 2027",
  seoDescription:
    "How to protect your eyes and your camera for the 2 August 2027 total solar eclipse in Egypt, and how to pre-order a protection kit for airport delivery.",
  body: [
    p("On August 2, 2027, something extraordinary will happen over Egypt."),
    p(
      "The Moon will gradually move between the Earth and the Sun, transforming daylight into an incredible celestial spectacle. For a few unforgettable minutes, parts of Egypt will experience a total solar eclipse, with Luxor among the world's most remarkable viewing destinations."
    ),
    p("Imagine standing among thousands of years of ancient Egyptian history, watching the sky slowly change as the Moon covers the Sun."),
    p("It's an experience worth travelling for. But before looking up, there's something important you need to prepare."),
    photo("/photos/eclipse/article/eclipse-guide-couple.webp", {
      alt: "A couple wearing solar eclipse glasses at a Luxor temple",
    }),
    h2("A Spectacle You Don't Want to Miss"),
    p("Egypt will be one of the major destinations along the path of totality."),
    p(
      "Luxor is especially remarkable. The total eclipse is expected to last approximately 6 minutes and 22 seconds near the city, making this one of the longest total solar eclipses of the 21st century."
    ),
    p("From ancient temples to the beautiful Nile landscapes, Egypt offers an extraordinary setting for witnessing this rare astronomical event."),
    p("But enjoying the eclipse starts with protecting your eyes."),
    h2("Why Solar Eclipse Protection Is Essential"),
    p("Looking directly at the Sun during an eclipse without proper protection can cause serious and potentially permanent retinal damage."),
    p("Ordinary sunglasses are not enough, regardless of how dark their lenses appear."),
    p("For direct viewing, you need specially designed solar eclipse glasses that comply with the applicable ISO 12312-2 standard."),
    photo("/photos/eclipse/article/eclipse-guide-couple-2.webp", {
      alt: "A couple looking up at the sky through solar eclipse glasses beside an obelisk in Luxor",
    }),
    h3("Remember"),
    ...bullets([
      "Never look directly at the Sun without appropriate solar viewing protection during the partial phases.",
      "Inspect your glasses before use. Do not use damaged, scratched or torn filters.",
      "Supervise children when using eclipse glasses.",
      "Eclipse glasses are designed for direct viewing, not for looking through cameras, smartphones, binoculars or telescopes.",
    ]),
    callout(
      "Solar eclipse glasses are for direct viewing only. A smartphone solar filter is a separate accessory, and it is not a substitute for eclipse glasses.",
      { title: "Safety first", tone: "Safety" }
    ),
    h2("Don't Just Watch It. Capture It."),
    p("For many travelers, experiencing an eclipse is only part of the adventure. They also want to photograph it and preserve the memory."),
    p("However, smartphone cameras also require appropriate solar photography filters."),
    p("A dedicated smartphone solar filter must be securely mounted in front of the camera lens. Eclipse glasses cannot replace a camera filter."),
    photo("/photos/eclipse/article/eclipse-guide-filter.webp", {
      alt: "A smartphone with a solar photography filter attached, held up at a Luxor temple",
    }),
    h2("Introducing the Egypt Eye Solar Eclipse Protection Kit"),
    p("At Egypt Eye Travel & Tours, we want travelers to be ready for this extraordinary experience."),
    p("We've developed two simple protection options to help you prepare before arriving in Egypt."),
    h3("01. Complete Eclipse Kit"),
    p("Your essential preparation package for viewing and photographing the eclipse. It includes:"),
    ...bullets([
      "Solar eclipse viewing glasses.",
      "Dedicated smartphone solar photography filter.",
      "Mobile filter attachment.",
    ]),
    photo("/photos/eclipse/article/eclipse-guide-complete-kit.webp", {
      alt: "The Complete Eclipse Kit: solar eclipse glasses and a smartphone solar filter",
    }),
    h3("02. Eclipse Eye Protection"),
    p("A simple option for travelers who only need protection for direct eclipse viewing. It includes:"),
    ...bullets(["Solar eclipse viewing glasses."]),
    photo("/photos/eclipse/article/eclipse-guide-glasses.webp", {
      alt: "Solar eclipse viewing glasses held up in front of a Luxor temple",
    }),
    p(
      "All viewing glasses offered will be selected against the applicable ISO 12312-2 requirements. Product-specific manufacturer and conformity documentation is verified before any certification claim is made."
    ),
    h2("Pre-Order Now. Collect Upon Arrival in Egypt."),
    p("Don't leave your eclipse protection until the last minute."),
    p("Egypt Eye offers advance pre-orders for international travelers, with specially arranged airport delivery upon arrival in Egypt."),
    p("Choose your preferred kit, submit your pre-order and share your arrival details. We'll coordinate your protection kit so it's ready for your Egyptian journey."),
    p("Your eclipse experience starts before you arrive."),
    h2("Be Ready for August 2, 2027"),
    p("You are travelling to witness something extraordinary."),
    p("Don't let missing equipment become part of the story."),
    p("Prepare your eyes. Prepare your phone. Get ready for the moment."),
    cta({
      title: "Pre-order your Solar Eclipse Protection Kit",
      body: "Email Solar_Eclipse@egypteyetravel.com or message us on WhatsApp: +20 122 900 7981.",
      buttonLabel: "PRE-ORDER YOUR KIT",
      buttonHref: "/eclipse-ready-2027",
    }),
    callout(
      "Always follow the instructions supplied with your specific viewing glasses and photographic filters. The smartphone filter is not a substitute for eclipse glasses. ISO develops standards but does not certify individual products.",
      { title: "Safety reminder", tone: "Safety" }
    ),
  ],
};
