// End-to-end test for the Central Customer Database: a real browser against the
// running app and the real database. Needs the throwaway logins from README
// "Testing" (e2e-admin@, e2e-res@, e2e-ops@, e2e-mkt@ example.invalid).
// Everything it creates is named "E2E Cust ..." or "E2E Lead ...".
//
//   BASE_URL=http://localhost:3100 npx tsx e2e/customers.mts

import { mkdirSync, readFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { inflateRawSync } from "node:zlib";
import { createClient } from "@supabase/supabase-js";
import { chromium, request as pwRequest, type Page } from "playwright-core";

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const PASS = process.env.E2E_PASSWORD ?? "E2e-Test-Pass-7731";
const ADMIN = "e2e-admin@example.invalid";
const RES = "e2e-res@example.invalid";
const OPS = "e2e-ops@example.invalid";
const MKT = "e2e-mkt@example.invalid";
const OUT = "e2e/output";
mkdirSync(OUT, { recursive: true });

const env = Object.fromEntries(
  readFileSync(".env.local", "utf8")
    .split("\n")
    .filter((l) => l.includes("="))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
);

let passed = 0;
const failures: string[] = [];
async function step(name: string, fn: () => Promise<void>) {
  try {
    await fn();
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
async function text(page: Page) {
  return ((await page.locator("body").textContent()) ?? "").replace(/\s+/g, " ");
}
async function waitFor(page: Page, needle: string) {
  await page.waitForFunction((n) => (document.body.textContent ?? "").replace(/\s+/g, " ").includes(n), needle, { timeout: 8000 }).catch(() => {});
}
async function clickAndSettle(page: Page, selector: string) {
  await Promise.all([page.waitForResponse((r) => r.request().method() === "POST"), page.click(selector)]);
  await page.waitForTimeout(700);
  await page.waitForLoadState("networkidle");
}
async function signIn(page: Page, email: string, password: string) {
  await page.goto(`${BASE}/login`);
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', password);
  await clickAndSettle(page, 'button[type="submit"]');
}
const openAll = (page: Page) => page.evaluate(() => document.querySelectorAll("details").forEach((d) => (d.open = true)));
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });
const later = addDays(today, 40);

/** The short add form. Returns the id when it landed on a profile, or null when it stopped to show matches. */
async function addCustomer(page: Page, f: { name: string; phone?: string; email?: string; instagram?: string; country?: string; source?: string; notes?: string }, force = false) {
  await page.goto(`${BASE}/customers/new`);
  await page.fill('input[name="name"]', f.name);
  if (f.phone) await page.fill('input[name="phone"]', f.phone);
  if (f.email) await page.fill('input[name="email"]', f.email);
  if (f.instagram) await page.fill('input[name="instagram"]', f.instagram);
  if (f.country) await page.fill('input[name="country"]', f.country);
  if (f.source) await page.fill('input[name="source"]', f.source);
  if (f.notes) await page.fill('textarea[name="notes"]', f.notes);
  if (force) {
    // First submit shows the matches; the "different person" button then forces it.
    await Promise.all([page.waitForResponse((r) => r.request().method() === "POST"), page.click('form:has(input[name="name"]) button[type="submit"]')]);
    await page.waitForSelector("text=Different person");
    await Promise.all([page.waitForURL(/\/customers\/[0-9a-f-]{36}/), page.click("text=Different person")]);
  } else {
    await Promise.all([page.waitForResponse((r) => r.request().method() === "POST"), page.click('form:has(input[name="name"]) button[type="submit"]')]);
    await page.waitForTimeout(900);
    await page.waitForLoadState("networkidle");
  }
  const m = /\/customers\/([0-9a-f-]{36})/.exec(page.url());
  return m ? m[1] : null;
}
async function listHas(page: Page, query: string, needle: string) {
  await page.goto(`${BASE}/customers?${query}`);
  await page.waitForLoadState("networkidle");
  // What a person can see: not the page's own data, which also echoes the search.
  const seen = ((await page.locator("body").innerText()) ?? "").replace(/\s+/g, " ");
  return seen.includes(needle);
}
/** Reads a stored zip entry set from an xlsx (stored or deflated). */
function unzip(buf: Buffer): Record<string, string> {
  const out: Record<string, string> = {};
  let i = 0;
  while (i + 30 < buf.length && buf.readUInt32LE(i) === 0x04034b50) {
    const method = buf.readUInt16LE(i + 8);
    const csize = buf.readUInt32LE(i + 18);
    const nlen = buf.readUInt16LE(i + 26);
    const elen = buf.readUInt16LE(i + 28);
    const name = buf.toString("utf8", i + 30, i + 30 + nlen);
    const data = buf.subarray(i + 30 + nlen + elen, i + 30 + nlen + elen + csize);
    out[name] = (method === 0 ? data : inflateRawSync(data)).toString("utf8");
    i += 30 + nlen + elen + csize;
  }
  return out;
}

/** A database connection as a given person: used to try things the screens never offer. */
async function dbAs(email: string) {
  const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { error } = await db.auth.signInWithPassword({ email, password: PASS });
  if (error) throw new Error(`test login failed for ${email}: ${error.message}`);
  return db;
}

const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--no-sandbox"] });
let alpha = "";
let twin = "";
let gamma = "";
let injected = "";

try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  ctx.setDefaultTimeout(15000);
  const page = await ctx.newPage();

  console.log("Adding customers (short form)");
  await step("admin signs in; the Customers list starts empty with an Add button", async () => {
    await signIn(page, ADMIN, PASS);
    await page.goto(`${BASE}/customers`);
    const t = await text(page);
    expect(t.includes("No customers yet"), "no empty message");
    expect((await page.locator('a:visible:has-text("Add customer")').count()) > 0, "no Add customer button");
    await page.screenshot({ path: `${OUT}/customers-empty.png` });
  });
  await step("a customer needs a name; nothing else is required", async () => {
    await page.goto(`${BASE}/customers/new`);
    await page.evaluate(() => document.querySelector('input[name="name"]')?.removeAttribute("required"));
    await Promise.all([page.waitForResponse((r) => r.request().method() === "POST"), page.click('form:has(input[name="name"]) button[type="submit"]')]);
    await waitFor(page, "name is required");
    expect((await text(page)).includes("name is required"), "no refusal shown");
    // The same short form with only a name works.
    const id = await addCustomer(page, { name: "E2E Cust Nameonly" });
    expect(id, "a name on its own was not accepted");
  });
  await step("add Alpha with the details we have", async () => {
    alpha = (await addCustomer(page, { name: "E2E Cust Alpha", phone: "+66 81 111 2222", email: "alpha.e2e@example.invalid", instagram: "@e2e_alpha", country: "France", source: "Instagram", notes: "Wants sunrise at the pyramids" }))!;
    expect(alpha, "did not land on the new profile");
    const t = await text(page);
    expect(t.includes("Customer added"), "no success message");
    expect(t.includes("E2E Cust Alpha") && t.includes("Wants sunrise"), "profile missing details");
    await page.screenshot({ path: `${OUT}/customer-profile.png`, fullPage: true });
  });

  console.log("Duplicate prevention");
  await step("same phone written differently, different name: the existing profile is offered, nothing is created", async () => {
    const id = await addCustomer(page, { name: "E2E Cust Beta", phone: "081-111-2222" });
    expect(id === null, "a duplicate was created");
    const t = await text(page);
    expect(t.includes("E2E Cust Alpha") && t.includes("Same phone"), `matches not shown: ${t.slice(0, 200)}`);
    expect((await page.locator('a:has-text("Open profile")').count()) > 0, "no way to open the right profile");
    expect(!(await listHas(page, "q=E2E%20Cust%20Beta", "E2E Cust Beta")), "Beta exists");
  });
  await step("same Instagram with different capitals and no phone is caught", async () => {
    const id = await addCustomer(page, { name: "E2E Cust Gamma", instagram: "https://instagram.com/E2E_ALPHA/" });
    expect(id === null, "a duplicate was created");
    expect((await text(page)).includes("Same Instagram"), "Instagram match not explained");
  });
  await step("same email in capitals is caught", async () => {
    const id = await addCustomer(page, { name: "E2E Cust Gamma", email: "ALPHA.E2E@example.invalid" });
    expect(id === null, "a duplicate was created");
    expect((await text(page)).includes("Same email"), "email match not explained");
  });
  await step("the same NAME alone is never treated as the same person", async () => {
    twin = (await addCustomer(page, { name: "E2E Cust Alpha", phone: "+66 99 888 7777" }))!;
    expect(twin && twin !== alpha, "same name was blocked or merged");
    await page.goto(`${BASE}/customers?q=E2E%20Cust%20Alpha`);
    expect((await page.locator('table a:visible:has-text("E2E Cust Alpha")').count()) === 2, "expected two separate Alpha profiles");
  });
  await step("\"Different person\" lets a shared family phone through, as a separate profile", async () => {
    gamma = (await addCustomer(page, { name: "E2E Cust Gamma", phone: "+66 81 111 2222", country: "Germany", source: "Website" }, true))!;
    expect(gamma && gamma !== alpha, "not created as a new profile");
  });
  await step("the profile page warns when saved details also belong to someone else", async () => {
    await page.goto(`${BASE}/customers/${gamma}`);
    await openAll(page);
    await page.fill('input[name="other_socials"]', "TikTok @e2e_gamma");
    await clickAndSettle(page, 'button:has-text("Save profile")');
    expect((await text(page)).includes("Heads up"), "no duplicate warning on save");
    expect((await text(page)).includes("E2E Cust Alpha"), "warning does not name the other profile");
  });

  console.log("Growing a profile");
  await step("progressive update: add details later, no new record appears", async () => {
    await page.goto(`${BASE}/customers/${alpha}`);
    await openAll(page);
    await page.fill('input[name="nationality"]', "French");
    await page.fill('input[name="language"]', "French");
    await page.fill('input[name="travelers"]', "4");
    await page.fill('input[name="destinations"]', "Cairo, Luxor");
    await page.fill('textarea[name="special_requests"]', "Vegetarian meals");
    await clickAndSettle(page, 'button:has-text("Save profile")');
    expect((await text(page)).includes("Saved"), "no confirmation");
    expect((await page.inputValue('input[name="nationality"]').catch(() => "")) === "French" || (await text(page)).includes("French"), "nationality not saved");
    expect(await listHas(page, "q=E2E%20Cust%20Alpha&country=French", "E2E Cust Alpha"), "nationality filter does not find them");
  });
  await step("an uncertain detail can be marked as not confirmed, and the mark is kept", async () => {
    await page.goto(`${BASE}/customers/${alpha}`);
    await openAll(page);
    await page.check('input[name="unverified"][value="email"]');
    await clickAndSettle(page, 'button:has-text("Save profile")');
    await openAll(page);
    expect(await page.isChecked('input[name="unverified"][value="email"]'), "the not-confirmed mark was lost");
  });
  await step("a note is added with a kind, a name and a time, and cannot be edited", async () => {
    await page.goto(`${BASE}/customers/${alpha}`);
    await page.selectOption('select[name="category"]', "preference");
    await page.fill('textarea[name="body"]', "Prefers a female photographer");
    await clickAndSettle(page, 'button:has-text("Add note")');
    const t = await text(page);
    expect(t.includes("Note added"), "no confirmation");
    expect(t.includes("Prefers a female photographer") && t.includes("E2E Admin"), "note or author missing from the timeline");
    expect((await page.locator('textarea:has-text("Prefers a female photographer")').count()) === 0, "a note appears editable");
  });
  await step("the timeline shows who changed what, and when", async () => {
    await page.goto(`${BASE}/customers/${alpha}`);
    const t = await text(page);
    expect(t.includes("Activity"), "no Activity section");
    expect(/Nationality/i.test(t) && /Vegetarian meals|Special requests/i.test(t), "changes not listed");
    expect(t.includes("E2E Admin"), "who is missing");
    expect(/\b20\d\d\b/.test(t), "when is missing");
  });

  console.log("Bookings on the same profile");
  await step("a booking made from the profile belongs to that same customer, and the stage becomes Booked", async () => {
    await page.goto(`${BASE}/bookings/new?client=${alpha}`);
    await page.fill('input[name="start"]', later);
    await page.fill('input[name="end"]', later);
    await page.fill('input[name="service_type"]', "Photoshoot");
    await page.fill('input[name="guests"]', "4");
    await page.fill('input[name="total"]', "900");
    await page.fill('input[name="deposit"]', "200");
    await page.selectOption('select[name="status"]', "confirmed");
    await Promise.all([page.waitForURL(/\/bookings\/EE-\d+/), page.click('button:has-text("Create booking")')]);
    await page.goto(`${BASE}/customers/${alpha}`);
    const t = await text(page);
    expect(/Trips \(1\)/.test(t), "booking not listed on the profile");
    expect(t.includes("EE-"), "booking reference not shown");
    expect(t.includes("Booked"), "stage did not become Booked");
    expect(t.includes("$900") && t.includes("$700"), "finance totals missing for admin");
  });
  await step("the stage and booking filters find them; a customer who never booked is 'not converted'", async () => {
    expect(await listHas(page, "stage=booked", "E2E Cust Alpha"), "stage filter misses Alpha");
    expect(!(await listHas(page, "stage=booked", "E2E Cust Gamma")), "stage filter shows Gamma");
    expect(await listHas(page, "booked=yes", "E2E Cust Alpha"), "'has booked' misses Alpha");
    expect(!(await listHas(page, "booked=yes", "E2E Cust Gamma")), "'has booked' shows Gamma");
    expect(await listHas(page, "booked=no", "E2E Cust Gamma"), "'never booked' misses Gamma");
    expect(!(await listHas(page, "booked=no&q=%40e2e_alpha", "E2E Cust Alpha")), "'never booked' shows Alpha");
  });

  console.log("Search");
  await step("search by name, phone digits, email, @instagram, and filter by source and country", async () => {
    expect(await listHas(page, "q=Alpha", "E2E Cust Alpha"), "name");
    expect(await listHas(page, "q=81%20111%202222", "E2E Cust Alpha"), "phone with spaces");
    expect(await listHas(page, "q=0811112222", "E2E Cust Alpha"), "phone local format");
    expect(await listHas(page, "q=alpha.e2e%40example.invalid", "E2E Cust Alpha"), "email");
    expect(await listHas(page, "q=%40e2e_alpha", "E2E Cust Alpha"), "instagram");
    expect(!(await listHas(page, "q=%40e2e_alpha", "E2E Cust Gamma")), "instagram search shows Gamma");
    expect(await listHas(page, "source=Instagram", "E2E Cust Alpha"), "source filter");
    expect(!(await listHas(page, "source=Instagram", "E2E Cust Gamma")), "source filter shows Gamma");
    expect(await listHas(page, "country=germany", "E2E Cust Gamma"), "country filter");
    expect(!(await listHas(page, "country=germany", "E2E Cust Alpha")), "country filter shows Alpha");
    expect(await listHas(page, "q=zzz-nobody", "No customer matches"), "no empty-search message");
  });

  console.log("Follow-ups connect to the same profile");
  const resCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  resCtx.setDefaultTimeout(15000);
  const res = await resCtx.newPage();
  await step("a new follow-up with Alpha's phone offers Alpha's profile instead of creating another", async () => {
    await signIn(res, RES, PASS);
    await res.goto(`${BASE}/followups/new`);
    await res.fill('input[name="name"]', "E2E Lead Alpha");
    await res.fill('input[name="phone"]', "+66 81 111 2222");
    await res.selectOption('select[name="platform"]', "WhatsApp");
    await res.selectOption('select[name="next_preset"]', "3");
    await Promise.all([res.waitForResponse((r) => r.request().method() === "POST"), res.click('form:has(input[name="name"]) button[type="submit"]')]);
    await waitFor(res, "Add to");
    const t = await text(res);
    expect(t.includes("E2E Cust Alpha"), "existing customer not offered");
    expect(res.url().includes("/followups/new"), "the lead was saved before choosing a profile");
  });
  await step("choosing the profile connects the follow-up to it, and the profile shows the inquiry", async () => {
    await Promise.all([res.waitForURL(/\/followups\/[0-9a-f-]{36}/), res.click('li:has-text("E2E Cust Alpha") button:has-text("Add to")')]);
    expect((await text(res)).includes("E2E Cust Alpha"), "lead not linked to Alpha");
    await res.goto(`${BASE}/customers/${alpha}`);
    expect(/Inquiries \(1\)/.test(await text(res)), "inquiry not listed on the profile");
  });
  await step("a follow-up for a brand-new person creates their customer profile automatically", async () => {
    await res.goto(`${BASE}/followups/new`);
    await res.fill('input[name="name"]', "E2E Lead Delta");
    await res.fill('input[name="phone"]', "+44 7700 900123");
    await res.fill('input[name="instagram"]', "@e2e_delta");
    await res.selectOption('select[name="platform"]', "Instagram");
    await res.selectOption('select[name="next_preset"]', "3");
    await Promise.all([res.waitForURL(/\/followups\/[0-9a-f-]{36}/), res.click('form:has(input[name="name"]) button[type="submit"]')]);
    expect(await listHas(res, "q=%40e2e_delta", "E2E Lead Delta"), "no customer profile for the new lead");
  });

  console.log("Merging duplicates");
  await step("a booking on the twin, then Reservations merges the twin into Alpha", async () => {
    await page.goto(`${BASE}/bookings/new?client=${twin}`);
    await page.fill('input[name="start"]', addDays(later, 10));
    await page.fill('input[name="end"]', addDays(later, 10));
    await page.fill('input[name="service_type"]', "Photoshoot");
    await page.fill('input[name="guests"]', "2");
    await page.selectOption('select[name="status"]', "confirmed");
    await Promise.all([page.waitForURL(/\/bookings\/EE-\d+/), page.click('button:has-text("Create booking")')]);
    await res.goto(`${BASE}/customers/${alpha}/merge?with=${twin}`);
    const t = await text(res);
    expect(t.includes("Stays: E2E Cust Alpha") && t.includes("Folded in: E2E Cust Alpha"), "comparison not shown");
    await res.check('input[name="confirm"]');
    await Promise.all([res.waitForURL(new RegExp(`/customers/${alpha}`)), res.click('button:has-text("Merge profiles")')]);
    await waitFor(res, "Merged");
    const m = await text(res);
    expect(m.includes("Merged"), "no confirmation");
    expect(/Trips \(2\)/.test(m), "the twin's booking did not move to Alpha");
    expect(/Merged|merged/.test(m) && m.includes("Activity"), "merge not in the timeline");
  });
  await step("the merged profile is hidden from the list but its page points to the kept one", async () => {
    expect(!(await listHas(res, "q=99%20888%207777", "E2E Cust Alpha")) || (await text(res)).includes("No customer matches"), "the merged profile is still listed");
    await res.goto(`${BASE}/customers/${twin}`);
    const t = await text(res);
    expect(/merged/i.test(t), "merged profile page does not say so");
    expect((await res.locator(`a[href="/customers/${alpha}"]`).count()) > 0, "no pointer to the kept profile");
  });
  await step("Alpha now has the twin's contact detail in the profile (nothing lost)", async () => {
    await res.goto(`${BASE}/customers/${alpha}`);
    const t = await text(res);
    expect(t.includes("99 888 7777") || t.includes("998887777"), "twin's phone lost in the merge");
  });

  console.log("Roles: Marketing");
  const mktCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  mktCtx.setDefaultTimeout(15000);
  const mkt = await mktCtx.newPage();
  await step("marketing signs in to Customers only: no bookings, register, money or dashboard", async () => {
    await signIn(mkt, MKT, PASS);
    expect(mkt.url().includes("/home") || mkt.url().includes("/customers"), `marketing landed somewhere unexpected: ${mkt.url()}`);
    await mkt.goto(`${BASE}/customers`);
    const nav = (await mkt.locator("header, nav").allTextContents()).join(" ");
    expect(nav.includes("Customers"), "no Customers in the menu");
    expect(!/Bookings|Register|Follow-ups|Team/.test(nav), `menu offers too much: ${nav.replace(/\s+/g, " ")}`);
    for (const path of ["/bookings", "/register", "/ops", "/followups", "/team", "/customers/new"]) {
      await mkt.goto(`${BASE}${path}`);
      expect(!mkt.url().endsWith(path), `${path} opened for marketing`);
    }
  });
  await step("marketing sees a profile and its trip list without prices or booking pages, and can search customers", async () => {
    await mkt.goto(`${BASE}/customers/${alpha}`);
    const t = await text(mkt);
    const seen = await mkt.locator("body").innerText();
    expect(t.includes("E2E Cust Alpha"), "profile not shown");
    expect(!seen.includes("$"), "marketing sees money");
    expect(/Trips \(2\)/.test(t) && t.includes("EE-"), "marketing cannot see what trips the customer has had");
    expect((await mkt.locator('a[href^="/bookings/"]').count()) === 0, "marketing is linked into the booking pages");
    expect(await listHas(mkt, "q=%40e2e_alpha", "E2E Cust Alpha"), "marketing cannot search");
    expect((await mkt.locator('a:has-text("Add customer")').count()) === 0, "marketing is offered Add customer");
    expect((await mkt.locator('a:has-text("Export"), a:has-text("Excel"), a:has-text("CSV")').count()) === 0, "marketing is offered the download");
  });
  await step("marketing can fill what's empty and add a note; filled boxes are locked", async () => {
    await mkt.goto(`${BASE}/customers/${gamma}`);
    await openAll(mkt);
    expect(await mkt.isDisabled('input[name="phone"]'), "a filled phone box is editable");
    expect(await mkt.isDisabled('input[name="name"]'), "the name box is editable");
    await mkt.fill('input[name="interests"]', "Horses, sunrise");
    await Promise.all([mkt.waitForResponse((r) => r.request().method() === "POST"), mkt.click('button:has-text("Save what I added")')]);
    await waitFor(mkt, "Saved");
    await mkt.waitForLoadState("networkidle");
    await mkt.waitForTimeout(500);
    await mkt.selectOption('select[name="category"]', "marketing");
    await mkt.fill('textarea[name="body"]', "Followed us after the reel");
    await clickAndSettle(mkt, 'button:has-text("Add note")');
    await mkt.goto(`${BASE}/customers/${gamma}`);
    const t = await text(mkt);
    expect(t.includes("Followed us after the reel") && t.includes("E2E Mkt"), "note or author missing");
    await openAll(mkt);
    expect((await mkt.inputValue('input[name="interests"]')) === "Horses, sunrise", "the filled detail was not kept");
  });
  await step("a forged form that unlocks the phone box cannot overwrite it (screen)", async () => {
    await mkt.goto(`${BASE}/customers/${gamma}`);
    await openAll(mkt);
    await mkt.evaluate(() => {
      const el = document.querySelector<HTMLInputElement>('input[name="phone"]')!;
      el.disabled = false;
      el.value = "+1 000 000 0000";
    });
    await Promise.all([mkt.waitForResponse((r) => r.request().method() === "POST"), mkt.click('button:has-text("Save what I added")')]);
    await mkt.waitForTimeout(800);
    await mkt.goto(`${BASE}/customers/${gamma}`);
    await openAll(mkt);
    expect((await mkt.inputValue('input[name="phone"]')) === "+66 81 111 2222", "marketing overwrote the phone");
  });
  await step("the database itself refuses marketing's overwrite, archive and booking access", async () => {
    const db = await dbAs(MKT);
    const over = await db.from("ee_clients").update({ phone: "+1 999 999 9999" }).eq("id", gamma).select("id");
    expect(over.error || !over.data?.length, "the database let marketing overwrite a filled phone");
    const arch = await db.from("ee_clients").update({ archived: true }).eq("id", gamma).select("id");
    expect(arch.error || !arch.data?.length, "the database let marketing archive");
    const bk = await db.from("ee_bookings").select("id");
    expect(!bk.error && (bk.data?.length ?? 0) === 0, "marketing can read bookings");
    const ins = await db.from("ee_clients").insert({ name: "E2E Cust Sneaky" }).select("id");
    expect(ins.error || !ins.data?.length, "marketing created a customer");
    const cf = await createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } }).from("ee_clients").select("id");
    expect((cf.data?.length ?? 0) === 0, "a signed-out visitor can read customers");
  });

  console.log("Roles: Operations and Reservations");
  const opsCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  opsCtx.setDefaultTimeout(15000);
  const ops = await opsCtx.newPage();
  await step("on-ground staff can see the profile and add a note after the service, without prices", async () => {
    await signIn(ops, OPS, PASS);
    await ops.goto(`${BASE}/customers/${alpha}`);
    let t = await text(ops);
    expect(t.includes("E2E Cust Alpha") && t.includes("Trips ("), "ops cannot see the bookings on the profile");
    expect(!t.includes("$900") && !t.includes("$700"), "ops sees prices");
    await ops.selectOption('select[name="category"]', "on_ground");
    await ops.fill('textarea[name="body"]', "Loved the sunrise, wants photos by Friday");
    await clickAndSettle(ops, 'button:has-text("Add note")');
    t = await text(ops);
    expect(t.includes("Loved the sunrise") && t.includes("E2E Ops"), "on-ground note missing");
    await ops.goto(`${BASE}/customers/new`);
    expect(!ops.url().includes("/customers/new"), "ops can add customers");
  });
  await step("reservations can correct any detail and archive; the list hides archived by default", async () => {
    await res.goto(`${BASE}/customers/${gamma}`);
    await openAll(res);
    expect(!(await res.isDisabled('input[name="phone"]')), "reservations cannot correct a filled phone");
    await res.fill('input[name="country"]', "Austria");
    await clickAndSettle(res, 'button:has-text("Save profile")');
    expect((await text(res)).includes("Saved"), "correction not saved");
    await clickAndSettle(res, 'button:has-text("Archive this customer")');
    expect(!(await listHas(res, "q=E2E%20Cust%20Gamma", "E2E Cust Gamma")), "archived customer still in the default list");
    expect(await listHas(res, "q=E2E%20Cust%20Gamma&archived=1", "E2E Cust Gamma"), "archived customer not found with 'include archived'");
    await res.goto(`${BASE}/customers/${gamma}`);
    await clickAndSettle(res, 'button:has-text("Restore this customer")');
    expect(await listHas(res, "q=E2E%20Cust%20Gamma", "E2E Cust Gamma"), "restore did not bring them back");
  });

  console.log("Export");
  const api = await pwRequest.newContext({ baseURL: BASE });
  const cookieHeader = async (c: typeof ctx) => (await c.cookies()).map((k) => `${k.name}=${k.value}`).join("; ");
  const get = async (c: typeof ctx | null, path: string) =>
    (c ? await pwRequest.newContext({ baseURL: BASE, extraHTTPHeaders: { cookie: await cookieHeader(c) } }) : api).get(path, { maxRedirects: 0 });
  await step("an admin downloads CSV: BOM, contact details, filters applied, never cached", async () => {
    // A customer whose name is a spreadsheet formula must come out as plain text.
    injected = (await addCustomer(page, { name: '=HYPERLINK("http://example.invalid","click")', phone: "+20 100 555 0101" }))!;
    expect(injected, "could not add the formula-named customer");
    const r = await get(ctx, "/customers/export?format=csv");
    expect(r.status() === 200, `status ${r.status()}`);
    expect((r.headers()["content-type"] ?? "").includes("text/csv"), "not a csv");
    expect((r.headers()["cache-control"] ?? "").includes("no-store"), "download may be cached");
    expect((r.headers()["content-disposition"] ?? "").includes("attachment"), "not an attachment");
    const body = (await r.body()).toString("utf8");
    expect(body.startsWith("﻿"), "no BOM, Excel will garble accents");
    expect(body.includes("E2E Cust Alpha") && body.includes("alpha.e2e@example.invalid"), "customer rows missing");
    expect(body.includes("'=HYPERLINK"), "a formula in a name was exported live");
    expect(!/(^|,|\n)"?=HYPERLINK/.test(body), "an unguarded formula is in the file");
    const filtered = (await (await get(ctx, "/customers/export?format=csv&country=austria")).body()).toString("utf8");
    expect(filtered.includes("E2E Cust Gamma") && !filtered.includes("alpha.e2e@example.invalid"), "the export ignores the current filters");
  });
  await step("an admin downloads Excel: a real workbook with Customers and Bookings sheets and real booking totals", async () => {
    const r = await get(ctx, "/customers/export?format=xlsx");
    expect(r.status() === 200, `status ${r.status()}`);
    expect((r.headers()["content-type"] ?? "").includes("spreadsheetml"), "wrong content type");
    const buf = await r.body();
    expect(buf.subarray(0, 2).toString() === "PK", "not a zip/xlsx file");
    const files = unzip(buf);
    expect(Boolean(files["xl/workbook.xml"] && files["xl/worksheets/sheet1.xml"] && files["xl/worksheets/sheet2.xml"]), `parts missing: ${Object.keys(files).join(",")}`);
    expect(files["xl/workbook.xml"].includes('name="Customers"') && files["xl/workbook.xml"].includes('name="Bookings"'), "sheet names wrong");
    expect(files["xl/worksheets/sheet1.xml"].includes("E2E Cust Alpha"), "customer missing from sheet 1");
    expect(files["xl/worksheets/sheet2.xml"].includes("EE-") && files["xl/worksheets/sheet2.xml"].includes("900"), "bookings or totals missing from sheet 2");
    await writeFile(`${OUT}/customers.xlsx`, buf);
  });
  await step("only an admin can download; everyone else, and signed-out visitors, are refused", async () => {
    expect((await get(resCtx, "/customers/export?format=csv")).status() === 403, "reservations got the export");
    expect((await get(opsCtx, "/customers/export?format=xlsx")).status() === 403, "operations got the export");
    expect((await get(mktCtx, "/customers/export?format=csv")).status() === 403, "marketing got the export");
    const anon = await get(null, "/customers/export?format=csv");
    expect(anon.status() === 401 || anon.status() === 307 || anon.status() === 302, `signed-out status ${anon.status()}`);
    expect(!(await anon.text()).includes("E2E Cust"), "signed-out visitor got customer data");
  });
  await step("an admin sees the download links on the list, others do not", async () => {
    await page.goto(`${BASE}/customers`);
    expect((await page.locator('a[href*="/customers/export"]').count()) >= 2, "admin has no Excel/CSV links");
    await res.goto(`${BASE}/customers`);
    expect((await res.locator('a[href*="/customers/export"]').count()) === 0, "reservations offered the download");
  });

  console.log("Phone and signed-out");
  await step("no sideways scrolling on a phone: list, add form, profile, merge", async () => {
    const m = await browser.newContext({ viewport: { width: 375, height: 800 }, isMobile: true, deviceScaleFactor: 1 });
    const mp = await m.newPage();
    await signIn(mp, ADMIN, PASS);
    for (const path of ["/customers", "/customers?q=alpha", "/customers/new", `/customers/${alpha}`, `/customers/${alpha}/merge`, "/followups/new"]) {
      await mp.goto(`${BASE}${path}`);
      await mp.waitForLoadState("networkidle");
      const overflow = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow <= 1, `${path} overflows by ${overflow}px`);
    }
    await mp.goto(`${BASE}/customers`);
    await mp.screenshot({ path: `${OUT}/customers-mobile.png`, fullPage: true });
    await mp.goto(`${BASE}/customers/${alpha}`);
    await mp.screenshot({ path: `${OUT}/customer-profile-mobile.png`, fullPage: true });
    await m.close();
  });
  await step("a signed-out visitor is sent to login for the list, a profile and the add form", async () => {
    const anonCtx = await browser.newContext();
    const ap = await anonCtx.newPage();
    for (const path of ["/customers", `/customers/${alpha}`, "/customers/new"]) {
      await ap.goto(`${BASE}${path}`);
      expect(ap.url().includes("/login"), `${path} did not ask for a login`);
      expect(!(await text(ap)).includes("E2E Cust"), `${path} leaked data`);
    }
    await anonCtx.close();
  });
  await step("the old /clients addresses still work (they lead to Customers)", async () => {
    await page.goto(`${BASE}/clients`);
    expect(page.url().includes("/customers"), "/clients did not redirect");
    await page.goto(`${BASE}/clients/${alpha}`);
    expect(page.url().includes(`/customers/${alpha}`), "/clients/:id did not redirect");
  });
} finally {
  await browser.close();
}

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) {
  console.log(`Failed: ${failures.join("; ")}`);
  process.exit(1);
}
