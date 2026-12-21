import "server-only";
import {
  breakdownRows,
  breakdownText,
  cents,
  escapeHtml,
  type QuoteFacts,
} from "./breakdown";
import { HUMAN_CONFIRMS, moneyState, replyPromise, type PaymentMode } from "@/lib/booking/wording";
import { extrasTotal, formatUsd, type BookingExtra } from "@/lib/booking/extras";
import { describeOutfits, OUTFIT_PREFERENCE_NOTE, type OutfitChoice } from "@/lib/booking/outfits";
import { describeGuide, type GuideSelection } from "@/lib/booking/guide";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://egypteyetravel.com";

function baseLayout({ preheader, bodyHtml, footerHtml }: { preheader: string; bodyHtml: string; footerHtml: string }) {
  return `<!doctype html>
<html>
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /></head>
<body style="margin:0;padding:0;background:#ffffff;font-family:Georgia,'Times New Roman',serif;">
  <span style="display:none;font-size:1px;color:#ffffff;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;">${escapeHtml(preheader)}</span>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff;padding:32px 16px;">
    <tr><td align="center">
      <table role="presentation" width="100%" style="max-width:520px;background:#fffdf8;border-radius:20px;overflow:hidden;border:1px solid rgba(201,162,39,0.35);">
        <tr>
          <td style="background:#1b2a20;padding:28px 32px;text-align:center;">
            <span style="color:#e4c878;font-size:12px;letter-spacing:3px;text-transform:uppercase;font-family:Arial,sans-serif;">Egypt Eye Travel and Tours</span>
          </td>
        </tr>
        <tr><td style="padding:32px;color:#1b2a20;font-size:15px;line-height:1.6;">${bodyHtml}</td></tr>
        <tr>
          <td style="padding:20px 32px 28px;border-top:1px solid rgba(27,42,32,0.08);color:#6b7d70;font-size:12px;font-family:Arial,sans-serif;line-height:1.6;">
            ${footerHtml}
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

function ctaButton(label: string, href: string) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0;"><tr><td style="border-radius:999px;background:#1b2a20;">
    <a href="${href}" style="display:inline-block;padding:14px 28px;color:#fffdf8;font-family:Arial,sans-serif;font-size:14px;font-weight:bold;text-decoration:none;border-radius:999px;">${escapeHtml(label)}</a>
  </td></tr></table>`;
}

export function newsletterVerifyEmail({ firstName, verifyUrl }: { firstName?: string | null; verifyUrl: string }) {
  const greeting = firstName ? `Hi ${escapeHtml(firstName)},` : "Hi there,";
  const html = baseLayout({
    preheader: "Confirm your subscription to receive your 4% off code.",
    bodyHtml: `
      <p style="margin:0 0 16px;">${greeting}</p>
      <p style="margin:0 0 16px;">Thanks for signing up for Egypt Eye travel inspiration. Confirm your email below and we'll send your exclusive 4% off code right after.</p>
      ${ctaButton("Confirm My Subscription", verifyUrl)}
      <p style="margin:16px 0 0;font-size:13px;color:#556;">If you didn't request this, you can safely ignore this email.</p>
    `,
    footerHtml: `Egypt Eye Travel and Tours — private tours, experiences &amp; photoshoots across Egypt &amp; Jordan.`,
  });
  const text = `${greeting}\n\nConfirm your email to receive your 4% off code: ${verifyUrl}\n\nIf you didn't request this, you can ignore this email.`;
  return { subject: "Confirm your Egypt Eye subscription", html, text };
}

export function discountCodeEmail({
  firstName,
  code,
  expiresAt,
  unsubscribeUrl,
}: {
  firstName?: string | null;
  code: string;
  expiresAt: string | null;
  unsubscribeUrl: string;
}) {
  const greeting = firstName ? `Welcome, ${escapeHtml(firstName)}!` : "Welcome!";
  const expiryLine = expiresAt
    ? `<p style="margin:0 0 16px;font-size:13px;color:#556;">Valid until ${escapeHtml(
        new Date(expiresAt).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })
      )}.</p>`
    : "";
  const html = baseLayout({
    preheader: `Your unique code: ${code} — 4% off your Egypt journey.`,
    bodyHtml: `
      <p style="margin:0 0 16px;">${greeting}</p>
      <p style="margin:0 0 20px;">You're in. Here's your exclusive 4% off code for any Egypt Eye tour or journey — yours alone, ready whenever you are.</p>
      <div style="text-align:center;margin:24px 0;padding:20px;background:#faf7f0;border-radius:16px;border:1px dashed #8c6d1f;">
        <div style="font-family:Arial,sans-serif;font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#8c6d1f;">4% Off Your Egypt Journey</div>
        <div style="font-family:'Courier New',monospace;font-size:26px;font-weight:bold;letter-spacing:2px;color:#1b2a20;margin-top:6px;">${escapeHtml(code)}</div>
      </div>
      ${expiryLine}
      <p style="margin:0 0 16px;">Use it during your reservation request on any tour or custom itinerary — we'll apply it to your estimate and confirm the final amount with you directly.</p>
      ${ctaButton("Plan My Egypt", `${SITE_URL}/explore-egypt`)}
      <p style="margin:16px 0 0;font-size:12px;color:#889;">One code per customer, one-time use, subject to the campaign's terms shown at checkout. Not combinable with other offers unless stated.</p>
    `,
    footerHtml: `You're receiving this because you subscribed to Egypt Eye travel updates. <a href="${unsubscribeUrl}" style="color:#6b7d70;">Unsubscribe</a> or manage your preferences anytime.`,
  });
  const text = `${greeting}\n\nYour unique 4% off code: ${code}\n${expiresAt ? `Valid until ${new Date(expiresAt).toLocaleDateString()}\n` : ""}\nUse it during your reservation request at ${SITE_URL}/explore-egypt\n\nUnsubscribe: ${unsubscribeUrl}`;
  return { subject: "Your Egypt Eye 4% Off Is Here 🇪🇬", html, text };
}

export function reservationConfirmationEmail({
  guestName,
  reference,
  itemTitles,
  tripStartDate,
  discountAmount,
}: {
  guestName: string;
  reference: string;
  itemTitles: string[];
  tripStartDate: string | null;
  discountAmount: number;
}) {
  const itemsHtml = itemTitles.length
    ? `<ul style="margin:0 0 16px;padding-left:20px;">${itemTitles.map((t) => `<li>${escapeHtml(t)}</li>`).join("")}</ul>`
    : "";
  const pricingHtml = `<p style="margin:0 0 16px;font-size:13px;color:#556;">We&rsquo;ll follow up with your confirmed pricing${discountAmount > 0 ? ", with your discount code applied" : ""}.</p>`;

  const html = baseLayout({
    preheader: `Your Egypt journey is on its way — reference ${reference}.`,
    bodyHtml: `
      <p style="margin:0 0 16px;">Hi ${escapeHtml(guestName)},</p>
      <p style="margin:0 0 16px;">Your Egypt journey is on its way. Our team is reviewing your request and will reach out with next steps shortly.</p>
      <p style="margin:0 0 4px;font-size:12px;text-transform:uppercase;letter-spacing:1px;color:#8c6d1f;">Reference</p>
      <p style="margin:0 0 20px;font-family:'Courier New',monospace;font-size:18px;font-weight:bold;">${escapeHtml(reference)}</p>
      ${tripStartDate ? `<p style="margin:0 0 16px;">Trip start: <strong>${escapeHtml(new Date(tripStartDate).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" }))}</strong></p>` : ""}
      ${itemsHtml}
      ${pricingHtml}
      ${ctaButton("View My Journey", `${SITE_URL}/my-journey`)}
    `,
    footerHtml: `Questions? Just reply to this email — Egypt Eye Travel and Tours.`,
  });
  const text = `Hi ${guestName},\n\nYour Egypt journey is on its way. Reference: ${reference}\n${tripStartDate ? `Trip start: ${new Date(tripStartDate).toLocaleDateString()}\n` : ""}${itemTitles.length ? `\n${itemTitles.join("\n")}\n` : ""}\nWe'll follow up with your confirmed pricing${discountAmount > 0 ? ", with your discount code applied" : ""}.`;
  return { subject: `Your Egypt journey is on its way — ${reference}`, html, text };
}

/**
 * A new reservation request, sent to the desk.
 *
 * The traveller already got reservationConfirmationEmail above; this is the
 * other half, and it was missing — a reservation landed in the database and
 * in /admin/reservations and nobody was told, so the only way to find out was
 * to go looking. The Weekly Trips seat booking has had a team email since it
 * shipped; this brings an ordinary reservation in line with it.
 *
 * `accountState` is here because it changes what the desk does next. A
 * request from a signed-in customer can be answered against their history; a
 * guest request cannot, and a reply to it is also the moment to invite them
 * to create an account so the booking appears in it.
 */
export function reservationTeamEmail({
  reference,
  guestName,
  guestEmail,
  guestPhone,
  items,
  tripStartDate,
  tripEndDate,
  travelersAdults,
  travelersChildren,
  subtotal,
  discountAmount,
  total,
  preferences,
  accountState,
  reviewUrl,
  guide,
}: {
  reference: string;
  guestName: string;
  guestEmail: string;
  guestPhone?: string | null;
  items: { type: string; title: string }[];
  tripStartDate: string | null;
  tripEndDate: string | null;
  travelersAdults: number;
  travelersChildren: number;
  subtotal: number;
  discountAmount: number;
  total: number | null;
  preferences?: string | null;
  accountState: "signed-in" | "guest";
  reviewUrl: string;
  /**
   * The Egyptologist guide, when one was taken.
   *
   * This is the half of the booking the desk has to ACT on: a language other
   * than English is a request nobody has agreed to yet, and it is on this
   * email or it is nowhere. It sits high in the table, above the contact
   * details, for that reason.
   */
  guide?: GuideSelection | null;
}) {
  const date = (value: string | null) =>
    value ? new Date(value).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" }) : null;

  const travellers =
    travelersChildren > 0
      ? `${travelersAdults} ${travelersAdults === 1 ? "adult" : "adults"}, ${travelersChildren} ${travelersChildren === 1 ? "child" : "children"}`
      : `${travelersAdults} ${travelersAdults === 1 ? "adult" : "adults"}`;

  const dates =
    date(tripStartDate) && date(tripEndDate)
      ? `${date(tripStartDate)} → ${date(tripEndDate)}`
      : date(tripStartDate) ?? "Not given";

  // Money is only shown when the journey actually priced. A reservation of
  // destinations alone has no subtotal, and "$0" would read as free.
  const money = (n: number) => `$${n.toFixed(2)}`;
  const rows: [string, string][] = [
    ["Dates", dates],
    ["Travellers", travellers],
    ...(subtotal > 0
      ? ([
          ["Subtotal", money(subtotal)],
          ...(discountAmount > 0 ? ([["Discount", `-${money(discountAmount)}`]] as [string, string][]) : []),
          ["Estimate", total === null ? "—" : money(total)],
        ] as [string, string][])
      : ([["Estimate", "No priced items — quote required"]] as [string, string][])),
    ...(guide && guide.selected
      ? ([
          [
            "Tour guide",
            guide.isRequest
              ? `YES \u2014 ${guide.language} REQUESTED, needs confirming (English available)`
              : `Yes \u2014 ${guide.language}`,
          ],
        ] as [string, string][])
      : []),
    ["Name", guestName],
    ["Email", guestEmail],
    ["Phone", guestPhone || "Not provided"],
    ["Account", accountState === "signed-in" ? "Signed in — shows in their account" : "Guest — no account yet"],
    ["Reference", reference],
  ];
  const rowsHtml = rows
    .map(
      ([label, value]) =>
        `<tr><td style="padding:6px 16px 6px 0;color:#6b7d70;font-size:13px;white-space:nowrap;vertical-align:top;">${escapeHtml(label)}</td><td style="padding:6px 0;font-weight:600;">${escapeHtml(value)}</td></tr>`
    )
    .join("");

  const itemsHtml = items.length
    ? `<ul style="margin:0 0 20px;padding-left:20px;">${items
        .map((i) => `<li>${escapeHtml(i.title)} <span style="color:#889;font-size:12px;">(${escapeHtml(i.type)})</span></li>`)
        .join("")}</ul>`
    : "";

  const html = baseLayout({
    preheader: `${guestName} — ${items.length} ${items.length === 1 ? "item" : "items"}, ${travellers}${
      date(tripStartDate) ? `, from ${date(tripStartDate)}` : ""
    }.`,
    bodyHtml: `
      <p style="margin:0 0 4px;font-size:11px;text-transform:uppercase;letter-spacing:2px;color:#8c6d1f;">New Reservation Request</p>
      <p style="margin:0 0 20px;font-size:20px;font-weight:bold;">${escapeHtml(guestName)} — ${escapeHtml(reference)}</p>
      ${itemsHtml}
      <table role="presentation" style="width:100%;border-collapse:collapse;margin:0 0 20px;">${rowsHtml}</table>
      ${
        preferences
          ? `<p style="margin:0 0 4px;font-size:12px;text-transform:uppercase;letter-spacing:1px;color:#8c6d1f;">Notes from the traveller</p><p style="margin:0 0 20px;white-space:pre-wrap;">${escapeHtml(preferences)}</p>`
          : ""
      }
      ${ctaButton("Open in Admin", reviewUrl)}
      <p style="margin:16px 0 0;font-size:12px;color:#889;">Reply to this email to reach the traveller directly.</p>
    `,
    footerHtml: `Sent from the reservation form.`,
  });

  const text = `New Reservation Request\n${guestName} — ${reference}\n\n${items
    .map((i) => `- ${i.title} (${i.type})`)
    .join("\n")}\n\n${rows.map(([l, v]) => `${l}: ${v}`).join("\n")}${
    preferences ? `\n\nNotes:\n${preferences}` : ""
  }\n\nAdmin: ${reviewUrl}`;

  return {
    subject: `New reservation: ${guestName} — ${reference}`,
    html,
    text,
  };
}

// Team-facing (not customer-facing) — sent to Site Settings > Contact >
// Email whenever a visitor submits the "Email an Enquiry" popup on a tour,
// experience, or photoshoot page. Every field the reservations team needs
// to reply without asking the basics again, laid out as a scannable table
// with the enquired-about item called out first.
export function tourEnquiryEmail({
  itemLabel,
  itemTitle,
  itemUrl,
  name,
  email,
  phone,
  nationality,
  travelDates,
  travelers,
  hotel,
  pickupLocation,
  preferredTime,
  message,
}: {
  itemLabel: string;
  itemTitle: string;
  itemUrl: string;
  name: string;
  email: string;
  phone: string;
  nationality: string;
  travelDates: string;
  travelers: string;
  hotel?: string;
  pickupLocation?: string;
  preferredTime?: string;
  message?: string;
}) {
  const rows: [string, string][] = [
    ["Full name", name],
    ["Email", email],
    ["WhatsApp / Phone", phone],
    ["Nationality", nationality],
    ["Travel date(s)", travelDates],
    ["Number of travelers", travelers],
    ...(hotel ? ([["Hotel", hotel]] as [string, string][]) : []),
    ...(pickupLocation ? ([["Pickup / Drop-off", pickupLocation]] as [string, string][]) : []),
    ...(preferredTime ? ([["Preferred time", preferredTime]] as [string, string][]) : []),
  ];
  const rowsHtml = rows
    .map(
      ([label, value]) =>
        `<tr><td style="padding:6px 16px 6px 0;color:#6b7d70;font-size:13px;white-space:nowrap;vertical-align:top;">${escapeHtml(label)}</td><td style="padding:6px 0;font-weight:600;">${escapeHtml(value)}</td></tr>`
    )
    .join("");

  const html = baseLayout({
    preheader: `${name} asked about ${itemTitle} — reply directly to this email.`,
    bodyHtml: `
      <p style="margin:0 0 4px;font-size:11px;text-transform:uppercase;letter-spacing:2px;color:#8c6d1f;">New Enquiry — ${escapeHtml(itemLabel)}</p>
      <p style="margin:0 0 20px;font-size:20px;font-weight:bold;"><a href="${itemUrl}" style="color:#1b2a20;text-decoration:none;">${escapeHtml(itemTitle)}</a></p>
      <table role="presentation" style="width:100%;border-collapse:collapse;margin:0 0 20px;">${rowsHtml}</table>
      ${
        message
          ? `<p style="margin:0 0 4px;font-size:12px;text-transform:uppercase;letter-spacing:1px;color:#8c6d1f;">Message</p><p style="margin:0 0 20px;white-space:pre-wrap;">${escapeHtml(message)}</p>`
          : ""
      }
      <p style="margin:16px 0 0;font-size:12px;color:#889;">Reply to this email to respond directly to ${escapeHtml(name)}.</p>
    `,
    footerHtml: `Sent from the "Email an Enquiry" form on ${escapeHtml(itemUrl)}.`,
  });

  const text = `New Enquiry — ${itemLabel}\n${itemTitle}\n${itemUrl}\n\n${rows.map(([l, v]) => `${l}: ${v}`).join("\n")}\n${
    message ? `\nMessage:\n${message}\n` : ""
  }\nReply to this email to respond directly to ${name}.`;

  return { subject: `New Enquiry: ${itemTitle}`, html, text };
}

export function transferRequestEmail({
  routeSummary,
  priceSummary,
  name,
  email,
  phone,
  date,
  time,
  passengers,
  luggage,
  vehicle,
  notes,
}: {
  routeSummary: string;
  priceSummary: string;
  name: string;
  email: string;
  phone: string;
  date: string;
  time: string;
  passengers: string;
  luggage: string;
  vehicle: string;
  notes?: string;
}) {
  const rows: [string, string][] = [
    ["Route", routeSummary],
    ["Price", priceSummary],
    ["Vehicle", vehicle],
    ["Date", date],
    ["Time", time],
    ["Passengers", passengers],
    ["Luggage", luggage],
    ["Full name", name],
    ["Email", email],
    ["WhatsApp / Phone", phone],
  ];
  const rowsHtml = rows
    .map(
      ([label, value]) =>
        `<tr><td style="padding:6px 16px 6px 0;color:#6b7d70;font-size:13px;white-space:nowrap;vertical-align:top;">${escapeHtml(label)}</td><td style="padding:6px 0;font-weight:600;">${escapeHtml(value)}</td></tr>`
    )
    .join("");

  const html = baseLayout({
    preheader: `${name} requested a transfer: ${routeSummary} — reply directly to this email.`,
    bodyHtml: `
      <p style="margin:0 0 4px;font-size:11px;text-transform:uppercase;letter-spacing:2px;color:#8c6d1f;">New Transfer Request</p>
      <p style="margin:0 0 20px;font-size:20px;font-weight:bold;">${escapeHtml(routeSummary)}</p>
      <table role="presentation" style="width:100%;border-collapse:collapse;margin:0 0 20px;">${rowsHtml}</table>
      ${
        notes
          ? `<p style="margin:0 0 4px;font-size:12px;text-transform:uppercase;letter-spacing:1px;color:#8c6d1f;">Notes</p><p style="margin:0 0 20px;white-space:pre-wrap;">${escapeHtml(notes)}</p>`
          : ""
      }
      <p style="margin:16px 0 0;font-size:12px;color:#889;">Reply to this email to respond directly to ${escapeHtml(name)}.</p>
    `,
    footerHtml: `Sent from the Transfers booking form on ${escapeHtml(SITE_URL)}/transfers.`,
  });

  const text = `New Transfer Request\n${routeSummary}\n\n${rows.map(([l, v]) => `${l}: ${v}`).join("\n")}\n${
    notes ? `\nNotes:\n${notes}\n` : ""
  }\nReply to this email to respond directly to ${name}.`;

  return { subject: `New Transfer Request: ${routeSummary}`, html, text };
}

// A one-off newsletter sent to the whole subscriber list from the admin
// composer (admin/newsletter). `bodyHtml` is admin-authored plain
// paragraphs (already escaped/trusted — written by staff, not a visitor),
// wrapped in the same branded layout as every other email so a newsletter
// doesn't look like a different product.
export function newsletterBroadcastEmail({
  subject,
  bodyHtml,
  bodyText,
  unsubscribeUrl,
}: {
  subject: string;
  bodyHtml: string;
  bodyText: string;
  unsubscribeUrl: string;
}) {
  const html = baseLayout({
    preheader: subject,
    bodyHtml,
    footerHtml: `You're receiving this because you subscribed to Egypt Eye travel updates. <a href="${unsubscribeUrl}" style="color:#6b7d70;">Unsubscribe</a> or manage your preferences anytime.`,
  });
  const text = `${bodyText}\n\nUnsubscribe: ${unsubscribeUrl}`;
  return { subject, html, text };
}

export function travelAgentApplicationEmail({
  companyName,
  contactName,
  email,
  phone,
  website,
  country,
  services,
  estimatedBookings,
  message,
  reviewUrl,
}: {
  companyName: string;
  contactName: string;
  email: string;
  phone: string;
  website: string;
  country: string;
  services: string;
  estimatedBookings: string;
  message?: string;
  reviewUrl: string;
}) {
  const rows: [string, string][] = [
    ["Company", companyName],
    ["Contact person", contactName],
    ["Email", email],
    ["WhatsApp / Phone", phone],
    ["Website", website || "Not provided"],
    ["Country", country],
    ["Services offered", services],
    ["Estimated bookings / year", estimatedBookings],
  ];
  const rowsHtml = rows
    .map(
      ([label, value]) =>
        `<tr><td style="padding:6px 16px 6px 0;color:#6b7d70;font-size:13px;white-space:nowrap;vertical-align:top;">${escapeHtml(label)}</td><td style="padding:6px 0;font-weight:600;">${escapeHtml(value)}</td></tr>`
    )
    .join("");

  const html = baseLayout({
    preheader: `${companyName} applied to become an Egypt Eye travel agent partner.`,
    bodyHtml: `
      <p style="margin:0 0 4px;font-size:11px;text-transform:uppercase;letter-spacing:2px;color:#8c6d1f;">New Travel Agent Application</p>
      <p style="margin:0 0 20px;font-size:20px;font-weight:bold;">${escapeHtml(companyName)}</p>
      <table role="presentation" style="width:100%;border-collapse:collapse;margin:0 0 20px;">${rowsHtml}</table>
      ${
        message
          ? `<p style="margin:0 0 4px;font-size:12px;text-transform:uppercase;letter-spacing:1px;color:#8c6d1f;">Message</p><p style="margin:0 0 20px;white-space:pre-wrap;">${escapeHtml(message)}</p>`
          : ""
      }
      ${ctaButton("Review Application", reviewUrl)}
      <p style="margin:16px 0 0;font-size:12px;color:#889;">Reply to this email to respond directly to ${escapeHtml(contactName)}.</p>
    `,
    footerHtml: `Sent from the Travel Agent application form on ${escapeHtml(SITE_URL)}/travel-agents.`,
  });

  const text = `New Travel Agent Application\n${companyName}\n\n${rows.map(([l, v]) => `${l}: ${v}`).join("\n")}\n${
    message ? `\nMessage:\n${message}\n` : ""
  }\nReview: ${reviewUrl}\n\nReply to this email to respond directly to ${contactName}.`;

  return { subject: `New Travel Agent Application: ${companyName}`, html, text };
}

export function travelAgentApprovedEmail({
  contactName,
  companyName,
  discountPercent,
  loginUrl,
}: {
  contactName: string;
  companyName: string;
  discountPercent: number;
  loginUrl: string;
}) {
  const html = baseLayout({
    preheader: `${companyName} is now an approved Egypt Eye travel agent partner.`,
    bodyHtml: `
      <p style="margin:0 0 16px;">Hi ${escapeHtml(contactName)},</p>
      <p style="margin:0 0 16px;">Great news — <strong>${escapeHtml(companyName)}</strong> is approved as an Egypt Eye Travel Agent Partner. You now have a ${discountPercent}% partner rate on our tours, experiences, and photoshoots.</p>
      <p style="margin:0 0 16px;">Sign in (or create your free account using this same email address, ${escapeHtml(contactName)}) to reach your partner portal — your rate, our full catalog, and every booking you place will be right there.</p>
      ${ctaButton("Go to My Partner Portal", loginUrl)}
      <p style="margin:16px 0 0;font-size:13px;color:#556;">Building an itinerary for a client? Reply to this email or reach us on WhatsApp and we'll quote it at your partner rate directly.</p>
    `,
    footerHtml: `Egypt Eye Travel and Tours — Travel Agent Partner Program.`,
  });
  const text = `Hi ${contactName},\n\n${companyName} is approved as an Egypt Eye Travel Agent Partner with a ${discountPercent}% partner rate.\n\nSign in or create your account with this same email to reach your partner portal: ${loginUrl}\n\nBuilding an itinerary for a client? Reply to this email and we'll quote it at your partner rate.`;

  return { subject: "You're approved — Egypt Eye Travel Agent Partner Program", html, text };
}

export function travelAgentRejectedEmail({ contactName, companyName }: { contactName: string; companyName: string }) {
  const html = baseLayout({
    preheader: `An update on your Egypt Eye Travel Agent Program application.`,
    bodyHtml: `
      <p style="margin:0 0 16px;">Hi ${escapeHtml(contactName)},</p>
      <p style="margin:0 0 16px;">Thank you for your interest in the Egypt Eye Travel Agent Partner Program on behalf of <strong>${escapeHtml(companyName)}</strong>. After review, we're not able to move forward with a partnership at this time.</p>
      <p style="margin:0 0 16px;">This isn't necessarily final — we're happy to revisit this as your agency grows, or if your focus shifts closer to what we're set up to support. You're always welcome to reach out directly with any questions.</p>
    `,
    footerHtml: `Egypt Eye Travel and Tours — Travel Agent Partner Program.`,
  });
  const text = `Hi ${contactName},\n\nThank you for your interest in the Egypt Eye Travel Agent Partner Program on behalf of ${companyName}. After review, we're not able to move forward with a partnership at this time.\n\nThis isn't necessarily final — we're happy to revisit this as your agency grows. You're always welcome to reach out directly with any questions.`;

  return { subject: "An update on your Egypt Eye Travel Agent application", html, text };
}

export function collaborationApplicationEmail({
  fullName,
  email,
  socialsSummary,
  collaborationType,
  mediaKitFileUrl = null,
  mediaKitUrl = null,
  mediaKitNote = null,
  reviewUrl,
}: {
  fullName: string;
  email: string;
  socialsSummary: string;
  collaborationType: string;
  /** Signed link to the uploaded PDF. Expires; /admin mints a fresh one. */
  mediaKitFileUrl?: string | null;
  /** The applicant's own link, where they host the kit themselves. */
  mediaKitUrl?: string | null;
  /** Why there is no usable link, when there is a kit but no way to reach it. */
  mediaKitNote?: string | null;
  reviewUrl: string;
}) {
  const rows: [string, string][] = [
    ["Name", fullName],
    ["Email", email],
    ["Social accounts", socialsSummary],
    ["Collaboration type", collaborationType],
  ];

  // The media kit is the reason this form asks for anything else, so it gets
  // its own block rather than a row in the table: the team should be able to
  // open it without reading past the follower counts.
  //
  // Both links are rendered when both were given. They are not alternatives —
  // an applicant who uploads a PDF *and* links a Drive folder has given two
  // different things, and picking one for them loses the other.
  const mediaKitLinks = [
    mediaKitFileUrl ? { label: "Open the uploaded PDF", href: mediaKitFileUrl } : null,
    mediaKitUrl ? { label: "Open their media kit link", href: mediaKitUrl } : null,
  ].filter((l): l is { label: string; href: string } => l !== null);

  const mediaKitHtml = `
      <p style="margin:0 0 6px;font-size:11px;text-transform:uppercase;letter-spacing:2px;color:#8c6d1f;">Media Kit</p>
      ${
        mediaKitLinks.length > 0
          ? `<p style="margin:0 0 16px;font-size:14px;">${mediaKitLinks
              .map(
                (l) =>
                  `<a href="${escapeHtml(l.href)}" style="color:#8c6d1f;font-weight:600;">${escapeHtml(l.label)}</a>`,
              )
              .join('<br style="line-height:10px;" />')}</p>`
          : ""
      }
      ${
        mediaKitNote
          ? `<p style="margin:0 0 16px;font-size:13px;color:#6b7d70;">${escapeHtml(mediaKitNote)}</p>`
          : ""
      }`;

  const mediaKitText = [
    mediaKitFileUrl ? `Uploaded PDF: ${mediaKitFileUrl}` : null,
    mediaKitUrl ? `Media kit link: ${mediaKitUrl}` : null,
    mediaKitNote,
  ]
    .filter(Boolean)
    .join("\n");
  const rowsHtml = rows
    .map(
      ([label, value]) =>
        `<tr><td style="padding:6px 16px 6px 0;color:#6b7d70;font-size:13px;white-space:nowrap;vertical-align:top;">${escapeHtml(label)}</td><td style="padding:6px 0;font-weight:600;">${escapeHtml(value)}</td></tr>`
    )
    .join("");

  const html = baseLayout({
    preheader: `${fullName} applied to collaborate with Egypt Eye.`,
    bodyHtml: `
      <p style="margin:0 0 4px;font-size:11px;text-transform:uppercase;letter-spacing:2px;color:#8c6d1f;">New Collaboration Application</p>
      <p style="margin:0 0 20px;font-size:20px;font-weight:bold;">${escapeHtml(fullName)}</p>
      <table role="presentation" style="width:100%;border-collapse:collapse;margin:0 0 20px;">${rowsHtml}</table>
      ${mediaKitHtml}
      ${ctaButton("Review in Admin", reviewUrl)}
    `,
    footerHtml: `Sent from the Collaborate With Egypt Eye application form.`,
  });

  const text = `New Collaboration Application\n${fullName}\n\n${rows
    .map(([l, v]) => `${l}: ${v}`)
    .join("\n")}\n\n${mediaKitText}\n\nReview: ${reviewUrl}`;

  return { subject: `New Collaboration Application: ${fullName}`, html, text };
}

export function affiliateApplicationEmail({
  fullName,
  email,
  websiteOrPlatform,
  audienceSize,
  promotionMethods,
  reviewUrl,
}: {
  fullName: string;
  email: string;
  websiteOrPlatform: string;
  audienceSize: string;
  promotionMethods: string;
  reviewUrl: string;
}) {
  const rows: [string, string][] = [
    ["Name", fullName],
    ["Email", email],
    ["Website / platform", websiteOrPlatform],
    ["Audience size", audienceSize || "Not provided"],
    ["Promotion methods", promotionMethods],
  ];
  const rowsHtml = rows
    .map(
      ([label, value]) =>
        `<tr><td style="padding:6px 16px 6px 0;color:#6b7d70;font-size:13px;white-space:nowrap;vertical-align:top;">${escapeHtml(label)}</td><td style="padding:6px 0;font-weight:600;">${escapeHtml(value)}</td></tr>`
    )
    .join("");

  const html = baseLayout({
    preheader: `${fullName} applied to the Egypt Eye Affiliate Program.`,
    bodyHtml: `
      <p style="margin:0 0 4px;font-size:11px;text-transform:uppercase;letter-spacing:2px;color:#8c6d1f;">New Affiliate Application</p>
      <p style="margin:0 0 20px;font-size:20px;font-weight:bold;">${escapeHtml(fullName)}</p>
      <table role="presentation" style="width:100%;border-collapse:collapse;margin:0 0 20px;">${rowsHtml}</table>
      ${ctaButton("Review in Admin", reviewUrl)}
    `,
    footerHtml: `Sent from the Affiliate Program application form on ${escapeHtml(SITE_URL)}/affiliate.`,
  });

  const text = `New Affiliate Application\n${fullName}\n\n${rows.map(([l, v]) => `${l}: ${v}`).join("\n")}\n\nReview: ${reviewUrl}`;

  return { subject: `New Affiliate Application: ${fullName}`, html, text };
}

export function hotelRateRequestEmail({
  hotelName,
  roomName,
  roomsCount,
  checkIn,
  checkOut,
  guests,
  mealPlan,
  name,
  email,
  message,
  reviewUrl,
}: {
  hotelName: string;
  roomName?: string;
  roomsCount?: string;
  checkIn?: string;
  checkOut?: string;
  guests?: string;
  mealPlan?: string;
  name?: string;
  email: string;
  message?: string;
  reviewUrl: string;
}) {
  const rows: [string, string][] = [
    ["Hotel", hotelName],
    ["Room type", roomName || "Not specified"],
    ["Number of rooms", roomsCount || "Not specified"],
    ["Check-in", checkIn || "Not specified"],
    ["Check-out", checkOut || "Not specified"],
    ["Guests", guests || "Not specified"],
    ["Meal plan", mealPlan || "Not specified"],
    ["Name", name || "Not provided"],
    ["Email", email],
  ];
  const rowsHtml = rows
    .map(
      ([label, value]) =>
        `<tr><td style="padding:6px 16px 6px 0;color:#6b7d70;font-size:13px;white-space:nowrap;vertical-align:top;">${escapeHtml(label)}</td><td style="padding:6px 0;font-weight:600;">${escapeHtml(value)}</td></tr>`
    )
    .join("");

  const html = baseLayout({
    preheader: `${email} wants the latest rate and availability for ${hotelName}.`,
    bodyHtml: `
      <p style="margin:0 0 4px;font-size:11px;text-transform:uppercase;letter-spacing:2px;color:#8c6d1f;">New Hotel Rate Request</p>
      <p style="margin:0 0 20px;font-size:20px;font-weight:bold;">${escapeHtml(hotelName)}</p>
      <p style="margin:0 0 16px;font-weight:600;">Requesting the latest available rate, availability, and any current discount for this room and these dates.</p>
      <table role="presentation" style="width:100%;border-collapse:collapse;margin:0 0 20px;">${rowsHtml}</table>
      ${
        message
          ? `<p style="margin:0 0 4px;font-size:12px;text-transform:uppercase;letter-spacing:1px;color:#8c6d1f;">Details</p><p style="margin:0 0 20px;white-space:pre-wrap;">${escapeHtml(message)}</p>`
          : ""
      }
      ${ctaButton("Review in Admin", reviewUrl)}
      <p style="margin:16px 0 0;font-size:12px;color:#889;">Reply to this email to respond directly.</p>
    `,
    footerHtml: `Sent from the "Check Latest Rates" button on the Hotel Deals page.`,
  });

  const text = `New Hotel Rate Request\n${hotelName}\nRequesting the latest available rate, availability, and any current discount.\n\n${rows.map(([l, v]) => `${l}: ${v}`).join("\n")}\n${
    message ? `\nDetails:\n${message}\n` : ""
  }\nReview: ${reviewUrl}`;

  return { subject: `New Rate Request: ${hotelName}`, html, text };
}

// ---------------------------------------------------------------------------
// Weekly Trips — seat bookings
// ---------------------------------------------------------------------------

/**
 * What the traveller gets after reserving a seat.
 *
 * Two genuinely different messages behind one function, because a waitlist
 * confirmation that reads like a booking confirmation is how people end up at
 * a meeting point at 6am for a trip they were never on. The waitlisted version
 * says what it is in the subject line, states plainly that no seat is held,
 * and quotes no price.
 */
export function tripSeatConfirmationEmail({
  guestName,
  reference,
  tripTitle,
  tripPath,
  departsOn,
  departureTime,
  seats,
  totalUsd,
  waitlisted,
  guaranteed,
  seatsToGuarantee,
}: {
  guestName: string;
  reference: string;
  tripTitle: string;
  tripPath: string;
  departsOn: string;
  departureTime?: string | null;
  seats: number;
  totalUsd: number | null;
  waitlisted: boolean;
  guaranteed: boolean;
  seatsToGuarantee: number;
}) {
  const greeting = `Hi ${escapeHtml(guestName.split(" ")[0] || guestName)},`;
  const tripUrl = `${SITE_URL}${tripPath}`;
  const seatWord = seats === 1 ? "seat" : "seats";
  const when = departureTime ? `${departsOn} · ${departureTime}` : departsOn;

  if (waitlisted) {
    const html = baseLayout({
      preheader: `You're on the waitlist for ${tripTitle} on ${departsOn}.`,
      bodyHtml: `
        <p style="margin:0 0 16px;">${greeting}</p>
        <p style="margin:0 0 16px;">This departure is currently full, so we've put you on the waitlist rather than turning you away. <strong>No seat is held yet and nothing is owed.</strong></p>
        <table role="presentation" style="width:100%;border-collapse:collapse;margin:0 0 20px;">
          <tr><td style="padding:6px 16px 6px 0;color:#6b7d70;font-size:13px;white-space:nowrap;">Trip</td><td style="padding:6px 0;font-weight:600;">${escapeHtml(tripTitle)}</td></tr>
          <tr><td style="padding:6px 16px 6px 0;color:#6b7d70;font-size:13px;white-space:nowrap;">Date</td><td style="padding:6px 0;font-weight:600;">${escapeHtml(when)}</td></tr>
          <tr><td style="padding:6px 16px 6px 0;color:#6b7d70;font-size:13px;white-space:nowrap;">Waiting for</td><td style="padding:6px 0;font-weight:600;">${seats} ${seatWord}</td></tr>
          <tr><td style="padding:6px 16px 6px 0;color:#6b7d70;font-size:13px;white-space:nowrap;">Reference</td><td style="padding:6px 0;font-weight:600;">${escapeHtml(reference)}</td></tr>
        </table>
        <p style="margin:0 0 16px;">If someone drops out we'll contact you in the order names came in. We'll also tell you when the next date for this trip goes up.</p>
        ${ctaButton("See Other Dates", tripUrl)}
      `,
      footerHtml: `Egypt Eye Travel and Tours — questions? Just reply to this email.`,
    });
    const text = `${greeting}\n\nThis departure is full, so you're on the waitlist. No seat is held yet and nothing is owed.\n\nTrip: ${tripTitle}\nDate: ${when}\nWaiting for: ${seats} ${seatWord}\nReference: ${reference}\n\nIf someone drops out we'll contact you in the order names came in.\n\nOther dates: ${tripUrl}`;
    return { subject: `Waitlist: ${tripTitle}, ${departsOn}`, html, text };
  }

  // A held seat is not the same as a confirmed trip. Saying so here is what
  // stops a minimum-group cancellation later from feeling like a bait and
  // switch.
  const runsLine = guaranteed
    ? `<p style="margin:0 0 16px;">This departure has already met its minimum group size, so <strong>it's confirmed to run.</strong></p>`
    : `<p style="margin:0 0 16px;">This trip needs <strong>${seatsToGuarantee} more ${seatsToGuarantee === 1 ? "traveller" : "travellers"}</strong> to go ahead. We'll confirm as soon as it does, and if it doesn't, you pay nothing.</p>`;

  const html = baseLayout({
    preheader: `Your ${seatWord} on ${tripTitle}, ${departsOn} — reference ${reference}.`,
    bodyHtml: `
      <p style="margin:0 0 16px;">${greeting}</p>
      <p style="margin:0 0 16px;">Your ${seatWord} on this departure ${seats === 1 ? "is" : "are"} held. Here's what we have:</p>
      <table role="presentation" style="width:100%;border-collapse:collapse;margin:0 0 20px;">
        <tr><td style="padding:6px 16px 6px 0;color:#6b7d70;font-size:13px;white-space:nowrap;">Trip</td><td style="padding:6px 0;font-weight:600;">${escapeHtml(tripTitle)}</td></tr>
        <tr><td style="padding:6px 16px 6px 0;color:#6b7d70;font-size:13px;white-space:nowrap;">Date</td><td style="padding:6px 0;font-weight:600;">${escapeHtml(when)}</td></tr>
        <tr><td style="padding:6px 16px 6px 0;color:#6b7d70;font-size:13px;white-space:nowrap;">Seats</td><td style="padding:6px 0;font-weight:600;">${seats}</td></tr>
        ${totalUsd !== null ? `<tr><td style="padding:6px 16px 6px 0;color:#6b7d70;font-size:13px;white-space:nowrap;">Total</td><td style="padding:6px 0;font-weight:600;">$${totalUsd.toFixed(2)} USD</td></tr>` : ""}
        <tr><td style="padding:6px 16px 6px 0;color:#6b7d70;font-size:13px;white-space:nowrap;">Reference</td><td style="padding:6px 0;font-weight:600;">${escapeHtml(reference)}</td></tr>
      </table>
      ${runsLine}
      <p style="margin:0 0 16px;">One of the team will be in touch shortly to confirm your pickup point and take payment. Nothing is charged through this website.</p>
      ${ctaButton("View the Trip", tripUrl)}
    `,
    footerHtml: `Egypt Eye Travel and Tours — questions about this booking? Just reply to this email.`,
  });

  const text = `${greeting}\n\nYour ${seatWord} on this departure ${seats === 1 ? "is" : "are"} held.\n\nTrip: ${tripTitle}\nDate: ${when}\nSeats: ${seats}${
    totalUsd !== null ? `\nTotal: $${totalUsd.toFixed(2)} USD` : ""
  }\nReference: ${reference}\n\n${
    guaranteed
      ? "This departure has met its minimum group size, so it's confirmed to run."
      : `This trip needs ${seatsToGuarantee} more traveller(s) to go ahead. We'll confirm as soon as it does, and if it doesn't, you pay nothing.`
  }\n\nOne of the team will be in touch to confirm your pickup point and take payment. Nothing is charged through this website.\n\n${tripUrl}`;

  return { subject: `Seat held: ${tripTitle}, ${departsOn} (${reference})`, html, text };
}

/** The operational heads-up to the Egypt Eye desk. */
export function tripSeatTeamEmail({
  reference,
  tripTitle,
  departsOn,
  seats,
  seatsLeft,
  capacity,
  guaranteed,
  seatsToGuarantee,
  waitlisted,
  guestName,
  guestEmail,
  guestPhone,
  preferences,
  reviewUrl,
}: {
  reference: string;
  tripTitle: string;
  departsOn: string;
  seats: number;
  seatsLeft: number;
  capacity: number;
  guaranteed: boolean;
  seatsToGuarantee: number;
  waitlisted: boolean;
  guestName: string;
  guestEmail: string;
  guestPhone?: string | null;
  preferences?: string | null;
  reviewUrl: string;
}) {
  const rows: [string, string][] = [
    ["Trip", tripTitle],
    ["Departs", departsOn],
    [waitlisted ? "Waitlisted seats" : "Seats booked", String(seats)],
    ["Seats left", waitlisted ? "0 (full)" : `${seatsLeft} of ${capacity}`],
    [
      "Runs?",
      guaranteed ? "Yes — minimum met" : `Not yet — needs ${seatsToGuarantee} more`,
    ],
    ["Name", guestName],
    ["Email", guestEmail],
    ["Phone", guestPhone || "Not provided"],
    ["Reference", reference],
  ];
  const rowsHtml = rows
    .map(
      ([label, value]) =>
        `<tr><td style="padding:6px 16px 6px 0;color:#6b7d70;font-size:13px;white-space:nowrap;vertical-align:top;">${escapeHtml(label)}</td><td style="padding:6px 0;font-weight:600;">${escapeHtml(value)}</td></tr>`
    )
    .join("");

  const heading = waitlisted ? "Waitlist Request" : "New Seat Booking";

  const html = baseLayout({
    preheader: `${guestName} — ${seats} ${seats === 1 ? "seat" : "seats"} on ${tripTitle}, ${departsOn}.`,
    bodyHtml: `
      <p style="margin:0 0 4px;font-size:11px;text-transform:uppercase;letter-spacing:2px;color:#8c6d1f;">${escapeHtml(heading)}</p>
      <p style="margin:0 0 20px;font-size:20px;font-weight:bold;">${escapeHtml(tripTitle)} — ${escapeHtml(departsOn)}</p>
      <table role="presentation" style="width:100%;border-collapse:collapse;margin:0 0 20px;">${rowsHtml}</table>
      ${
        preferences
          ? `<p style="margin:0 0 4px;font-size:12px;text-transform:uppercase;letter-spacing:1px;color:#8c6d1f;">Notes from the traveller</p><p style="margin:0 0 20px;white-space:pre-wrap;">${escapeHtml(preferences)}</p>`
          : ""
      }
      ${ctaButton("Open in Admin", reviewUrl)}
      <p style="margin:16px 0 0;font-size:12px;color:#889;">Reply to this email to reach the traveller directly.</p>
    `,
    footerHtml: `Sent from the Weekly Trips booking form.`,
  });

  const text = `${heading}\n${tripTitle} — ${departsOn}\n\n${rows.map(([l, v]) => `${l}: ${v}`).join("\n")}${
    preferences ? `\n\nNotes:\n${preferences}` : ""
  }\n\nAdmin: ${reviewUrl}`;

  return {
    subject: `${waitlisted ? "Waitlist" : "Seat booking"}: ${tripTitle}, ${departsOn} (${seats})`,
    html,
    text,
  };
}

/**
 * A review written by a traveller on /testimonials, sent to the team.
 *
 * Deliberately NOT a publish step. Nothing on the site changes when this
 * lands: the review reaches a human, who checks it against a real booking
 * and adds it in Studio if it stands up. The footer says so, because the
 * traveller has been told the same thing on the page.
 */
export function reviewSubmissionEmail({
  name,
  email,
  rating,
  productTitle,
  productUrl,
  body,
  pageUrl,
}: {
  name: string;
  email: string;
  rating: number;
  productTitle: string;
  productUrl?: string;
  body: string;
  pageUrl: string;
}) {
  const stars = `${"★".repeat(rating)}${"☆".repeat(5 - rating)}`;
  const rows: [string, string][] = [
    ["Name", name],
    ["Email", email],
    ["Rating", `${stars}  (${rating} of 5)`],
    ["About", productTitle],
  ];
  const rowsHtml = rows
    .map(
      ([label, value]) =>
        `<tr><td style="padding:6px 16px 6px 0;color:#6b7d70;font-size:13px;white-space:nowrap;vertical-align:top;">${escapeHtml(label)}</td><td style="padding:6px 0;font-weight:600;">${escapeHtml(value)}</td></tr>`
    )
    .join("");

  const html = baseLayout({
    preheader: `${name} left a ${rating}-star review of ${productTitle}.`,
    bodyHtml: `
      <p style="margin:0 0 4px;font-size:11px;text-transform:uppercase;letter-spacing:2px;color:#8c6d1f;">New Review — Awaiting Check</p>
      <p style="margin:0 0 20px;font-size:20px;font-weight:bold;">${
        productUrl
          ? `<a href="${productUrl}" style="color:#1b2a20;text-decoration:none;">${escapeHtml(productTitle)}</a>`
          : escapeHtml(productTitle)
      }</p>
      <table role="presentation" style="width:100%;border-collapse:collapse;margin:0 0 20px;">${rowsHtml}</table>
      <p style="margin:0 0 4px;font-size:12px;text-transform:uppercase;letter-spacing:1px;color:#8c6d1f;">In their words</p>
      <p style="margin:0 0 20px;white-space:pre-wrap;">${escapeHtml(body)}</p>
      <p style="margin:16px 0 0;font-size:12px;color:#889;">Check this against a real booking before it goes on the site, and publish it as written — reply to this email to reach ${escapeHtml(name)}.</p>
    `,
    footerHtml: `Sent from the review form on ${escapeHtml(pageUrl)}. Nothing has been published; reviews are only added by hand in Studio.`,
  });

  const text = `New Review — Awaiting Check\n${productTitle}${productUrl ? `\n${productUrl}` : ""}\n\n${rows
    .map(([l, v]) => `${l}: ${v}`)
    .join("\n")}\n\nIn their words:\n${body}\n\nCheck this against a real booking before it goes on the site, and publish it as written. Reply to this email to reach ${name}.\nSent from the review form on ${pageUrl}.`;

  return { subject: `New review: ${rating}★ from ${name} — ${productTitle}`, html, text };
}

/**
 * A Boutique request, sent to the desk.
 *
 * Deliberately says "request" and not "order" throughout: nothing here has a
 * settled price, and the reply is where the specification is agreed. The
 * placeholder flag is carried into the mail because a request against a
 * sample listing means the customer liked an idea rather than a product that
 * exists yet, and the desk should know which conversation it is having.
 */
export function treasureRequestTeamEmail({
  categoryTitle,
  productName,
  productIsPlaceholder,
  journey,
  arrival,
  departure,
  name,
  email,
  phone,
  answers,
  photoUrl,
  photoNote,
  pageUrl,
}: {
  categoryTitle: string;
  productName: string | null;
  productIsPlaceholder: boolean;
  journey: "before-arrival" | "in-egypt";
  arrival: string;
  departure: string;
  name: string;
  email: string;
  phone: string;
  answers: { label: string; value: string }[];
  photoUrl: string | null;
  photoNote: string | null;
  pageUrl: string;
}) {
  const rows: [string, string][] = [
    ["Category", categoryTitle],
    ["Piece", productName ? `${productName}${productIsPlaceholder ? " (sample listing)" : ""}` : "Not specified"],
    ["Situation", journey === "in-egypt" ? "Already in Egypt" : "Before arrival"],
    ...(arrival ? ([["Arrives", arrival]] as [string, string][]) : []),
    ...(departure ? ([["Leaves", departure]] as [string, string][]) : []),
    ...answers.map(({ label, value }) => [label, value] as [string, string]),
    ["Name", name],
    ["Email", email],
    ["Phone", phone || "Not provided"],
  ];
  const rowsHtml = rows
    .map(
      ([label, value]) =>
        `<tr><td style="padding:6px 16px 6px 0;color:#6b7d70;font-size:13px;white-space:nowrap;vertical-align:top;">${escapeHtml(label)}</td><td style="padding:6px 0;font-weight:600;">${escapeHtml(value)}</td></tr>`
    )
    .join("");

  const photoHtml = photoUrl
    ? `<p style="margin:0 0 20px;"><a href="${escapeHtml(photoUrl)}" style="color:#8c6d1f;font-weight:600;">Open the customer's photograph</a> <span style="color:#889;font-size:12px;">(private link, expires in 30 days)</span></p>`
    : photoNote
      ? `<p style="margin:0 0 20px;color:#a33;font-weight:600;">${escapeHtml(photoNote)}</p>`
      : "";

  const html = baseLayout({
    preheader: `${name} — ${categoryTitle}${productName ? `, ${productName}` : ""}.`,
    bodyHtml: `
      <p style="margin:0 0 4px;font-size:11px;text-transform:uppercase;letter-spacing:2px;color:#8c6d1f;">The Boutique — Request</p>
      <p style="margin:0 0 20px;font-size:20px;font-weight:bold;">${escapeHtml(name)} — ${escapeHtml(categoryTitle)}</p>
      <table role="presentation" style="width:100%;border-collapse:collapse;margin:0 0 20px;">${rowsHtml}</table>
      ${photoHtml}
      <p style="margin:0 0 16px;font-size:13px;color:#556;">Nothing has been priced or promised. The reply is where the specification, the price and the collection date are agreed.</p>
      ${ctaButton("Open the category page", pageUrl)}
      <p style="margin:16px 0 0;font-size:12px;color:#889;">Reply to this email to reach the traveller directly.</p>
    `,
    footerHtml: `Sent from The Boutique.`,
  });

  const text = `The Boutique — Request\n${name} — ${categoryTitle}\n\n${rows
    .map(([l, v]) => `${l}: ${v}`)
    .join("\n")}${photoUrl ? `\n\nPhoto: ${photoUrl}` : photoNote ? `\n\n${photoNote}` : ""}\n\nNothing has been priced or promised.\n${pageUrl}`;

  return { subject: `The Boutique: ${categoryTitle} — ${name}`, html, text };
}

/**
 * The traveller's receipt. Its job is to set the expectation that a human
 * replies with a specification and a price, because that is the part a
 * shopping page trains people not to expect.
 */
export function treasureRequestConfirmationEmail({
  name,
  categoryTitle,
  productName,
  journey,
}: {
  name: string;
  categoryTitle: string;
  productName: string | null;
  journey: "before-arrival" | "in-egypt";
}) {
  const next =
    journey === "in-egypt"
      ? "We'll come back to you with what's available while you're here, and a time you can come and see it."
      : "We'll come back to you with the specification, the price, and the date it can be ready — before anything is made and before you're asked to commit to anything.";

  const html = baseLayout({
    preheader: `We have your ${categoryTitle.toLowerCase()} request.`,
    bodyHtml: `
      <p style="margin:0 0 16px;">Hi ${escapeHtml(name)},</p>
      <p style="margin:0 0 16px;">Thank you — we have your request${productName ? ` for the <strong>${escapeHtml(productName)}</strong>` : ""} in ${escapeHtml(categoryTitle)}.</p>
      <p style="margin:0 0 16px;">${escapeHtml(next)}</p>
      <p style="margin:0 0 16px;font-size:13px;color:#556;">Nothing has been charged, and nothing is confirmed yet.</p>
      ${ctaButton("See the other collections", `${SITE_URL}/boutique`)}
    `,
    footerHtml: `Questions? Just reply to this email — Egypt Eye Travel and Tours.`,
  });

  const text = `Hi ${name},\n\nThank you — we have your request${productName ? ` for the ${productName}` : ""} in ${categoryTitle}.\n\n${next}\n\nNothing has been charged, and nothing is confirmed yet.\n\n${SITE_URL}/boutique`;

  return { subject: `We have your ${categoryTitle.toLowerCase()} request`, html, text };
}

// ---------------------------------------------------------------------------
// Deposit bookings — "Secure your date".
//
// The wording here is the same wording the site shows, and for the same
// reason: the one failure mode that matters is a customer believing a date is
// confirmed when a person has not yet looked at it. So neither of these emails
// uses the word "confirmed" about the booking, both say what has and has not
// been charged, and both give the time to the next human reply.
//
// See docs/booking-deposits.md and src/lib/booking/states.ts, which holds the
// same rules for the on-site copy and has a check asserting them.
// ---------------------------------------------------------------------------

function formatSlot(startsAt: string, slotLabel?: string | null): string {
  const date = new Date(startsAt).toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  return slotLabel ? `${date} · ${slotLabel}` : date;
}

export function bookingRequestCustomerEmail({
  reference,
  guestName,
  productTitle,
  startsAt,
  slotLabel,
  people,
  depositUsd,
  paymentLink,
  moneyMode,
  extras,
  outfits,
  guide,
}: {
  reference: string;
  guestName: string;
  productTitle: string;
  startsAt: string;
  slotLabel?: string | null;
  people: number;
  depositUsd: number | null;
  /** Set when the deposit is paid through a PayPal link rather than held. */
  paymentLink?: string | null;
  /**
   * What happens to the money, decided by the route rather than guessed here.
   * It used to be inferred from whether a payment link was present, which
   * silently became wrong the moment a PayPal API order could capture: no
   * link, money taken, and the email would have said "held, not charged".
   */
  moneyMode?: PaymentMode;
  /** Chosen priced extras. Priced into the booking, so the deposit covers
   *  its share of them too; they are not settled separately. */
  extras?: readonly BookingExtra[];
  /** What they chose to wear. Empty on every product without a collection. */
  outfits?: readonly OutfitChoice[];
  /**
   * The Egyptologist guide, when one was taken. Its FEE already appears in
   * `extras` because it is a quote line; what this adds is the language and,
   * for anything other than English, the fact that it is still a request.
   */
  guide?: GuideSelection | null;
}) {
  const greeting = `Hi ${escapeHtml(guestName.split(" ")[0] || guestName)},`;
  const when = formatSlot(startsAt, slotLabel);
  const who = `${people} ${people === 1 ? "person" : "people"}`;

  // Two genuinely different situations, and conflating them would mislead.
  // The route's answer wins; the link is only a fallback for callers that
  // predate the explicit mode.
  const mode: PaymentMode = !depositUsd ? "none" : moneyMode ?? (paymentLink ? "paid" : "hold");
  const money = moneyState(depositUsd ? `$${depositUsd}` : null, mode);
  // The link is repeated in the email because the dialog closes and people
  // come back to this later — and because a deposit nobody can find the link
  // for is a booking that quietly dies.
  const payLine =
    paymentLink && depositUsd
      ? `<p style="margin:0 0 16px;">If you have not paid yet, you can do it here:<br/>${ctaButton(`Pay the $${depositUsd} deposit`, paymentLink)}<strong>Please put ${escapeHtml(reference)} in the PayPal note</strong> so we can match your payment to your booking.</p>`
      : "";
  const moneyLine = `<p style="margin:0 0 16px;">${escapeHtml(money)}</p>${payLine}`;

  // Listed with their prices, and labelled as not part of the deposit. A
  // customer who ticked $155 of extras and then paid $25 needs the email to
  // account for the difference, or the next conversation starts with a
  // misunderstanding about what they have already paid for.
  // Their own choice, read back to them. This is the only written record a
  // customer gets of what they picked, so it names the outfits rather than
  // saying "your selection has been noted" — and it says we will be in touch
  // if anything is unavailable, because nothing in this system reserves a
  // specific dress and promising one here would be a promise the day cannot
  // keep.
  const wearing = outfits ?? [];
  const outfitBlock =
    wearing.length > 0
      ? `<tr><td style="padding:6px 0;color:#6b7d70;font-family:Arial,sans-serif;font-size:13px;">Wearing</td><td style="padding:6px 0;text-align:right;"><strong>${escapeHtml(describeOutfits(wearing))}</strong></td></tr>`
      : "";

  // Named on its own row rather than left to the extras table, because the
  // LANGUAGE is the part the customer needs to see confirmed back to them,
  // and the extras table only carries labels and prices.
  const guideBlock =
    guide && guide.selected
      ? `<tr><td style="padding:6px 0;color:#6b7d70;font-family:Arial,sans-serif;font-size:13px;">Tour guide</td><td style="padding:6px 0;text-align:right;"><strong>${escapeHtml(describeGuide(guide))}</strong></td></tr>`
      : "";
  // A language other than English is a REQUEST. Saying so here, in the
  // customer's own confirmation, is the difference between managing an
  // expectation and breaking a promise on the day.
  const guideNote =
    guide && guide.selected && guide.isRequest
      ? `<p style="margin:0 0 16px;font-size:13px;color:#6b7d70;">Your guide is booked. We have asked for ${escapeHtml(guide.language)} and will confirm whether we can cover it \u2014 if we cannot, your guide will work in English and we will tell you before the day.</p>`
      : "";

  const chosen = extras ?? [];
  const extrasBlock =
    chosen.length > 0
      ? `<table role="presentation" style="width:100%;border-collapse:collapse;margin:0 0 20px;">
        <tr><td colspan="2" style="padding:6px 0;color:#6b7d70;font-family:Arial,sans-serif;font-size:13px;">Extras you chose</td></tr>
        ${chosen
          .map(
            (extra) =>
              `<tr><td style="padding:4px 0;">${escapeHtml(extra.label)}</td><td style="padding:4px 0;text-align:right;"><strong>${escapeHtml(formatUsd(extra.priceUsd))}</strong></td></tr>`
          )
          .join("")}
        <tr><td style="padding:8px 0 0;border-top:1px solid #e4e8e5;font-family:Arial,sans-serif;font-size:13px;color:#6b7d70;">Added to your final price</td><td style="padding:8px 0 0;border-top:1px solid #e4e8e5;text-align:right;"><strong>${escapeHtml(formatUsd(extrasTotal(chosen)))}</strong></td></tr>
      </table>
      <p style="margin:0 0 16px;font-size:13px;color:#6b7d70;">Extras are part of your booking total, so your deposit covers its share of them.</p>`
      : "";

  const html = baseLayout({
    preheader: `We have your request for ${productTitle} on ${when}.`,
    bodyHtml: `
      <p style="margin:0 0 16px;">${greeting}</p>
      <p style="margin:0 0 16px;">We have your request — <strong>and a real person is now checking that date.</strong> ${escapeHtml(HUMAN_CONFIRMS)}</p>
      <table role="presentation" style="width:100%;border-collapse:collapse;margin:0 0 20px;">
        <tr><td style="padding:6px 0;color:#6b7d70;font-family:Arial,sans-serif;font-size:13px;">What</td><td style="padding:6px 0;text-align:right;"><strong>${escapeHtml(productTitle)}</strong></td></tr>
        <tr><td style="padding:6px 0;color:#6b7d70;font-family:Arial,sans-serif;font-size:13px;">When</td><td style="padding:6px 0;text-align:right;"><strong>${escapeHtml(when)}</strong></td></tr>
        <tr><td style="padding:6px 0;color:#6b7d70;font-family:Arial,sans-serif;font-size:13px;">For</td><td style="padding:6px 0;text-align:right;"><strong>${escapeHtml(who)}</strong></td></tr>
        ${outfitBlock}
        ${guideBlock}
        <tr><td style="padding:6px 0;color:#6b7d70;font-family:Arial,sans-serif;font-size:13px;">Reference</td><td style="padding:6px 0;text-align:right;"><strong>${escapeHtml(reference)}</strong></td></tr>
      </table>
      ${
        wearing.length > 0
          ? `<p style="margin:0 0 16px;font-size:13px;color:#6b7d70;">${escapeHtml(OUTFIT_PREFERENCE_NOTE)}</p>`
          : ""
      }
      ${extrasBlock}
      ${guideNote}
      ${moneyLine}
      <p style="margin:0 0 16px;">${escapeHtml(replyPromise())}</p>
      ${ctaButton("See your booking", `${SITE_URL}/account`)}
    `,
    footerHtml: `Quote ${escapeHtml(reference)} if you reply to this email. Egypt Eye Travel and Tours.`,
  });

  const text = [
    `${guestName.split(" ")[0] || guestName},`,
    "",
    "We have your request, and a real person is now checking that date.",
    HUMAN_CONFIRMS,
    "",
    `What: ${productTitle}`,
    `When: ${when}`,
    `For: ${who}`,
    ...(guide && guide.selected ? [`Tour guide: ${describeGuide(guide)}`] : []),
    `Reference: ${reference}`,
    wearing.length > 0 ? `Wearing: ${describeOutfits(wearing)}` : "",
    wearing.length > 0 ? OUTFIT_PREFERENCE_NOTE : "",
    "",
    chosen.length > 0
      ? `Extras: ${chosen.map((e) => `${e.label} ${formatUsd(e.priceUsd)}`).join(", ")}\nIncluded in your booking total (${formatUsd(extrasTotal(chosen))}), so your deposit covers its share of them.\n`
      : "",
    money,
    paymentLink && depositUsd ? `\nPay the $${depositUsd} deposit: ${paymentLink}\nPlease put ${reference} in the PayPal note so we can match it to your booking.` : "",
    "",
    replyPromise(),
  ].join("\n");

  return { subject: `We have your request — ${productTitle} (${reference})`, html, text };
}

export function bookingRequestTeamEmail({
  reference,
  productTitle,
  productType,
  startsAt,
  slotLabel,
  people,
  guestName,
  guestEmail,
  guestPhone,
  notes,
  depositUsd,
  paymentLink,
  moneyMode,
  extras,
  outfits,
  emailedCustomer = true,
  accountState,
}: {
  reference: string;
  productTitle: string;
  productType: string;
  startsAt: string;
  slotLabel?: string | null;
  people: number;
  guestName: string;
  /** Empty when the customer booked as a guest without one. */
  guestEmail: string;
  guestPhone?: string | null;
  notes?: string | null;
  depositUsd: number | null;
  /** Set when the deposit is paid by PayPal link, so nothing is held here. */
  paymentLink?: string | null;
  /** What happens to the money — decided by the route, never guessed. */
  moneyMode?: PaymentMode;
  extras?: readonly BookingExtra[];
  /** What they chose to wear. Empty on every product without a collection. */
  outfits?: readonly OutfitChoice[];
  /** False when there was no address to send the customer a copy to. */
  emailedCustomer?: boolean;
  accountState: "signed-in" | "guest";
}) {
  const when = formatSlot(startsAt, slotLabel);
  const row = (label: string, value: string) =>
    `<tr><td style="padding:6px 0;color:#6b7d70;font-family:Arial,sans-serif;font-size:13px;">${escapeHtml(label)}</td><td style="padding:6px 0;text-align:right;"><strong>${escapeHtml(value)}</strong></td></tr>`;

  // The desk has to build time into the session for these, so they belong in
  // the booking row list rather than in a footnote. Kept separate from the
  // deposit figure on purpose: the deposit is what was paid, these are not.
  // The banner describes the money, so it has to be told what the money is
  // doing. Inferring it from "is there a payment link?" was right only while a
  // link was the only way money moved.
  const teamMode: PaymentMode = moneyMode ?? (paymentLink ? "paid" : "hold");

  // What they will wear, split the way the wardrobe is actually packed. The
  // desk needs the dresses and the men's outfits as separate lines because
  // they are fetched by different people from different places, not because
  // the customer thinks of them as two decisions.
  const wearing = outfits ?? [];
  const dressRows = wearing.filter((o) => o.category === "womens-dress");
  const mensRows = wearing.filter((o) => o.category === "mens-outfit");
  const outfitRows =
    wearing.length > 0
      ? (dressRows.length > 0 ? row("Flying dress", describeOutfits(dressRows)) : "") +
        (mensRows.length > 0 ? row("Men's outfit", describeOutfits(mensRows)) : "")
      : "";

  const chosen = extras ?? [];
  const extrasRows =
    chosen.length > 0
      ? chosen.map((extra) => row("Extra", `${extra.label} — ${formatUsd(extra.priceUsd)}`)).join("") +
        row("Extras total (with the balance)", formatUsd(extrasTotal(chosen)))
      : "";

  const html = baseLayout({
    preheader: `${productTitle} — ${when} — ${reference}`,
    bodyHtml: `
      <p style="margin:0 0 8px;font-family:Arial,sans-serif;font-size:13px;letter-spacing:2px;text-transform:uppercase;color:#6b7d70;">Deposit booking — needs a decision</p>
      <p style="margin:0 0 16px;padding:12px 14px;border-radius:10px;background:${depositUsd && teamMode !== "hold" ? "#fff4d6" : "#f1f4f2"};">${
        !depositUsd
          ? "<strong>No deposit</strong> — online deposits are not switched on, so this is a request only."
          : teamMode === "hold"
            ? `<strong>$${depositUsd} is held</strong>, not charged. Confirm to take it, or decline to release it.`
            : paymentLink
              ? `<strong>Payment status: NOT YET RECEIVED.</strong><br/>This email is sent when the request is made, before the customer has paid. Check PayPal for <strong>$${depositUsd}</strong> quoted against <strong>${escapeHtml(reference)}</strong>, then press "Deposit received" in admin.`
              : `<strong>Payment status: NOT YET RECEIVED.</strong><br/>This email is sent the moment the request is made, before the customer has finished paying. The <strong>$${depositUsd}</strong> deposit reconciles itself through PayPal — open the booking in admin to see whether it completed rather than reading anything into this email.`
      }</p>
      <table role="presentation" style="width:100%;border-collapse:collapse;margin:0 0 20px;">
        ${row("What", `${productTitle} (${productType})`)}
        ${row("When", when)}
        ${row("People", String(people))}
        ${row("Name", guestName)}
        ${guestPhone ? row("Phone", guestPhone) : ""}
        ${row("Email", guestEmail || "None — guest booking, reply by phone")}
        ${row("Account", accountState === "signed-in" ? "Signed in" : "Guest")}
        ${row("Reference", reference)}
        ${outfitRows}
      ${extrasRows}
      </table>
      ${
        emailedCustomer
          ? ""
          : `<p style="margin:0 0 16px;padding:12px 14px;border-radius:10px;background:#f1f4f2;"><strong>No email address.</strong> The customer booked as a guest, so they have had no written copy and no confirmation email will reach them. Contact them on the number above.</p>`
      }
      ${notes ? `<p style="margin:0 0 16px;"><em>${escapeHtml(notes)}</em></p>` : ""}
      <p style="margin:0 0 16px;"><strong>The customer has been told a person will come back to them — no deadline was promised on your behalf.</strong>${depositUsd ? " Answer while the date is still worth having, and note that a hold does not last indefinitely." : ""}</p>
      ${ctaButton("Open in admin", `${SITE_URL}/admin/reservations`)}
    `,
    footerHtml: "Sent automatically when a deposit booking is created.",
  });

  const text = [
    `Deposit booking — needs a decision`,
    !depositUsd
      ? "No deposit (online deposits off)."
      : teamMode === "hold"
        ? `$${depositUsd} held, not charged.`
        : paymentLink
          ? `PAYMENT STATUS: NOT YET RECEIVED. Sent when the request was made, before paying. Check PayPal for $${depositUsd} against ${reference}.`
          : `PAYMENT STATUS: NOT YET RECEIVED. Sent the moment the request was made, before the customer finished paying. The $${depositUsd} reconciles itself through PayPal — check admin, not this email.`,
    "",
    `What: ${productTitle} (${productType})`,
    `When: ${when}`,
    `People: ${people}`,
    `Name: ${guestName}`,
    guestPhone ? `Phone: ${guestPhone}` : "",
    `Email: ${guestEmail || "None — guest booking, reply by phone"}`,
    `Account: ${accountState}`,
    `Reference: ${reference}`,
    dressRows.length > 0 ? `Flying dress: ${describeOutfits(dressRows)}` : "",
    mensRows.length > 0 ? `Men's outfit: ${describeOutfits(mensRows)}` : "",
    chosen.length > 0
      ? `Extras: ${chosen.map((e) => `${e.label} ${formatUsd(e.priceUsd)}`).join(", ")} (${formatUsd(extrasTotal(chosen))}, inside the booking total)`
      : "",
    emailedCustomer
      ? ""
      : "NO EMAIL ADDRESS. The customer booked as a guest and has had no written copy. Contact them by phone.",
    notes ? `\nNotes: ${notes}` : "",
    "",
    "The customer has been told a person will come back to them. No deadline was promised on your behalf.",
  ]
    .filter(Boolean)
    .join("\n");

  return { subject: `Booking · ${productTitle} · ${when} · ${reference}`, html, text };
}

export function bookingConfirmedEmail({
  reference,
  guestName,
  productTitle,
  startsAt,
  slotLabel,
  depositChargedUsd,
}: {
  reference: string;
  guestName: string;
  productTitle: string;
  startsAt: string | null;
  slotLabel?: string | null;
  depositChargedUsd: number | null;
}) {
  const greeting = `Hi ${escapeHtml(guestName.split(" ")[0] || guestName)},`;
  const when = startsAt ? formatSlot(startsAt, slotLabel) : "your requested date";

  // The ONE email on this path allowed to say the booking is confirmed, sent
  // only from the admin action a person pressed. And it only mentions a charge
  // when the provider actually took one.
  const moneyLine = depositChargedUsd
    ? `<p style="margin:0 0 16px;">Your deposit of <strong>$${depositChargedUsd}</strong> has now been charged, and is credited toward your final price.</p>`
    : `<p style="margin:0 0 16px;">Nothing has been charged. We will go through the details and what is owed with you directly.</p>`;

  const html = baseLayout({
    preheader: `Confirmed — ${productTitle} on ${when}.`,
    bodyHtml: `
      <p style="margin:0 0 16px;">${greeting}</p>
      <p style="margin:0 0 16px;"><strong>Your date is confirmed.</strong> We have ${escapeHtml(productTitle)} down for ${escapeHtml(when)}, and it is in the diary.</p>
      ${moneyLine}
      <p style="margin:0 0 16px;">We will be in touch with the practical details — where to meet, what to bring, and anything else worth knowing before the day.</p>
      ${ctaButton("See your booking", `${SITE_URL}/account`)}
    `,
    footerHtml: `Reference ${escapeHtml(reference)}. Egypt Eye Travel and Tours.`,
  });

  const text = [
    `${guestName.split(" ")[0] || guestName},`,
    "",
    `Your date is confirmed. We have ${productTitle} down for ${when}.`,
    "",
    depositChargedUsd
      ? `Your deposit of $${depositChargedUsd} has now been charged, and is credited toward your final price.`
      : "Nothing has been charged. We will go through the details and what is owed with you directly.",
    "",
    "We will be in touch with the practical details.",
    "",
    `Reference ${reference}`,
  ].join("\n");

  return { subject: `Confirmed — ${productTitle} (${reference})`, html, text };
}

export function bookingDeclinedEmail({
  reference,
  guestName,
  productTitle,
  startsAt,
  slotLabel,
  hadDeposit,
  reason,
}: {
  reference: string;
  guestName: string;
  productTitle: string;
  startsAt: string | null;
  slotLabel?: string | null;
  hadDeposit: boolean;
  reason: string | null;
}) {
  const greeting = `Hi ${escapeHtml(guestName.split(" ")[0] || guestName)},`;
  const when = startsAt ? formatSlot(startsAt, slotLabel) : "the date you asked for";

  // True whether or not the release call succeeded: an authorization that is
  // never captured does not charge the customer. So this promise holds even
  // when the void has to be cleared by hand.
  const moneyLine = hadDeposit
    ? `<p style="margin:0 0 16px;">The hold on your deposit is being released and <strong>you have not been charged</strong>. If you can still see it pending, it clears on its own.</p>`
    : `<p style="margin:0 0 16px;">Nothing was charged.</p>`;

  const html = baseLayout({
    preheader: `We could not confirm ${when}.`,
    bodyHtml: `
      <p style="margin:0 0 16px;">${greeting}</p>
      <p style="margin:0 0 16px;">We are sorry — <strong>we could not confirm ${escapeHtml(when)}</strong> for ${escapeHtml(productTitle)}.</p>
      ${reason ? `<p style="margin:0 0 16px;">${escapeHtml(reason)}</p>` : ""}
      ${moneyLine}
      <p style="margin:0 0 16px;">We would still love to make this happen. Reply to this email with any other dates that could work, or message us on WhatsApp and we will find the nearest one we can do.</p>
      ${ctaButton("Message us on WhatsApp", `${SITE_URL}/contact`)}
    `,
    footerHtml: `Reference ${escapeHtml(reference)}. Egypt Eye Travel and Tours.`,
  });

  const text = [
    `${guestName.split(" ")[0] || guestName},`,
    "",
    `We are sorry — we could not confirm ${when} for ${productTitle}.`,
    reason ? `\n${reason}` : "",
    "",
    hadDeposit
      ? "The hold on your deposit is being released and you have not been charged. If you can still see it pending, it clears on its own."
      : "Nothing was charged.",
    "",
    "Reply with any other dates that could work and we will find the nearest one we can do.",
    "",
    `Reference ${reference}`,
  ]
    .filter(Boolean)
    .join("\n");

  return { subject: `We could not confirm ${when} — ${productTitle}`, html, text };
}

// ---------------------------------------------------------------------------
// Payment received.
//
// The only emails in the system that may say a deposit has been paid, sent by
// lib/booking/fulfilment.ts and by nothing else, only after PayPal has been
// asked and has said COMPLETED.
//
// Everything in them comes from the snapshot taken when the customer agreed to
// pay — not from the product as it stands today. If the team changes a rate
// next month, a receipt sent for a booking taken this month must still show
// what was actually charged and why, line by line. That is the difference
// between a receipt and a guess.
//
// What they must still never say is that the date is confirmed. The money has
// moved; a person has not yet checked the date. Those are different facts and
// conflating them is the failure this whole system is built around.
// ---------------------------------------------------------------------------

export type PaymentFacts = {
  reference: string;
  orderId: string;
  captureId: string;
  amountCents: number;
  currency: string;
  status: string;
  paidAt: string;
};

export type BookingFacts = {
  guestName: string;
  guestEmail: string | null;
  guestPhone: string | null;
  productTitle: string;
  productType: string;
  startsAt: string | null;
  slotLabel: string | null;
  people: number;
  extras: { label: string; priceUsd: number }[];
  extrasTotalUsd: number | null;
  /**
   * What they chose to wear, read back off the reservation row rather than
   * recomputed — so the email says what was actually recorded, even if the
   * Studio collection changed between booking and payment.
   */
  outfits?: OutfitChoice[];
  /**
   * The Egyptologist guide, read back off the booking rather than recomputed.
   * Its fee is already one of `extras`; this carries the language and whether
   * a non-English request is still awaiting confirmation.
   */
  guide?: GuideSelection | null;
};

function whenText(booking: BookingFacts): string {
  return booking.startsAt ? formatSlot(booking.startsAt, booking.slotLabel) : "date to be set";
}

// The outfit line for a paid booking, in both emails and in both halves of
// each. Built from what the reservation row stored, so it reports what was
// actually recorded rather than re-deriving it from a collection that may
// have been edited between booking and payment.
function outfitFactsRow(booking: BookingFacts): string {
  const wearing = booking.outfits ?? [];
  if (wearing.length === 0) return "";
  return `<tr><td style="padding:6px 0;color:#6b7d70;font-family:Arial,sans-serif;font-size:13px;">Wearing</td><td style="padding:6px 0;text-align:right;"><strong>${escapeHtml(describeOutfits(wearing))}</strong></td></tr>`;
}

function outfitTextLine(booking: BookingFacts): string {
  const wearing = booking.outfits ?? [];
  return wearing.length > 0 ? `Wearing: ${describeOutfits(wearing)}` : "";
}

export function paymentReceivedCustomerEmail({
  booking,
  payment,
  quote,
}: {
  booking: BookingFacts;
  payment: PaymentFacts;
  quote: QuoteFacts;
}) {
  const first = booking.guestName.split(" ")[0] || booking.guestName;
  const when = whenText(booking);
  const who = `${booking.people} ${booking.people === 1 ? "person" : "people"}`;
  // The guide's fee is a priced line in the breakdown already. This repeats
  // only the part a price cannot say: which language, and whether we have
  // actually agreed to it yet.
  const guideLine =
    booking.guide && booking.guide.selected
      ? `<p style="margin:0 0 16px;font-size:13px;color:#6b7d70;">${escapeHtml(describeGuide(booking.guide))}.${
          booking.guide.isRequest
            ? " We will confirm that language before the day, or your guide will work in English."
            : ""
        }</p>`
      : "";

  // No separate extras paragraph: every extra is already a priced line in the
  // breakdown above. The sentence that used to sit here said extras were
  // "settled with the balance", which stopped being true when the deposit
  // became a percentage of the whole booking. On a $443 booking carrying $45
  // of extras, $11.25 of those extras is already paid, so it overstated what
  // the customer still owed.
  const extrasHtml = "";

  const html = baseLayout({
    preheader: `We have your ${cents(payment.amountCents)} deposit for ${booking.productTitle}.`,
    bodyHtml: `
      <p style="margin:0 0 16px;">Hi ${escapeHtml(first)},</p>
      <p style="margin:0 0 16px;"><strong>We have your deposit — thank you.</strong> ${escapeHtml(
        cents(payment.amountCents)
      )} ${escapeHtml(payment.currency)} has been received against ${escapeHtml(booking.productTitle)}.</p>
      <p style="margin:0 0 16px;">${escapeHtml(HUMAN_CONFIRMS)}</p>
      <table role="presentation" style="width:100%;border-collapse:collapse;margin:0 0 20px;">
        <tr><td style="padding:6px 0;color:#6b7d70;font-family:Arial,sans-serif;font-size:13px;">What</td><td style="padding:6px 0;text-align:right;"><strong>${escapeHtml(booking.productTitle)}</strong></td></tr>
        <tr><td style="padding:6px 0;color:#6b7d70;font-family:Arial,sans-serif;font-size:13px;">When</td><td style="padding:6px 0;text-align:right;"><strong>${escapeHtml(when)}</strong></td></tr>
        <tr><td style="padding:6px 0;color:#6b7d70;font-family:Arial,sans-serif;font-size:13px;">For</td><td style="padding:6px 0;text-align:right;"><strong>${escapeHtml(who)}</strong></td></tr>
        ${outfitFactsRow(booking)}
        <tr><td style="padding:6px 0;color:#6b7d70;font-family:Arial,sans-serif;font-size:13px;">Reference</td><td style="padding:6px 0;text-align:right;"><strong>${escapeHtml(payment.reference)}</strong></td></tr>
      </table>
      <p style="margin:0 0 8px;font-family:Arial,sans-serif;font-size:13px;letter-spacing:2px;text-transform:uppercase;color:#6b7d70;">How your deposit was worked out</p>
      <table role="presentation" style="width:100%;border-collapse:collapse;margin:0 0 20px;">
        ${breakdownRows(quote)}
      </table>
      ${extrasHtml}
      ${guideLine}
      <p style="margin:0 0 16px;">${escapeHtml(replyPromise())}</p>
      ${ctaButton("See your booking", `${SITE_URL}/account`)}
      <p style="margin:0 0 8px;font-family:Arial,sans-serif;font-size:12px;color:#6b7d70;">PayPal order ${escapeHtml(
        payment.orderId
      )} · transaction ${escapeHtml(payment.captureId)}</p>
    `,
    footerHtml: `Quote ${escapeHtml(payment.reference)} if you reply to this email. Egypt Eye Travel and Tours.`,
  });

  const text = [
    `${first},`,
    "",
    `We have your deposit — thank you. ${cents(payment.amountCents)} ${payment.currency} received against ${booking.productTitle}.`,
    "",
    HUMAN_CONFIRMS,
    "",
    `What: ${booking.productTitle}`,
    `When: ${when}`,
    `For: ${who}`,
    outfitTextLine(booking),
    ...(booking.guide && booking.guide.selected ? [describeGuide(booking.guide)] : []),
    `Reference: ${payment.reference}`,
    "",
    "How your deposit was worked out:",
    breakdownText(quote),
    "",
    booking.extras.length > 0 ? `Extras on your booking: ${booking.extras.map((e) => e.label).join(", ")}` : "",
    "",
    "",
    replyPromise(),
    "",
    `PayPal order ${payment.orderId} · transaction ${payment.captureId}`,
  ]
    .filter((line) => line !== "")
    .join("\n");

  return {
    subject: `Deposit received — ${booking.productTitle} (${payment.reference})`,
    html,
    text,
  };
}

export function paymentReceivedTeamEmail({
  booking,
  payment,
  quote,
}: {
  booking: BookingFacts;
  payment: PaymentFacts;
  quote: QuoteFacts;
}) {
  const when = whenText(booking);
  const row = (label: string, value: string) =>
    `<tr><td style="padding:6px 0;color:#6b7d70;font-family:Arial,sans-serif;font-size:13px;">${escapeHtml(
      label
    )}</td><td style="padding:6px 0;text-align:right;"><strong>${escapeHtml(value)}</strong></td></tr>`;

  const html = baseLayout({
    preheader: `PAID ${cents(payment.amountCents)} — ${booking.productTitle} — ${when} — ${payment.reference}`,
    bodyHtml: `
      <p style="margin:0 0 8px;font-family:Arial,sans-serif;font-size:13px;letter-spacing:2px;text-transform:uppercase;color:#6b7d70;">Deposit received — needs a decision</p>
      <p style="margin:0 0 16px;padding:12px 14px;border-radius:10px;background:#e7f5ec;"><strong>${escapeHtml(
        cents(payment.amountCents)
      )} ${escapeHtml(payment.currency)} is in the account.</strong><br/>Verified with PayPal before this email was sent — not assumed from the customer's browser. Confirm the date, or decline and the deposit is refunded.</p>
      <table role="presentation" style="width:100%;border-collapse:collapse;margin:0 0 20px;">
        ${row("What", `${booking.productTitle} (${booking.productType})`)}
        ${row("When", when)}
        ${row("People", String(booking.people))}
        ${outfitFactsRow(booking)}
        ${
          booking.guide && booking.guide.selected
            ? row(
                "Tour guide",
                booking.guide.isRequest
                  ? `YES \u2014 ${booking.guide.language} REQUESTED, needs confirming`
                  : `Yes \u2014 ${booking.guide.language}`
              )
            : ""
        }
        ${row("Name", booking.guestName)}
        ${booking.guestPhone ? row("Phone", booking.guestPhone) : ""}
        ${row("Email", booking.guestEmail || "None — guest booking, reply by phone")}
        ${row("Reference", payment.reference)}
      </table>
      <p style="margin:0 0 8px;font-family:Arial,sans-serif;font-size:13px;letter-spacing:2px;text-transform:uppercase;color:#6b7d70;">Deposit breakdown</p>
      <table role="presentation" style="width:100%;border-collapse:collapse;margin:0 0 20px;">
        ${breakdownRows(quote)}
      </table>
      ${
        booking.extras.length > 0
          ? `<p style="margin:0 0 16px;"><strong>Extras booked:</strong> ${escapeHtml(
              booking.extras.map((e) => `${e.label} ($${e.priceUsd})`).join(", ")
            )}${booking.extrasTotalUsd ? ` — $${booking.extrasTotalUsd}, inside the booking total above` : ""}. Build the time in.</p>`
          : ""
      }
      <table role="presentation" style="width:100%;border-collapse:collapse;margin:0 0 20px;">
        ${row("PayPal order", payment.orderId)}
        ${row("Transaction", payment.captureId)}
        ${row("Payment status", payment.status)}
        ${row("Paid at", payment.paidAt)}
      </table>
      ${ctaButton("Open in admin", `${SITE_URL}/admin/reservations`)}
    `,
    footerHtml: "Sent once, after PayPal confirmed the money. Egypt Eye Travel and Tours.",
  });

  const text = [
    "Deposit received — needs a decision",
    `${cents(payment.amountCents)} ${payment.currency} is in the account, verified with PayPal.`,
    "",
    `What: ${booking.productTitle} (${booking.productType})`,
    `When: ${when}`,
    `People: ${booking.people}`,
    outfitTextLine(booking),
    `Name: ${booking.guestName}`,
    booking.guestPhone ? `Phone: ${booking.guestPhone}` : "",
    `Email: ${booking.guestEmail || "None — guest booking, reply by phone"}`,
    `Reference: ${payment.reference}`,
    "",
    "Deposit breakdown:",
    breakdownText(quote),
    "",
    booking.extras.length > 0
      ? `Extras booked: ${booking.extras.map((e) => `${e.label} ($${e.priceUsd})`).join(", ")}`
      : "",
    "",
    `PayPal order: ${payment.orderId}`,
    `Transaction: ${payment.captureId}`,
    `Payment status: ${payment.status}`,
    `Paid at: ${payment.paidAt}`,
  ]
    .filter((line) => line !== "")
    .join("\n");

  return {
    subject: `PAID ${cents(payment.amountCents)} · ${booking.productTitle} · ${when} · ${payment.reference}`,
    html,
    text,
  };
}

// ---------------------------------------------------------------------------
// Boutique orders
//
// A cartouche is paid for in full, not deposited on, and it is collected in
// Egypt rather than posted — so neither of these may reuse the deposit
// wording. Two things they must both carry: the signs that will actually be
// engraved, and the plain statement that the spelling is confirmed before
// anything is cut. A pendant cannot be un-engraved.
// ---------------------------------------------------------------------------

export type BoutiqueOrderFacts = {
  reference: string;
  productName: string;
  engravedName: string;
  glyphs: string;
  spellingLine: string;
  signCount: number;
  capacity: number;
  quantity: number;
  unitCents: number;
  totalCents: number;
  currency: string;
  customerName: string;
  customerEmail: string;
  customerPhone?: string | null;
  collectionNotes?: string | null;
  orderId: string;
  captureId: string;
};

function boutiqueRows(order: BoutiqueOrderFacts): string {
  const row = (label: string, value: string) =>
    `<tr><td style="padding:6px 0;color:#6b7d70;font-family:Arial,sans-serif;font-size:13px;">${escapeHtml(
      label
    )}</td><td style="padding:6px 0;text-align:right;"><strong>${escapeHtml(value)}</strong></td></tr>`;
  return [
    row("Piece", order.productName),
    row("Name to be written", order.engravedName),
    row("Signs", `${order.glyphs}  (${order.signCount} of ${order.capacity})`),
    order.quantity > 1 ? row("Quantity", String(order.quantity)) : "",
    row("Collection", "In Egypt — we arrange the handover with you"),
    row("Paid", `${cents(order.totalCents)} ${order.currency}`),
    row("Reference", order.reference),
  ].join("");
}

export function boutiqueOrderCustomerEmail(order: BoutiqueOrderFacts) {
  const first = order.customerName.split(" ")[0] || order.customerName;
  const html = baseLayout({
    preheader: `Your ${order.productName} is ordered — ${order.engravedName}.`,
    bodyHtml: `
      <p style="margin:0 0 16px;">Hi ${escapeHtml(first)},</p>
      <p style="margin:0 0 16px;"><strong>Your cartouche is ordered — thank you.</strong> ${escapeHtml(
        cents(order.totalCents)
      )} ${escapeHtml(order.currency)} has been received.</p>
      <p style="margin:0 0 16px;">We will confirm the spelling with you before anything is engraved. A cartouche cannot be un-engraved, so we would rather ask twice than cut the wrong name once.</p>
      <table role="presentation" style="width:100%;border-collapse:collapse;margin:0 0 20px;">
        ${boutiqueRows(order)}
      </table>
      <p style="margin:0 0 16px;">We will be in touch to arrange where and when to hand it over while you are in Egypt.</p>
      <p style="margin:0 0 8px;font-family:Arial,sans-serif;font-size:12px;color:#6b7d70;">PayPal order ${escapeHtml(
        order.orderId
      )} · transaction ${escapeHtml(order.captureId)}</p>
    `,
    footerHtml: `Quote ${escapeHtml(order.reference)} if you reply to this email. Egypt Eye Travel and Tours.`,
  });

  const text = [
    `${first},`,
    "",
    `Your cartouche is ordered — thank you. ${cents(order.totalCents)} ${order.currency} received.`,
    "",
    "We will confirm the spelling with you before anything is engraved.",
    "",
    `Piece: ${order.productName}`,
    `Name to be written: ${order.engravedName}`,
    `Signs: ${order.spellingLine}`,
    order.quantity > 1 ? `Quantity: ${order.quantity}` : "",
    `Collection: in Egypt — we arrange the handover with you`,
    `Paid: ${cents(order.totalCents)} ${order.currency}`,
    `Reference: ${order.reference}`,
    "",
    `PayPal order ${order.orderId} · transaction ${order.captureId}`,
  ]
    .filter(Boolean)
    .join("\n");

  return { subject: `Your cartouche is ordered — ${order.reference}`, html, text };
}

export function boutiqueOrderTeamEmail(order: BoutiqueOrderFacts) {
  const html = baseLayout({
    preheader: `PAID — ${order.productName} for ${order.engravedName} (${order.reference}).`,
    bodyHtml: `
      <p style="margin:0 0 16px;"><strong>A cartouche has been paid for in full.</strong></p>
      <table role="presentation" style="width:100%;border-collapse:collapse;margin:0 0 20px;">
        ${boutiqueRows(order)}
      </table>
      <p style="margin:0 0 8px;font-family:Arial,sans-serif;font-size:13px;letter-spacing:2px;text-transform:uppercase;color:#6b7d70;">For the workshop</p>
      <p style="margin:0 0 16px;font-size:15px;"><strong>${escapeHtml(order.spellingLine)}</strong></p>
      <table role="presentation" style="width:100%;border-collapse:collapse;margin:0 0 20px;">
        <tr><td style="padding:6px 0;color:#6b7d70;font-family:Arial,sans-serif;font-size:13px;">Customer</td><td style="padding:6px 0;text-align:right;"><strong>${escapeHtml(
          order.customerName
        )}</strong></td></tr>
        <tr><td style="padding:6px 0;color:#6b7d70;font-family:Arial,sans-serif;font-size:13px;">Email</td><td style="padding:6px 0;text-align:right;"><strong>${escapeHtml(
          order.customerEmail
        )}</strong></td></tr>
        ${
          order.customerPhone
            ? `<tr><td style="padding:6px 0;color:#6b7d70;font-family:Arial,sans-serif;font-size:13px;">Phone</td><td style="padding:6px 0;text-align:right;"><strong>${escapeHtml(
                order.customerPhone
              )}</strong></td></tr>`
            : ""
        }
      </table>
      ${
        order.collectionNotes
          ? `<p style="margin:0 0 8px;font-family:Arial,sans-serif;font-size:13px;letter-spacing:2px;text-transform:uppercase;color:#6b7d70;">What they told us</p><p style="margin:0 0 16px;">${escapeHtml(
              order.collectionNotes
            )}</p>`
          : ""
      }
      <p style="margin:0 0 16px;">Confirm the spelling with the customer before the workshop cuts anything.</p>
    `,
    footerHtml: `Egypt Eye Travel and Tours — boutique order ${escapeHtml(order.reference)}.`,
  });

  const text = [
    "A cartouche has been paid for in full.",
    "",
    `Piece: ${order.productName}`,
    `For the workshop: ${order.spellingLine}`,
    order.quantity > 1 ? `Quantity: ${order.quantity}` : "",
    `Paid: ${cents(order.totalCents)} ${order.currency}`,
    `Reference: ${order.reference}`,
    "",
    `Customer: ${order.customerName}`,
    `Email: ${order.customerEmail}`,
    order.customerPhone ? `Phone: ${order.customerPhone}` : "",
    order.collectionNotes ? `What they told us: ${order.collectionNotes}` : "",
    "",
    "Confirm the spelling with the customer before the workshop cuts anything.",
  ]
    .filter(Boolean)
    .join("\n");

  return { subject: `PAID — cartouche for ${order.engravedName} (${order.reference})`, html, text };
}

// ---------------------------------------------------------------------------
// Private shop visit
//
// A REQUEST, never an appointment. Nobody has supplied the shop's opening
// hours, so neither of these may say a time, and both say in words that a
// person confirms afterwards. The team's copy carries the map pins; the
// customer's does not, because we have not claimed a partnership with any
// of those shops.
// ---------------------------------------------------------------------------

export type ShopVisitFacts = {
  reference: string;
  name: string;
  email: string;
  phone?: string | null;
  areaName: string;
  mapUrls: string[];
  preferredDate?: string | null;
  preferredTime?: string | null;
  visitors: number;
  interests: string[];
  notes?: string | null;
};

const VISIT_NOT_CONFIRMED =
  "This is a request, not a booking. Nothing is held and no time is confirmed until one of our team comes back to you.";

export function shopVisitCustomerEmail(v: ShopVisitFacts) {
  const first = v.name.split(" ")[0] || v.name;
  const row = (label: string, value: string) =>
    `<tr><td style="padding:6px 0;color:#6b7d70;font-family:Arial,sans-serif;font-size:13px;">${escapeHtml(
      label
    )}</td><td style="padding:6px 0;text-align:right;"><strong>${escapeHtml(value)}</strong></td></tr>`;

  const html = baseLayout({
    preheader: `We have your request to visit the shop — ${v.reference}.`,
    bodyHtml: `
      <p style="margin:0 0 16px;">Hi ${escapeHtml(first)},</p>
      <p style="margin:0 0 16px;"><strong>We have your request to come and smell the collection.</strong></p>
      <p style="margin:0 0 16px;">${escapeHtml(VISIT_NOT_CONFIRMED)}</p>
      <table role="presentation" style="width:100%;border-collapse:collapse;margin:0 0 20px;">
        ${row("Where", v.areaName)}
        ${v.preferredDate ? row("You asked for", v.preferredDate) : ""}
        ${v.preferredTime ? row("Time", v.preferredTime) : ""}
        ${row("How many of you", String(v.visitors))}
        ${v.interests.length > 0 ? row("Interested in", v.interests.join(", ")) : ""}
        ${row("Reference", v.reference)}
      </table>
      <p style="margin:0 0 16px;">Bring nothing and buy nothing. An hour is enough to work through a range properly, and you only take home what you actually liked on your own skin.</p>
    `,
    footerHtml: `Quote ${escapeHtml(v.reference)} if you reply. Egypt Eye Travel and Tours.`,
  });

  const text = [
    `${first},`,
    "",
    "We have your request to come and smell the collection.",
    "",
    VISIT_NOT_CONFIRMED,
    "",
    `Where: ${v.areaName}`,
    v.preferredDate ? `You asked for: ${v.preferredDate}` : "",
    v.preferredTime ? `Time: ${v.preferredTime}` : "",
    `How many of you: ${v.visitors}`,
    v.interests.length > 0 ? `Interested in: ${v.interests.join(", ")}` : "",
    `Reference: ${v.reference}`,
  ]
    .filter(Boolean)
    .join("\n");

  return { subject: `Your shop visit request — ${v.reference}`, html, text };
}

export function shopVisitTeamEmail(v: ShopVisitFacts) {
  const row = (label: string, value: string) =>
    `<tr><td style="padding:6px 0;color:#6b7d70;font-family:Arial,sans-serif;font-size:13px;">${escapeHtml(
      label
    )}</td><td style="padding:6px 0;text-align:right;"><strong>${escapeHtml(value)}</strong></td></tr>`;

  const html = baseLayout({
    preheader: `Shop visit request — ${v.areaName}, ${v.visitors} visitor(s).`,
    bodyHtml: `
      <p style="margin:0 0 16px;"><strong>Somebody wants to come and smell the oils.</strong> Nothing is confirmed — one of us needs to come back with a time.</p>
      <table role="presentation" style="width:100%;border-collapse:collapse;margin:0 0 20px;">
        ${row("Where", v.areaName)}
        ${v.preferredDate ? row("Preferred date", v.preferredDate) : ""}
        ${v.preferredTime ? row("Preferred time", v.preferredTime) : ""}
        ${row("Visitors", String(v.visitors))}
        ${v.interests.length > 0 ? row("Wants to explore", v.interests.join(", ")) : ""}
        ${row("Name", v.name)}
        ${row("Email", v.email)}
        ${v.phone ? row("Phone / WhatsApp", v.phone) : ""}
        ${row("Reference", v.reference)}
      </table>
      ${
        v.notes
          ? `<p style="margin:0 0 8px;font-family:Arial,sans-serif;font-size:13px;letter-spacing:2px;text-transform:uppercase;color:#6b7d70;">Their note</p><p style="margin:0 0 16px;">${escapeHtml(
              v.notes
            )}</p>`
          : ""
      }
      <p style="margin:0 0 8px;font-family:Arial,sans-serif;font-size:13px;letter-spacing:2px;text-transform:uppercase;color:#6b7d70;">Shops in this area</p>
      <ul style="margin:0 0 16px;padding-left:18px;">
        ${v.mapUrls
          .map((u) => `<li style="margin:0 0 6px;"><a href="${escapeHtml(u)}">${escapeHtml(u)}</a></li>`)
          .join("")}
      </ul>
    `,
    footerHtml: `Egypt Eye Travel and Tours — shop visit ${escapeHtml(v.reference)}.`,
  });

  const text = [
    "Somebody wants to come and smell the oils. Nothing is confirmed.",
    "",
    `Where: ${v.areaName}`,
    v.preferredDate ? `Preferred date: ${v.preferredDate}` : "",
    v.preferredTime ? `Preferred time: ${v.preferredTime}` : "",
    `Visitors: ${v.visitors}`,
    v.interests.length > 0 ? `Wants to explore: ${v.interests.join(", ")}` : "",
    `Name: ${v.name}`,
    `Email: ${v.email}`,
    v.phone ? `Phone / WhatsApp: ${v.phone}` : "",
    `Reference: ${v.reference}`,
    v.notes ? `\nTheir note: ${v.notes}` : "",
    "",
    "Shops in this area:",
    ...v.mapUrls.map((u) => `  ${u}`),
  ]
    .filter(Boolean)
    .join("\n");

  return { subject: `Shop visit request — ${v.areaName} (${v.reference})`, html, text };
}

export type CampaignEnquiryFacts = {
  /** The package they chose, already resolved to its real name. */
  packageName: string;
  packageDates: string;
  packageDuration: string;
  partyDate: string;
  name: string;
  email: string;
  phone: string;
  travellers: string;
  notes?: string;
  pageUrl: string;
};

/**
 * The campaign enquiry, as it reaches the team.
 *
 * Two things are stated in the body rather than left to be inferred, because
 * both have already caused trouble elsewhere on this site: that an enquiry is
 * not a booking, and that nothing about the villa has been promised. Whoever
 * picks this up is quoting from scratch — there is no price on the page.
 */
export function campaignEnquiryEmail(f: CampaignEnquiryFacts) {
  const row = (label: string, value: string) =>
    `<tr><td style="padding:6px 0;color:#6b7d70;font-family:Arial,sans-serif;font-size:13px;">${escapeHtml(
      label
    )}</td><td style="padding:6px 0;text-align:right;"><strong>${escapeHtml(value)}</strong></td></tr>`;

  const html = baseLayout({
    preheader: `Campaign enquiry — ${f.packageName}, ${f.travellers}.`,
    bodyHtml: `
      <p style="margin:0 0 16px;"><strong>A campaign enquiry from the Egypt Eye Got You page.</strong> Nothing is booked and no price has been shown — this needs a quote and a confirmation of availability.</p>
      <table role="presentation" style="width:100%;border-collapse:collapse;margin:0 0 20px;">
        ${row("Package", f.packageName)}
        ${row("Duration", f.packageDuration)}
        ${row("Dates", f.packageDates)}
        ${row("Villa party", f.partyDate)}
        ${row("Travellers", f.travellers)}
        ${row("Name", f.name)}
        ${row("Email", f.email)}
        ${row("WhatsApp", f.phone)}
      </table>
      ${
        f.notes
          ? `<p style="margin:0 0 8px;font-family:Arial,sans-serif;font-size:13px;letter-spacing:2px;text-transform:uppercase;color:#6b7d70;">Their request</p><p style="margin:0 0 16px;">${escapeHtml(
              f.notes
            )}</p>`
          : ""
      }
      <p style="margin:0;color:#6b7d70;font-family:Arial,sans-serif;font-size:12px;line-height:1.6;">The page shows no venue, no start time and no price. Do not confirm any of those until they are agreed internally.</p>
      ${ctaButton("Open the campaign page", f.pageUrl)}
    `,
    footerHtml: `Egypt Eye Travel and Tours — campaign enquiry, ${escapeHtml(f.packageName)}.`,
  });

  const text = [
    "A campaign enquiry from the Egypt Eye Got You page.",
    "Nothing is booked and no price has been shown.",
    "",
    `Package: ${f.packageName}`,
    `Duration: ${f.packageDuration}`,
    `Dates: ${f.packageDates}`,
    `Villa party: ${f.partyDate}`,
    `Travellers: ${f.travellers}`,
    `Name: ${f.name}`,
    `Email: ${f.email}`,
    `WhatsApp: ${f.phone}`,
    f.notes ? `\nTheir request: ${f.notes}` : "",
    "",
    "The page shows no venue, no start time and no price.",
    f.pageUrl,
  ]
    .filter(Boolean)
    .join("\n");

  return { subject: `Campaign enquiry — ${f.packageName} (${f.packageDates})`, html, text };
}

export type EclipsePreorderFacts = {
  packageName: string;
  priceNote: string;
  quantity: number;
  name: string;
  email: string;
  phone: string;
  arrivalDate: string;
  airportLabel: string;
  flightNumber?: string;
  notes?: string;
  pageUrl: string;
};

/**
 * The staff email for an ECLIPSE READY 2027 pre-order.
 *
 * It says plainly that nothing is paid or confirmed. A pre-order is a request
 * for availability and an airport delivery arrangement, and the team has to
 * confirm both before the customer is told anything is settled.
 */
export function eclipsePreorderEmail(f: EclipsePreorderFacts) {
  const row = (label: string, value: string) =>
    `<tr><td style="padding:6px 0;color:#6b7d70;font-family:Arial,sans-serif;font-size:13px;">${escapeHtml(
      label
    )}</td><td style="padding:6px 0;text-align:right;"><strong>${escapeHtml(value)}</strong></td></tr>`;

  const html = baseLayout({
    preheader: `Eclipse pre-order: ${f.packageName}, quantity ${f.quantity}.`,
    bodyHtml: `
      <p style="margin:0 0 16px;"><strong>A new ECLIPSE READY 2027 pre-order.</strong> Nothing is paid or confirmed. Confirm availability and the airport delivery arrangement with the customer before telling them anything is settled.</p>
      <table role="presentation" style="width:100%;border-collapse:collapse;margin:0 0 20px;">
        ${row("Product", f.packageName)}
        ${row("Quantity", String(f.quantity))}
        ${row("Price", f.priceNote)}
        ${row("Arrival date in Egypt", f.arrivalDate)}
        ${row("Arrival airport", f.airportLabel)}
        ${row("Flight number", f.flightNumber || "Not given")}
        ${row("Name", f.name)}
        ${row("Email", f.email)}
        ${row("WhatsApp / phone", f.phone)}
      </table>
      ${
        f.notes
          ? `<p style="margin:0 0 8px;font-family:Arial,sans-serif;font-size:13px;letter-spacing:2px;text-transform:uppercase;color:#6b7d70;">Their note</p><p style="margin:0 0 16px;">${escapeHtml(
              f.notes
            )}</p>`
          : ""
      }
      ${ctaButton("Open the eclipse page", f.pageUrl)}
    `,
    footerHtml: `Egypt Eye Travel and Tours — ECLIPSE READY 2027 pre-order.`,
  });

  const text = [
    "A new ECLIPSE READY 2027 pre-order.",
    "Nothing is paid or confirmed. Confirm availability and the airport delivery arrangement with the customer before telling them anything is settled.",
    "",
    `Product: ${f.packageName}`,
    `Quantity: ${f.quantity}`,
    `Price: ${f.priceNote}`,
    `Arrival date in Egypt: ${f.arrivalDate}`,
    `Arrival airport: ${f.airportLabel}`,
    `Flight number: ${f.flightNumber || "Not given"}`,
    `Name: ${f.name}`,
    `Email: ${f.email}`,
    `WhatsApp / phone: ${f.phone}`,
    f.notes ? `\nTheir note: ${f.notes}` : "",
    "",
    f.pageUrl,
  ]
    .filter(Boolean)
    .join("\n");

  return {
    subject: `Eclipse pre-order — ${f.packageName} x${f.quantity} (arrival ${f.arrivalDate})`,
    html,
    text,
  };
}
