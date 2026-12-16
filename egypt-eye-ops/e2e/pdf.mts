// End-to-end test for the booking PDFs (Phase 11): the real app, the real database, real downloads.
// Needs the throwaway logins from README "Testing" and `pdftotext` (poppler-utils) on the PATH.
//
// It makes its own booking (unique names) and never needs a reset, so it can be re-run.
//
//   BASE_URL=http://localhost:3100 npx tsx e2e/pdf.mts
//
// The point of the customer PDF is what is NOT in it, so the booking is stuffed with "secret" strings (notes,
// operations notes, day notes, instructions, driver and guide names, supplier names and phones, the price, the
// deposit, the itinerary link, the customer's phone). The customer PDF must show none of them; the internal
// sheet must show the working ones and still no money.

import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { chromium, type Page } from "playwright-core";

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const PASS = process.env.E2E_PASSWORD ?? "E2e-Test-Pass-7731";
const RES = "e2e-res@example.invalid";
const OPS = "e2e-ops@example.invalid";
const ADMIN = "e2e-admin@example.invalid";
const MKT = "e2e-mkt@example.invalid";
const INSP = "e2e-insp@example.invalid";
const PHOTO = "e2e-photo@example.invalid";
mkdirSync("e2e/output", { recursive: true });

const env = Object.fromEntries(
  readFileSync(process.env.E2E_ENV_FILE ?? ".env.local", "utf8").split("\n").filter((l) => l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
);

let passed = 0;
const failures: string[] = [];
async function step(name: string, fn: () => Promise<void>) {
  try {
    await Promise.race([fn(), new Promise((_, rej) => setTimeout(() => rej(new Error("step timed out after 90s")), 90_000))]);
    passed += 1;
    console.log(`  ok   ${name}`);
  } catch (e) {
    failures.push(name);
    console.log(`  FAIL ${name}\n       ${(e as Error).message.split("\n")[0]}`);
  }
}
function expect(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg);
}
async function bodyText(page: Page) {
  return ((await page.evaluate("document.body.innerText")) as string).replace(/\s+/g, " ");
}
async function settle(page: Page, click: () => Promise<void>) {
  await Promise.all([page.waitForResponse((r) => r.request().method() === "POST"), click()]);
  await page.waitForTimeout(2200);
  await page.waitForLoadState("networkidle");
}
async function signIn(page: Page, email: string) {
  await page.context().clearCookies();
  await page.goto(`${BASE}/login`);
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', PASS);
  await settle(page, () => page.click('button[type="submit"]'));
}
async function dbAs(email: string) {
  const c = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email, password: PASS });
  if (error) throw new Error(`login ${email}: ${error.message}`);
  return c;
}

const RUN = Date.now().toString(36).toUpperCase();
// A phone number is how intake recognises a returning customer, so each run uses a new one.
const PH = String(Math.floor(Math.random() * 9_000_000) + 1_000_000);
const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

// Things that must never reach a customer.
const S = {
  note: `SECRETNOTE${RUN}`,
  opsNote: `SECRETOPS${RUN}`,
  dayNote: `SECRETDAYNOTE${RUN}`,
  driver: `SECRETDRIVER${RUN}`,
  guide: `SECRETGUIDE${RUN}`,
  assigned: `SECRETASSIGNED${RUN}`,
  instr: `SECRETINSTRUCTION${RUN}`,
  supplier: `SECRETSUPPLIER${RUN}`,
  supplierPhone: "+20 100 765 4321",
  link: `https://example.invalid/secret-${RUN}`,
  customerPhone: `+20 122 ${PH.slice(0, 3)} ${PH.slice(3)}`,
  special: `SECRETSPECIAL${RUN}`,
};
// Money, as the page would print it (total 612.34, deposit 200.00) and as raw cents.
const MONEY = ["612.34", "612,34", "200.00", "61234", "20000", "412.34"];

const NAME = `Sarah محمد علي Miller ${RUN}`;
const PLAN = `Plan for the pyramids day ${RUN}`;
const PLACE = `Giza ${RUN}`;
const ACT = `Pyramids visit ${RUN}`;
const ACT_DESC = `Walk around the plateau ${RUN}`;
const ACT_CANCELLED = `CANCELLEDACTIVITY${RUN}`;

function pdfText(bytes: Buffer): string {
  const f = `e2e/output/pdf-${Date.now()}-${Math.random().toString(36).slice(2)}.pdf`;
  writeFileSync(f, bytes);
  return execFileSync("pdftotext", ["-layout", f, "-"], { encoding: "utf8" });
}
async function download(page: Page, path: string) {
  const r = await page.context().request.get(`${BASE}${path}`, { maxRedirects: 0 });
  return { status: r.status(), type: r.headers()["content-type"] ?? "", cache: r.headers()["cache-control"] ?? "", disp: r.headers()["content-disposition"] ?? "", body: Buffer.from(await r.body()) };
}

const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--no-sandbox"] });
let ref = "";
let bookingId = "";
let supplierId = "";
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  ctx.setDefaultTimeout(15000);
  const page = await ctx.newPage();

  console.log("Set-up: a confirmed two-day booking full of internal detail");
  await step("Reservations creates a booking; Operations fills in the working detail", async () => {
    const res = await dbAs(RES);
    const { data, error } = await res.rpc("ee_intake", {
      p: {
        name: NAME,
        phone: S.customerPhone,
        platform: "WhatsApp",
        pax: 3,
        booking: { service_type: `Giza tour ${RUN}`, total_cents: 61234, deposit_cents: 20000, start: today, end: addDays(today, 1), notes: S.note, itinerary_url: S.link },
      },
    });
    expect(!error, `intake failed: ${error?.message}`);
    ref = (data as { booking_ref: string }).booking_ref;
    const c = await res.from("ee_bookings").update({ status: "confirmed" }).eq("ref", ref).select("id");
    expect(!c.error && c.data?.length === 1, `confirm failed: ${c.error?.message}`);
    bookingId = c.data![0].id as string;
    const sp = await res.from("ee_clients").update({ special_requests: S.special }).eq("phone", S.customerPhone).select("id");
    // Reservations may not be allowed to edit the profile directly; that is fine, the special request is optional.
    void sp;

    const ops = await dbAs(OPS);
    const o = await ops.from("ee_bookings").update({ ops_notes: S.opsNote }).eq("ref", ref).select("id");
    expect(!o.error && o.data?.length === 1, `ops notes failed: ${o.error?.message}`);
    const sup = await ops.from("ee_suppliers").insert({ name: S.supplier, kind: "guide", phone: S.supplierPhone }).select("id").single();
    expect(!sup.error, `supplier failed: ${sup.error?.message}`);
    supplierId = sup.data!.id as string;
    const days = await ops.from("ee_booking_days").select("id, service_date").eq("booking_id", bookingId).order("service_date");
    expect(days.data?.length === 2, `expected 2 days, got ${days.data?.length}`);
    const d1 = days.data![0].id as string;
    const u = await ops
      .from("ee_booking_days")
      .update({ location: PLACE, itinerary: PLAN, pickup_time: "08:30", pickup_location: `Hotel lobby ${RUN}`, notes: S.dayNote, driver: S.driver, guide: S.guide, assigned_to: S.assigned })
      .eq("id", d1)
      .select("id");
    expect(!u.error && u.data?.length === 1, `day update failed: ${u.error?.message}`);
    const ins = await ops.from("ee_day_items").insert([
      { day_id: d1, booking_id: bookingId, title: ACT, start_time: "09:00", location: PLACE, description: ACT_DESC, instructions: S.instr, guide_id: sup.data!.id, sort_order: 2, status: "planned" },
      { day_id: d1, booking_id: bookingId, title: `Breakfast ${RUN}`, start_time: "08:45", sort_order: 1, status: "planned" },
      { day_id: d1, booking_id: bookingId, title: ACT_CANCELLED, start_time: "11:00", status: "cancelled", sort_order: 3 },
    ]);
    expect(!ins.error, `activities failed: ${ins.error?.message}`);
  });

  console.log("Customer itinerary");
  let customerText = "";
  await signIn(page, RES);
  await step("Reservations opens the booking and sees both download links", async () => {
    await page.goto(`${BASE}/bookings/${ref}`);
    expect((await page.locator('[data-testid="pdf-customer"]').count()) === 1, "no customer link");
    expect((await page.locator('[data-testid="pdf-internal"]').count()) === 1, "no internal link");
    const href = await page.locator('[data-testid="pdf-customer"]').getAttribute("href");
    expect(href === `/bookings/${ref}/pdf/customer`, `href ${href}`);
  });
  await step("the customer PDF downloads as a real PDF, not cached", async () => {
    const r = await download(page, `/bookings/${ref}/pdf/customer`);
    expect(r.status === 200, `status ${r.status}`);
    expect(r.type.startsWith("application/pdf"), `type ${r.type}`);
    expect(r.body.subarray(0, 5).toString() === "%PDF-", "not a PDF");
    expect(r.cache.includes("no-store"), `cache ${r.cache}`);
    expect(r.disp.includes(`${ref}-itinerary.pdf`), `name ${r.disp}`);
    customerText = pdfText(r.body);
  });
  await step("it holds the trip: reference, guest (including the Arabic name), days, pickup and activities in time order", async () => {
    const t = customerText.replace(/\s+/g, " ");
    expect(t.includes(ref), "no reference");
    expect(t.includes("Your itinerary"), "no title");
    expect(t.includes(`Giza tour ${RUN}`), "no service");
    expect(t.includes("Sarah") && t.includes("Miller") && t.includes(RUN), "guest name missing");
    expect(/[؀-ۿ]/.test(customerText), "the Arabic part of the name did not print");
    expect(t.includes("Day 1") && t.includes("Day 2"), "days missing");
    expect(t.includes(PLAN) && t.includes(PLACE), "plan or place missing");
    expect(t.includes("08:30") && t.includes(`Hotel lobby ${RUN}`), "pickup missing");
    expect(t.includes(ACT) && t.includes(ACT_DESC), "activity missing");
    const a = t.indexOf(`Breakfast ${RUN}`);
    const b = t.indexOf(ACT);
    expect(a > 0 && b > a, "activities are not in time order");
  });
  await step("it holds NONE of the internal detail, no money, no supplier, no staff, no phone", async () => {
    const t = customerText;
    for (const [k, v] of Object.entries(S)) expect(!t.includes(v), `customer PDF leaks ${k}: ${v}`);
    for (const m of MONEY) expect(!t.includes(m), `customer PDF shows an amount: ${m}`);
    expect(!/\$|USD|deposit|balance|profit|cost|price/i.test(t.replaceAll(RUN, "")), "customer PDF mentions money words");
    expect(!t.includes(ACT_CANCELLED), "a cancelled activity is on the customer PDF");
    expect(!/internal|staff only|operations/i.test(t.replaceAll(RUN, "")), "customer PDF carries an internal label");
    expect(!t.includes("E2E Res") && !t.includes("E2E Ops") && !t.includes("E2E Admin"), "a staff name is on the customer PDF");
  });

  console.log("Internal Operations sheet");
  let sheetText = "";
  await step("the internal sheet downloads for Reservations", async () => {
    const r = await download(page, `/bookings/${ref}/pdf/internal`);
    expect(r.status === 200 && r.type.startsWith("application/pdf") && r.body.subarray(0, 5).toString() === "%PDF-", `status ${r.status} type ${r.type}`);
    expect(r.disp.includes(`${ref}-operations-sheet.pdf`), `name ${r.disp}`);
    sheetText = pdfText(r.body);
  });
  await step("it holds the working detail", async () => {
    const t = sheetText.replace(/\s+/g, " ");
    expect(t.toUpperCase().includes("INTERNAL"), "no internal banner");
    for (const k of ["note", "opsNote", "dayNote", "driver", "guide", "assigned", "instr", "supplier", "supplierPhone", "customerPhone"] as const) expect(t.includes(S[k]), `internal sheet is missing ${k}: ${S[k]}`);
    expect(t.includes(ACT_CANCELLED), "the cancelled activity should still show to staff");
    expect(t.includes(ref) && t.includes("Sarah"), "no reference or customer");
  });
  await step("it holds no money at all", async () => {
    for (const m of MONEY) expect(!sheetText.includes(m), `the sheet shows an amount: ${m}`);
    expect(!/\$|USD|profit/i.test(sheetText.replaceAll(RUN, "")), "the sheet mentions money");
  });

  console.log("Who may download what");
  await step("Operations and Admin can open the customer itinerary", async () => {
    for (const who of [OPS, ADMIN]) {
      await signIn(page, who);
      const r = await download(page, `/bookings/${ref}/pdf/customer`);
      expect(r.status === 200 && r.body.subarray(0, 5).toString() === "%PDF-", `${who}: status ${r.status}`);
    }
  });
  await step("Inspector may read the internal sheet but is refused the customer itinerary, and has no link for it", async () => {
    await signIn(page, INSP);
    const i = await download(page, `/bookings/${ref}/pdf/internal`);
    expect(i.status === 200, `internal status ${i.status}`);
    const c = await download(page, `/bookings/${ref}/pdf/customer`);
    expect(c.status === 403, `customer status ${c.status}`);
    expect(!c.body.subarray(0, 5).toString().startsWith("%PDF"), "a PDF came back");
    await page.goto(`${BASE}/bookings/${ref}`);
    expect((await page.locator('[data-testid="pdf-customer"]').count()) === 0, "inspector sees the customer link");
    expect((await page.locator('[data-testid="pdf-internal"]').count()) === 1, "inspector misses the internal link");
  });
  await step("Marketing and the Photo Editor get nothing, whatever the address", async () => {
    for (const who of [MKT, PHOTO]) {
      await signIn(page, who);
      for (const kind of ["customer", "internal"]) {
        const r = await download(page, `/bookings/${ref}/pdf/${kind}`);
        expect(r.status === 403, `${who} ${kind}: status ${r.status}`);
        expect(!r.body.subarray(0, 5).toString().startsWith("%PDF"), `${who} ${kind}: a PDF came back`);
      }
    }
  });
  await step("someone not signed in is turned away", async () => {
    await page.context().clearCookies();
    const r = await page.context().request.get(`${BASE}/bookings/${ref}/pdf/customer`, { maxRedirects: 0 });
    expect(r.status() !== 200, `status ${r.status()}`);
    expect(!Buffer.from(await r.body()).subarray(0, 5).toString().startsWith("%PDF"), "a PDF came back without a login");
  });
  await step("an unknown document or booking is a plain 404", async () => {
    await signIn(page, RES);
    expect((await download(page, `/bookings/${ref}/pdf/other`)).status === 404, "unknown kind");
    expect((await download(page, `/bookings/EE-9999999/pdf/customer`)).status === 404, "unknown booking");
  });
  await step("the database itself refuses the customer itinerary to Marketing", async () => {
    const m = await dbAs(MKT);
    const r = await m.rpc("ee_customer_itinerary", { p_booking: bookingId });
    expect(!!r.error && !r.data, "marketing got the itinerary from the database");
  });

  console.log("A cancelled booking");
  await step("a cancelled booking has no customer link and no customer PDF, but the sheet says it is cancelled", async () => {
    await signIn(page, RES);
    const c = await (await dbAs(RES)).from("ee_bookings").update({ status: "cancelled", cancellation_reason: `E2E cancel ${RUN}` }).eq("ref", ref).select("id");
    expect(!c.error && c.data?.length === 1, `cancel failed: ${c.error?.message}`);
    await page.goto(`${BASE}/bookings/${ref}`);
    expect((await page.locator('[data-testid="pdf-customer"]').count()) === 0, "customer link on a cancelled booking");
    const r = await download(page, `/bookings/${ref}/pdf/customer`);
    expect(r.status === 409, `status ${r.status}`);
    const s = await download(page, `/bookings/${ref}/pdf/internal`);
    expect(s.status === 200, `sheet status ${s.status}`);
    expect(pdfText(s.body).toUpperCase().includes("CANCELLED"), "the sheet does not say cancelled");
  });

  console.log("Phone");
  await step("on a phone-sized screen the links stay on screen and the page does not scroll sideways", async () => {
    await signIn(page, OPS);
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto(`${BASE}/bookings/${ref}`);
    const over = (await page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")) as number;
    expect(over <= 1, `page overflows by ${over}px`);
    const box = await page.locator('[data-testid="pdf-internal"]').boundingBox();
    expect(box && box.x >= 0 && box.x + box.width <= 391, `link off screen: ${JSON.stringify(box)}`);
    expect((await bodyText(page)).length > 100, "page is empty");
  });
} finally {
  // Tidy up what can be tidied without a reset: archive the supplier so it does not clutter the real directory.
  if (supplierId) {
    try {
      await (await dbAs(OPS)).from("ee_suppliers").update({ active: false }).eq("id", supplierId);
    } catch {
      /* best effort */
    }
  }
  await browser.close();
}
console.log(`\n${passed} passed, ${failures.length} failed${failures.length ? `: ${failures.join("; ")}` : ""}`);
console.log("DONE");
process.exit(failures.length ? 1 : 0);
