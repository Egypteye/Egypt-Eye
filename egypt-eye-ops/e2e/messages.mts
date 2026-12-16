// End-to-end test for Messages (D4): a real browser against the running app and the real database.
// Needs the throwaway logins from README "Testing".
//
// It can be re-run as often as you like WITHOUT resetting anything. Messages are never deleted (by
// design), so every run uses its own unique tag in the message text and only looks at its own messages.
// What it leaves behind is a few tagged messages between the throwaway logins.
//
//   BASE_URL=http://localhost:3100 npx tsx e2e/messages.mts

import { mkdirSync, readFileSync } from "node:fs";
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
  return (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, " ");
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
async function userId(email: string) {
  const c = await dbAs(email);
  const { data, error } = await c.auth.getUser();
  if (error || !data.user) throw new Error(`user ${email}: ${error?.message}`);
  return data.user.id;
}
const go = async (page: Page, path: string) => {
  await page.goto(`${BASE}${path}`);
  await page.waitForLoadState("networkidle");
};
const tag = `E2E msg ${Date.now().toString(36)}`;
const send = async (page: Page, text: string) => {
  await page.fill('textarea[name="body"]', text);
  await settle(page, () => page.click('[data-testid="compose"] button[type="submit"]'));
};

const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--no-sandbox"] });
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  ctx.setDefaultTimeout(15000);
  const page = await ctx.newPage();
  const resId = await userId(RES);
  const opsId = await userId(OPS);
  const adminId = await userId(ADMIN);
  const mktId = await userId(MKT);
  const photoId = await userId(PHOTO);

  // A booking and an inquiry to link to, read as Admin.
  const admin = await dbAs(ADMIN);
  const bk = await admin.from("ee_bookings").select("id, ref").limit(1);
  const ld = await admin.from("ee_leads").select("id").limit(1);
  const bookingId = bk.data?.[0]?.id as string | undefined;
  const bookingRef = bk.data?.[0]?.ref as string | undefined;
  const leadId = ld.data?.[0]?.id as string | undefined;
  console.log(`  (using booking ${bookingRef ?? "none"} and ${leadId ? "an inquiry" : "no inquiry"} for the link tests)`);

  console.log("Reservations writes to Operations");
  await signIn(page, RES);
  const unreadBefore = async () => {
    const c = await dbAs(OPS);
    const r = await c.from("ee_messages").select("id", { count: "exact", head: true }).eq("recipient_id", opsId).is("read_at", null);
    return r.count ?? 0;
  };
  const opsUnread0 = await unreadBefore();
  const opsUnreadFromRes0 = await (async () => {
    const c = await dbAs(OPS);
    const r = await c.from("ee_messages").select("id", { count: "exact", head: true }).eq("recipient_id", opsId).eq("sender_id", resId).is("read_at", null);
    return r.count ?? 0;
  })();
  await step("Reservations opens Messages and sees the team directory without e-mail addresses", async () => {
    await go(page, "/messages");
    expect((await page.locator('[data-testid="people"]').count()) === 1, "no team directory");
    expect((await page.locator(`[data-testid="people"] a[href*="${opsId}"]`).count()) === 1, "Operations is not in the directory");
    expect((await page.locator(`[data-testid="people"] a[href*="${resId}"]`).count()) === 0, "the person themselves is listed");
    expect(!/@example\.invalid/i.test(await bodyText(page)), "an e-mail address is shown");
  });
  await step("sending a message saves it and shows it in the thread as not read yet", async () => {
    await go(page, `/messages?with=${opsId}`);
    await send(page, `${tag} first`);
    const t = await bodyText(page);
    expect(t.includes(`${tag} first`), "the message is not in the thread");
    expect(/not read yet/i.test(t), "no 'not read yet' note");
    expect((await page.locator('[data-testid="message"][data-mine="1"]').count()) >= 1, "not shown as mine");
  });
  await step("an empty message is refused with a clear note and nothing is saved", async () => {
    await go(page, `/messages?with=${opsId}`);
    const before = await (await dbAs(RES)).from("ee_messages").select("id", { count: "exact", head: true }).eq("sender_id", resId);
    await page.fill('textarea[name="body"]', "   ");
    await settle(page, () => page.click('[data-testid="compose"] button[type="submit"]'));
    expect(/write a message first/i.test(await bodyText(page)), "no 'write a message first' note");
    const after = await (await dbAs(RES)).from("ee_messages").select("id", { count: "exact", head: true }).eq("sender_id", resId);
    expect(before.count === after.count, "an empty message was saved");
  });
  await step("a message over 2000 characters is refused by the database", async () => {
    const c = await dbAs(RES);
    const r = await c.rpc("ee_send_message", { p_to: opsId, p_body: "x".repeat(2001) });
    expect(!!r.error && /too long/i.test(r.error.message), `long message: ${r.error?.message ?? "accepted"}`);
  });
  await step("messaging yourself is refused", async () => {
    const c = await dbAs(RES);
    const r = await c.rpc("ee_send_message", { p_to: resId, p_body: `${tag} self` });
    expect(!!r.error && /someone else/i.test(r.error.message), `self message: ${r.error?.message ?? "accepted"}`);
  });
  await step("direct writes to the messages table are refused (insert, update, delete)", async () => {
    const c = await dbAs(RES);
    const ins = await c.from("ee_messages").insert({ sender_id: resId, recipient_id: opsId, body: `${tag} direct` });
    expect(!!ins.error, "direct insert was allowed");
    const upd = await c.from("ee_messages").update({ body: "changed" }).eq("sender_id", resId).select("id");
    expect(!!upd.error || (upd.data?.length ?? 0) === 0, "direct update was allowed");
    const del = await c.from("ee_messages").delete().eq("sender_id", resId).select("id");
    expect(!!del.error || (del.data?.length ?? 0) === 0, "direct delete was allowed");
    const spoof = await c.rpc("ee_send_message", { p_to: "00000000-0000-4000-8000-000000000000", p_body: `${tag} nobody` });
    expect(!!spoof.error, "a message to a person who does not exist was accepted");
  });

  console.log("Operations reads, marks read, replies");
  await signIn(page, OPS);
  await step("My Desk shows the Messages card with the unread count going up by one", async () => {
    await go(page, "/desk");
    expect((await page.locator('[data-testid="messages-card"]').count()) === 1, "no Messages card on My Desk");
    const n = Number(await page.locator('[data-testid="messages-card"]').getAttribute("data-unread"));
    expect(n === opsUnread0 + 1, `unread on My Desk is ${n}, expected ${opsUnread0 + 1}`);
    expect((await bodyText(page)).includes("Messages"), "no Messages heading");
  });
  await step("the conversation list shows an unread badge and the thread highlights the new message", async () => {
    await go(page, "/messages");
    const row = page.locator(`[data-testid="conversation-${resId}"]`);
    expect((await row.count()) === 1, "no conversation with Reservations");
    expect((await row.locator('[data-testid="unread-badge"]').count()) === 1, "no unread badge");
    await go(page, `/messages?with=${resId}`);
    const unread = page.locator('[data-testid="message"][data-unread="1"]', { hasText: `${tag} first` });
    expect((await unread.count()) === 1, "the new message is not marked unread in the thread");
  });
  await step("opening the thread does NOT mark anything read; only the button does", async () => {
    const c = await dbAs(OPS);
    const still = await c.from("ee_messages").select("read_at").eq("recipient_id", opsId).like("body", `${tag} first`);
    expect(still.data?.length === 1 && still.data[0].read_at === null, "opening the thread marked the message read");
    await settle(page, () => page.click('[data-testid="mark-read"]'));
    const done = await c.from("ee_messages").select("read_at").eq("recipient_id", opsId).like("body", `${tag} first`);
    expect(!!done.data?.[0]?.read_at, "the button did not mark the message read");
    expect((await page.locator('[data-testid="mark-read"]').count()) === 0, "the button is still shown with nothing unread in the thread");
    await go(page, "/desk");
    const n = Number(await page.locator('[data-testid="messages-card"]').getAttribute("data-unread"));
    // The button clears everything unread from that one person (earlier runs may have left some), and nothing else.
    expect(n === opsUnread0 - opsUnreadFromRes0, `unread on My Desk is ${n}, expected ${opsUnread0 - opsUnreadFromRes0} (others' unread messages stay unread)`);
  });
  await step("Operations replies and cannot change what Reservations sent", async () => {
    await go(page, `/messages?with=${resId}`);
    await send(page, `${tag} reply`);
    expect((await bodyText(page)).includes(`${tag} reply`), "reply not shown");
    const c = await dbAs(OPS);
    const upd = await c.from("ee_messages").update({ body: "tampered" }).eq("recipient_id", opsId).select("id");
    expect(!!upd.error || (upd.data?.length ?? 0) === 0, "the recipient could rewrite a message");
    const mark = await c.rpc("ee_mark_read", { p_from: resId });
    expect(!mark.error, `mark read: ${mark.error?.message}`);
    const both = await c.from("ee_messages").select("body").like("body", `${tag}%`);
    expect((both.data ?? []).some((m) => m.body === `${tag} first`), "the original message was changed");
  });
  await step("Reservations sees the reply and that the first message was read", async () => {
    await signIn(page, RES);
    await go(page, `/messages?with=${opsId}`);
    const t = await bodyText(page);
    expect(t.includes(`${tag} reply`), "no reply");
    expect(/read \d/i.test(t), "no 'read' note on the first message");
  });

  console.log("Privacy");
  await step("Admin cannot read other people's conversations (page and database)", async () => {
    const c = await dbAs(ADMIN);
    const r = await c.from("ee_messages").select("id").like("body", `${tag}%`);
    expect((r.data?.length ?? 0) === 0, `Admin can read ${r.data?.length} of their messages`);
    await signIn(page, ADMIN);
    await go(page, `/messages?with=${resId}`);
    expect(!(await bodyText(page)).includes(tag), "Admin sees the tagged messages");
    await go(page, "/messages");
    expect((await page.locator(`[data-testid="conversation-${resId}"]`).count()) === 0, "Admin sees a conversation they are not in");
  });
  await step("Marketing and Photo Editor cannot read them either", async () => {
    for (const email of [MKT, PHOTO]) {
      const c = await dbAs(email);
      const r = await c.from("ee_messages").select("id").like("body", `${tag}%`);
      expect((r.data?.length ?? 0) === 0, `${email} can read ${r.data?.length} of the messages`);
    }
  });
  await step("nothing can be sent in someone else's name (sender is always the signed-in person)", async () => {
    const c = await dbAs(MKT);
    const r = await c.rpc("ee_send_message", { p_to: opsId, p_body: `${tag} from marketing` });
    expect(!r.error, `marketing send: ${r.error?.message}`);
    const o = await dbAs(OPS);
    const got = await o.from("ee_messages").select("sender_id").eq("body", `${tag} from marketing`);
    expect(got.data?.length === 1 && got.data[0].sender_id === mktId, "the sender is not the signed-in person");
  });

  console.log("Inspector: no messages");
  await signIn(page, INSP);
  await step("the Inspector is sent back to My Desk and has no messages card or shortcut", async () => {
    await go(page, "/messages");
    expect(/\/desk/.test(page.url()), `the Inspector stayed on ${page.url()}`);
    expect((await page.locator('[data-testid="messages-card"]').count()) === 0, "Messages card shown to the Inspector");
    expect((await page.locator('a[href="/messages"]').count()) === 0, "a Messages link is shown to the Inspector");
  });
  await step("the Inspector can neither send nor read messages in the database", async () => {
    const c = await dbAs(INSP);
    const s = await c.rpc("ee_send_message", { p_to: opsId, p_body: `${tag} inspector` });
    expect(!!s.error, "the Inspector could send");
    const r = await c.from("ee_messages").select("id");
    expect((r.data?.length ?? 0) === 0, "the Inspector can read messages");
    const dir = await c.rpc("ee_message_people");
    expect(!!dir.error || (dir.data?.length ?? 0) === 0, "the Inspector can read the team directory");
  });
  await step("nobody can send a message to the Inspector", async () => {
    const inspId = await userId(INSP);
    const c = await dbAs(RES);
    const s = await c.rpc("ee_send_message", { p_to: inspId, p_body: `${tag} to inspector` });
    expect(!!s.error && /cannot receive/i.test(s.error.message), `send to Inspector: ${s.error?.message ?? "accepted"}`);
  });

  console.log("Linking a booking or an inquiry");
  await signIn(page, RES);
  if (bookingId && bookingRef) {
    await step("'Message someone about this' on a booking lists only people who can open it", async () => {
      await go(page, `/bookings/${encodeURIComponent(bookingRef)}`);
      expect((await page.locator('[data-testid="message-about"]').count()) === 1, "no 'Message someone about this' link");
      await Promise.all([page.waitForURL(/\/messages\?kind=booking/), page.click('[data-testid="message-about"]')]);
      await page.waitForLoadState("networkidle");
      const list = page.locator('[data-testid="link-people"]');
      expect((await list.count()) === 1, "no list of people");
      expect((await list.locator(`a[href*="with=${opsId}"]`).count()) === 1, "Operations can open bookings but is not listed");
      expect((await list.locator(`a[href*="with=${mktId}"]`).count()) === 0, "Marketing is offered a booking link");
      expect((await list.locator(`a[href*="with=${photoId}"]`).count()) === 0, "Photo Editor is offered a booking link");
    });
    await step("the linked message is saved with its booking and the recipient can open it", async () => {
      await go(page, `/messages?with=${opsId}&kind=booking&link=${bookingId}`);
      expect((await page.locator('[data-testid="compose-link"]').count()) === 1, "no 'About' note on the form");
      await send(page, `${tag} about booking`);
      expect((await page.locator('[data-testid="message-link"]').count()) >= 1, "no link on the message");
      await signIn(page, OPS);
      await go(page, `/messages?with=${resId}`);
      const link = page.locator('[data-testid="message"]', { hasText: `${tag} about booking` }).locator('[data-testid="message-link"]');
      expect((await link.count()) === 1, "Operations sees no link");
      expect(((await link.getAttribute("href")) ?? "").includes(`/bookings/`), "the link does not go to a booking");
      await Promise.all([page.waitForURL(/\/bookings\//), link.click()]);
      await page.waitForLoadState("networkidle");
      expect(/\/bookings\//.test(page.url()), `opened ${page.url()}`);
    });
    await step("a link to a record the recipient cannot open goes without the link (page and database)", async () => {
      await signIn(page, RES);
      await go(page, `/messages?with=${mktId}&kind=booking&link=${bookingId}`);
      expect((await page.locator('[data-testid="compose-nolink"]').count()) === 1, "no 'will go without the link' note");
      expect((await page.locator('[data-testid="compose-link"]').count()) === 0, "a link is still attached");
      const c = await dbAs(RES);
      const r = await c.rpc("ee_send_message", { p_to: mktId, p_body: `${tag} forced link`, p_kind: "booking", p_link: bookingId });
      expect(!!r.error && /both people must be able to open a booking/i.test(r.error.message), `forced link: ${r.error?.message ?? "accepted"}`);
      await send(page, `${tag} no link to marketing`);
      const m = await dbAs(MKT);
      const got = await m.from("ee_messages").select("link_kind, link_id").eq("body", `${tag} no link to marketing`);
      expect(got.data?.length === 1 && got.data[0].link_kind === null && got.data[0].link_id === null, "the message was saved with a link");
    });
    await step("the linked record's label cannot be forged (the database writes it)", async () => {
      const c = await dbAs(RES);
      const r = await c.rpc("ee_send_message", { p_to: opsId, p_body: `${tag} label check`, p_kind: "booking", p_link: bookingId });
      expect(!r.error, `linked send: ${r.error?.message}`);
      const o = await dbAs(OPS);
      const got = await o.from("ee_messages").select("link_label").eq("body", `${tag} label check`);
      expect(got.data?.[0]?.link_label === bookingRef, `label is ${got.data?.[0]?.link_label}, expected ${bookingRef}`);
    });
  }
  if (leadId) {
    await step("an inquiry link is offered only to people who can open inquiries (Operations is not offered it)", async () => {
      await go(page, `/followups/${leadId}`);
      expect((await page.locator('[data-testid="message-about"]').count()) === 1, "no 'Message someone about this' link on the inquiry");
      await Promise.all([page.waitForURL(/\/messages\?kind=lead/), page.click('[data-testid="message-about"]')]);
      await page.waitForLoadState("networkidle");
      const list = page.locator('[data-testid="link-people"]');
      expect((await list.count()) === 1, "no list of people");
      expect((await list.locator(`a[href*="with=${opsId}"]`).count()) === 0, "Operations is offered an inquiry link");
      expect((await list.locator(`a[href*="with=${adminId}"]`).count()) === 1, "Admin can open inquiries but is not listed");
      const c = await dbAs(RES);
      const r = await c.rpc("ee_send_message", { p_to: opsId, p_body: `${tag} forced inquiry link`, p_kind: "lead", p_link: leadId });
      expect(!!r.error && /open an inquiry/i.test(r.error.message), `forced inquiry link: ${r.error?.message ?? "accepted"}`);
    });
  }
  await step("Marketing has Messages too: a directory and its own conversations", async () => {
    await signIn(page, MKT);
    await go(page, "/messages");
    expect((await page.locator('[data-testid="people"]').count()) === 1, "Marketing has no team directory");
    const t = await bodyText(page);
    expect(t.includes(tag), "Marketing does not see their own conversations");
  });

  console.log("Phone layout");
  await step("Messages and My Desk do not scroll sideways on a phone", async () => {
    const phone = await browser.newContext({ viewport: { width: 390, height: 800 } });
    phone.setDefaultTimeout(15000);
    const p = await phone.newPage();
    await signIn(p, RES);
    for (const path of ["/desk", "/messages", `/messages?with=${opsId}`]) {
      await go(p, path);
      const wide = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      expect(!wide, `${path} scrolls sideways at 390px`);
    }
    await p.screenshot({ path: "e2e/output/messages-phone.png", fullPage: true });
    await phone.close();
  });
  await page.screenshot({ path: "e2e/output/messages.png", fullPage: true });
} finally {
  await browser.close();
}
console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) console.log(`failed: ${failures.join(" | ")}`);
process.exit(failures.length ? 1 : 0);
