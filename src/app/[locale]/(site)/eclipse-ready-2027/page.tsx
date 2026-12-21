import Image from "next/image";
import type { Metadata } from "next";
import { Container } from "@/components/Container";
import { getLocale } from "@/i18n/dictionary";
import { alternatesFor } from "@/i18n/alternates";
import { breadcrumbJsonLd, siteUrl } from "@/content/seo";
import { jsonLdScript } from "@/content/jsonLd";
import {
  AIRPORT_DELIVERY,
  ECLIPSE_CAMPAIGN,
  ECLIPSE_PRODUCTS,
  NASA_SAFETY_LABEL,
  NASA_SAFETY_URL,
  SAFETY_POINTS,
  type CertificationRecord,
  type EclipseProduct,
} from "@/content/eclipseReady2027";
import { EclipsePreorderForm } from "./EclipsePreorderForm";

// ECLIPSE READY 2027 — the pre-order page.
//
// Every product fact comes from src/content/eclipseReady2027.ts: prices,
// certification details and availability. This file is layout only.
//
// The page offers two products and nothing else. A pre-order is a request, not
// a booking: no payment is taken and nothing is confirmed here. The copy says
// so, and the form shows the same message after it is sent.

const PATH = ECLIPSE_CAMPAIGN.path;
const PAGE_URL = `${siteUrl}${PATH}`;
const TITLE = "Eclipse Ready 2027 | Solar Eclipse Glasses & Protection Kits Egypt";
const DESCRIPTION =
  "Pre-order solar eclipse glasses and a smartphone solar photography kit for the August 2, 2027 eclipse in Egypt. Special airport delivery available through Egypt Eye Travel & Tours.";
const HERO_IMAGE = "/photos/eclipse/family-eclipse-glasses-luxor.webp";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  return {
    // Absolute, so the root layout's title template does not add a second brand.
    title: { absolute: TITLE },
    description: DESCRIPTION,
    openGraph: {
      type: "website",
      title: TITLE,
      description: DESCRIPTION,
      url: PAGE_URL,
      images: [{ url: `${siteUrl}${HERO_IMAGE}`, width: 1448, height: 1086, alt: "A family wearing solar eclipse glasses at a Luxor temple" }],
    },
    twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: [`${siteUrl}${HERO_IMAGE}`] },
    alternates: alternatesFor(PATH, locale),
  };
}

function CertificationBlock({ record, heading }: { record: CertificationRecord; heading: string }) {
  if (record.status !== "verified") {
    return (
      <div className="mt-4 border-t border-white/10 pt-4">
        <p className="text-xs uppercase tracking-[0.18em] text-gold">{heading}</p>
        <p className="mt-2 text-sm leading-relaxed text-white/70">
          Supplier documentation is being collected. We publish each product&apos;s certification details here once
          they have been checked.
        </p>
      </div>
    );
  }
  const rows: [string, string | null][] = [
    ["Manufacturer", record.manufacturer],
    ["Model", record.model],
    ["Applicable standard", record.applicableStandard],
    ["Testing laboratory", record.testingLaboratory],
    ["Documentation reference", record.documentationReference],
  ];
  return (
    <div className="mt-4 border-t border-white/10 pt-4">
      <p className="text-xs uppercase tracking-[0.18em] text-gold">{heading}</p>
      <dl className="mt-2 space-y-1 text-sm text-white/80">
        {rows
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4">
              <dt className="text-white/55">{label}</dt>
              <dd className="text-right">{value}</dd>
            </div>
          ))}
      </dl>
    </div>
  );
}

function ProductCard({ product }: { product: EclipseProduct }) {
  return (
    <article className="flex flex-col rounded-3xl border border-white/10 bg-white/[0.03] p-6 sm:p-8">
      <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-gradient-to-br from-[#2a1a0c] via-black to-[#0b0b0c]">
        {product.image ? (
          <Image src={product.image} alt={product.imageAlt} fill sizes="(min-width: 640px) 50vw, 100vw" className="object-cover" />
        ) : (
          // Until product photography is supplied, a CSS total eclipse stands in
          // for it. It shows no product, so it cannot misrepresent one.
          <div className="absolute inset-0 grid place-items-center" aria-hidden>
            <div className="relative aspect-square w-[58%] rounded-full bg-black shadow-[0_0_70px_14px_rgba(255,122,26,0.28)] ring-1 ring-[#ff7a1a]/40">
              <div className="absolute -inset-[16%] rounded-full bg-[radial-gradient(circle,rgba(255,190,90,0.32)_30%,transparent_62%)]" />
            </div>
            <span className="absolute bottom-4 right-5 text-xs uppercase tracking-[0.25em] text-gold/70">{product.number}</span>
          </div>
        )}
      </div>
      <p className="mt-6 text-xs uppercase tracking-[0.2em] text-gold">Option {product.number}</p>
      <h3 className="mt-2 font-display text-2xl font-semibold text-white">{product.name}</h3>
      <p className="mt-2 text-sm leading-relaxed text-white/75">{product.summary}</p>
      <ul className="mt-5 space-y-2 text-sm text-white/85">
        {product.includes.map((item) => (
          <li key={item} className="flex gap-3">
            <span aria-hidden className="mt-2 h-1 w-1 shrink-0 rounded-full bg-gold" />
            {item}
          </li>
        ))}
      </ul>
      <CertificationBlock record={product.certification.glasses} heading="Viewing glasses" />
      {product.certification.filter && (
        <CertificationBlock record={product.certification.filter} heading="Smartphone filter" />
      )}
      <div className="mt-auto pt-6">
        <p className="text-sm text-white/80">{product.price.note ?? "Price confirmed when we reply"}</p>
        <a
          href={`#preorder-${product.id}`}
          className="mt-4 block rounded-full border border-gold/60 px-6 py-3 text-center text-sm font-semibold uppercase tracking-[0.15em] text-gold transition hover:bg-gold hover:text-black"
        >
          Pre-order this kit
        </a>
      </div>
    </article>
  );
}

export default function EclipseReady2027Page() {
  const jsonLd = [breadcrumbJsonLd([{ name: "Eclipse Ready 2027", path: PATH }])];
  return (
    <div className="bg-black text-white">
      {jsonLd.map((s, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(s) }} />
      ))}

      {/* 1. Hero */}
      <section className="relative isolate overflow-hidden">
        <Image
          src={HERO_IMAGE}
          alt="A family wearing solar eclipse glasses at a Luxor temple"
          fill
          priority
          sizes="100vw"
          className="-z-10 object-cover opacity-45"
        />
        <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-b from-black/30 via-black/60 to-black" />
        <Container className="flex min-h-[88svh] flex-col justify-end pb-20 pt-32 sm:pb-28">
          <p className="text-xs uppercase tracking-[0.3em] text-gold">{ECLIPSE_CAMPAIGN.name}</p>
          <h1 className="mt-5 max-w-3xl font-display text-4xl font-semibold leading-[1.1] text-white sm:text-6xl">
            You can&apos;t experience the eclipse without protecting your eyes.
          </h1>
          <p className="mt-6 max-w-xl text-base leading-relaxed text-white/80 sm:text-lg">
            Be ready for the {ECLIPSE_CAMPAIGN.eventDate} total solar eclipse in Egypt. Pre-order your protection kit now
            and collect it upon arrival with special airport delivery.
          </p>
          <div className="mt-9 flex flex-col gap-4 sm:flex-row sm:items-center">
            <a
              href="#pre-order"
              className="rounded-full bg-gold px-8 py-4 text-center text-sm font-semibold uppercase tracking-[0.15em] text-black transition hover:bg-gold-light"
            >
              Pre-order now
            </a>
            <p className="text-sm text-white/65">{ECLIPSE_CAMPAIGN.eventDate} · {ECLIPSE_CAMPAIGN.eventDescription}</p>
          </div>
        </Container>
      </section>

      {/* 2. Product selection */}
      <section id="kits" className="py-20 sm:py-28">
        <Container>
          <p className="text-xs uppercase tracking-[0.3em] text-gold">Choose your kit</p>
          <h2 className="mt-4 max-w-2xl font-display text-3xl font-semibold sm:text-4xl">Two ways to be protected.</h2>
          <div className="mt-12 grid gap-6 md:grid-cols-2">
            {ECLIPSE_PRODUCTS.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </Container>
      </section>

      {/* 3. Airport delivery */}
      <section className="border-y border-gold/20 bg-gradient-to-r from-black via-[#1a0f05] to-black py-20 sm:py-24">
        <Container className="grid gap-8 md:grid-cols-[1.2fr_1fr] md:items-center">
          <div>
            <p className="text-xs uppercase tracking-[0.3em] text-gold">{AIRPORT_DELIVERY.kicker}</p>
            <h2 className="mt-4 font-display text-3xl font-semibold leading-tight sm:text-5xl">
              {AIRPORT_DELIVERY.headline}
            </h2>
          </div>
          <div>
            <p className="text-base leading-relaxed text-white/85">{AIRPORT_DELIVERY.body}</p>
            <p className="mt-4 text-sm leading-relaxed text-white/60">{AIRPORT_DELIVERY.caveat}</p>
          </div>
        </Container>
      </section>

      {/* 4. Safety and certification */}
      <section className="py-20 sm:py-28">
        <Container className="grid gap-12 lg:grid-cols-[1fr_1.1fr]">
          <div>
            <p className="text-xs uppercase tracking-[0.3em] text-gold">Certified solar protection</p>
            <h2 className="mt-4 font-display text-3xl font-semibold sm:text-4xl">Your eyes are not a place to cut corners.</h2>
            <p className="mt-5 text-sm leading-relaxed text-white/70">
              Viewing the Sun directly during the partial phases needs solar eclipse glasses that meet ISO 12312-2. These
              are the rules we work to.
            </p>
            <p className="mt-6 text-sm text-white/80">
              Read the official guidance:{" "}
              <a href={NASA_SAFETY_URL} className="text-gold underline underline-offset-4" rel="noopener noreferrer" target="_blank">
                {NASA_SAFETY_LABEL}
              </a>
            </p>
          </div>
          <ul className="space-y-4">
            {SAFETY_POINTS.map((point) => (
              <li key={point} className="flex gap-4 rounded-2xl border border-white/10 p-5 text-sm leading-relaxed text-white/85">
                <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#ff7a1a]" />
                {point}
              </li>
            ))}
          </ul>
        </Container>
      </section>

      {/* 5. Final CTA and pre-order form */}
      <section id="pre-order" className="border-t border-white/10 bg-[#0b0b0c] py-20 sm:py-28">
        <Container className="grid gap-12 lg:grid-cols-[1fr_1.2fr]">
          <div>
            <p className="text-xs uppercase tracking-[0.3em] text-gold">Pre-order your kit</p>
            <h2 className="mt-4 font-display text-3xl font-semibold sm:text-5xl">Pre-order your kit</h2>
            <p className="mt-5 text-sm leading-relaxed text-white/70">
              Tell us what you need and when you arrive. We reply with availability and the airport delivery
              arrangement.
            </p>
            {ECLIPSE_CAMPAIGN.availabilityNote && (
              <p className="mt-6 rounded-xl border border-gold/40 px-4 py-3 text-sm text-gold">
                {ECLIPSE_CAMPAIGN.availabilityNote}
              </p>
            )}
            <div className="mt-10 space-y-2 text-sm text-white/75">
              <p>
                Email:{" "}
                <a href={`mailto:${ECLIPSE_CAMPAIGN.preorderEmail}`} className="text-gold underline underline-offset-4">
                  {ECLIPSE_CAMPAIGN.preorderEmail}
                </a>
              </p>
              <p>
                Urgent WhatsApp / booking:{" "}
                <a
                  href={`https://wa.me/${ECLIPSE_CAMPAIGN.whatsappNumber.replace(/\D/g, "")}`}
                  className="text-gold underline underline-offset-4"
                  rel="noopener noreferrer"
                  target="_blank"
                >
                  {ECLIPSE_CAMPAIGN.whatsappNumber}
                </a>
              </p>
            </div>
          </div>
          <div>
            <EclipsePreorderForm open={ECLIPSE_CAMPAIGN.preorderOpen} />
          </div>
        </Container>
      </section>
    </div>
  );
}
