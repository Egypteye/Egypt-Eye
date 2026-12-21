import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";
import { sendEmail } from "@/lib/email/resend";
import { markEnquiryDelivery, recordEnquiry } from "@/lib/enquiries/store";
import { eclipsePreorderEmail } from "@/lib/email/templates";
import { validatePreorder } from "@/lib/eclipse/preorder";
import { ECLIPSE_CAMPAIGN } from "@/content/eclipseReady2027";

// The pre-order form for ECLIPSE READY 2027.
//
// A separate route, as with /api/campaign-enquiry: the product is not a catalogue
// tour, so it does not belong on /api/enquiry. The shared parts (rate limiting,
// store-before-send, delivery marking) are reused unchanged.
//
// Nothing here takes a payment, holds a place or confirms an order. A pre-order
// is a request. The success response says so, and the staff email says so.

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://egypteyetravel.com";

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

export async function POST(request: NextRequest) {
  const { allowed } = await checkRateLimit({
    bucket: "eclipse-preorder",
    key: getClientIp(request),
    max: 10,
    windowSeconds: 3600,
  });
  if (!allowed) {
    return NextResponse.json({ error: "Too many requests. Please try again later." }, { status: 429 });
  }

  if (!ECLIPSE_CAMPAIGN.preorderOpen) {
    return NextResponse.json({ error: "Pre-orders are closed." }, { status: 410 });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  if (typeof body.company === "string" && body.company.trim()) {
    // Honeypot. Answer as though it worked, so a bot learns nothing.
    return NextResponse.json({ ok: true });
  }

  const parsed = validatePreorder(body, todayUtc());
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }
  const order = parsed.value;

  const pageUrl = `${SITE_URL}${ECLIPSE_CAMPAIGN.path}`;
  const { subject, html, text } = eclipsePreorderEmail({
    packageName: order.packageName,
    priceNote: order.priceNote,
    quantity: order.quantity,
    name: order.name,
    email: order.email,
    phone: order.phone,
    arrivalDate: order.arrivalDate,
    airportLabel: order.airportLabel,
    flightNumber: order.flightNumber,
    notes: order.notes,
    pageUrl,
  });

  // Store first, send second. A refused email must still leave a record that a
  // traveller pre-ordered. Asserted by scripts/check-enquiry-storage.mts.
  const enquiryId = await recordEnquiry({
    kind: "campaign",
    brand: "egypt_eye",
    subjectTitle: `${ECLIPSE_CAMPAIGN.name} — ${order.packageName}`,
    name: order.name,
    email: order.email,
    phone: order.phone,
    details: {
      campaign: "eclipse-ready-2027",
      packageId: order.packageId,
      quantity: order.quantity,
      arrivalDate: order.arrivalDate,
      arrivalAirport: order.airportLabel,
      flightNumber: order.flightNumber,
      notes: order.notes,
      status: "pre_order_received",
    },
  });

  // Checked AFTER the store on purpose: a missing key is one of the refusals the
  // store exists to survive, so the pre-order is kept even when it cannot go out.
  if (!process.env.RESEND_API_KEY) {
    console.error("eclipse-preorder: RESEND_API_KEY is not set; pre-order stored but not emailed");
    return NextResponse.json({ error: "We could not send your pre-order. Please try again or WhatsApp us." }, { status: 502 });
  }

  const result = await sendEmail({
    to: ECLIPSE_CAMPAIGN.preorderEmail,
    subject,
    html,
    text,
    replyTo: order.email,
  });
  await markEnquiryDelivery(enquiryId, result);

  if (!result.ok) {
    return NextResponse.json({ error: "We could not send your pre-order. Please try again or WhatsApp us." }, { status: 502 });
  }

  // Deliberately no order number, no "confirmed" and no payment reference. The
  // team confirms availability and delivery before the customer is told either.
  return NextResponse.json({ ok: true });
}
