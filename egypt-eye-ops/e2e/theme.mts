// End-to-end test for the design system: light / dark / system, per-person
// persistence, no flash, the build stamp, and a legibility sweep of every page in
// the dark theme for each role. A real browser against the running app.
//
// It READS pages and changes only the throwaway test accounts' own theme.
//
//   BASE_URL=http://localhost:3100 npx tsx e2e/theme.mts

import { mkdirSync, readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright-core";

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const PASS = process.env.E2E_PASSWORD ?? "E2e-Test-Pass-7731";
const ACCOUNTS = {
  admin: "e2e-admin@example.invalid",
  reservations: "e2e-res@example.invalid",
  operations: "e2e-ops@example.invalid",
  marketing: "e2e-mkt@example.invalid",
  inspector: "e2e-insp@example.invalid",
  photo_editor: "e2e-photo@example.invalid",
} as const;
const OUT = "e2e/output";
mkdirSync(OUT, { recursive: true });

const env = Object.fromEntries(
  readFileSync(process.env.E2E_ENV_FILE ?? ".env.local", "utf8")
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
async function db(email: string) {
  const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { error } = await sb.auth.signInWithPassword({ email, password: PASS });
  if (error) throw new Error(`sign-in as ${email}: ${error.message}`);
  return sb;
}
async function signIn(page: Page, email: string) {
  await page.goto(`${BASE}/login`);
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', PASS);
  await Promise.all([page.waitForResponse((r) => r.request().method() === "POST"), page.click('button[type="submit"]')]);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(800);
}
const theme = (page: Page) => page.evaluate(() => document.documentElement.dataset.theme);
const bodyBg = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const lum = (rgb: string) => {
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(rgb);
  if (!m) return -1;
  return (0.2126 * +m[1] + 0.7152 * +m[2] + 0.0722 * +m[3]) / 255;
};
async function choose(page: Page, t: "light" | "dark" | "system") {
  await Promise.all([page.waitForResponse((r) => r.request().method() === "POST"), page.click(`[data-theme-option="${t}"]`)]);
  await page.waitForTimeout(1200);
}

// The legibility sweep: for every visible piece of text, composite its background layers and measure contrast.
async function lowContrast(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const parse = (c: string): number[] | null => {
      const m = /rgba?\(([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:[ ,/]+([\d.]+))?/.exec(c);
      return m ? [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]] : null;
    };
    const over = (top: number[], bottom: number[]) => {
      const a = top[3];
      return [top[0] * a + bottom[0] * (1 - a), top[1] * a + bottom[1] * (1 - a), top[2] * a + bottom[2] * (1 - a), 1];
    };
    const L = (c: number[]) => {
      const f = (v: number) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
    };
    const bgOf = (el: Element): number[] => {
      const layers: number[][] = [];
      for (let e: Element | null = el; e; e = e.parentElement) {
        const cs = getComputedStyle(e);
        const c = parse(cs.backgroundColor);
        if (c && c[3] > 0) layers.push(c);
        if (c && c[3] >= 1) break;
      }
      let base = parse(getComputedStyle(document.body).backgroundColor) ?? [255, 255, 255, 1];
      if (base[3] < 1) base = [...(getComputedStyle(document.documentElement).colorScheme.includes("dark") ? [18, 22, 20] : [248, 245, 238]), 1];
      let out = base;
      for (const l of layers.reverse()) out = over(l, out);
      return out;
    };
    const bad: string[] = [];
    const seen = new Set<Element>();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement;
      if (!el || seen.has(el) || !(n.textContent ?? "").trim()) continue;
      seen.add(el);
      const cs = getComputedStyle(el);
      if (cs.visibility === "hidden" || cs.display === "none" || +cs.opacity === 0) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const fg = parse(cs.color);
      if (!fg) continue;
      const bg = bgOf(el);
      const f = over(fg, bg);
      const l1 = L(f), l2 = L(bg);
      const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      if (ratio < 3) bad.push(`${ratio.toFixed(2)} "${(n.textContent ?? "").trim().slice(0, 28)}" <${el.tagName.toLowerCase()} class="${String(el.className).slice(0, 50)}">`);
    }
    return bad;
  });
}

const browser: Browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--no-sandbox"] });
const ctxs: BrowserContext[] = [];
async function fresh(opts: { colorScheme?: "light" | "dark"; width?: number } = {}) {
  const ctx = await browser.newContext({ viewport: { width: opts.width ?? 1280, height: 900 }, colorScheme: opts.colorScheme ?? "light" });
  await ctx.addInitScript("window.__name = (f) => f;"); // tsx wraps helpers; the page has no such helper
  ctxs.push(ctx);
  return { ctx, page: await ctx.newPage() };
}

console.log(`Design system test against ${BASE}`);

// ---- The build stamp and the default look -------------------------------------
await step("the sign-in page shows the build stamp and starts in the light theme", async () => {
  const { page } = await fresh();
  await page.goto(`${BASE}/login`);
  const stamp = (await page.locator('[data-testid="build-stamp"]').textContent()) ?? "";
  expect(/^Build [0-9a-f]{7}|^Build local/.test(stamp.trim()), `stamp was "${stamp}"`);
  expect((await theme(page)) === "light", "default theme is not light");
  expect(lum(await bodyBg(page)) > 0.85, "light background is not light");
});

// ---- Choosing a theme, no flash, persistence --------------------------------
const admin = await fresh();
await signIn(admin.page, ACCOUNTS.admin);
await step("the shell shows the toggle and the build stamp once signed in", async () => {
  expect((await admin.page.locator('[data-testid="theme-toggle"] button').count()) === 3, "toggle should have three options");
  expect((await admin.page.locator('[data-testid="build-stamp"]').count()) === 1, "one build stamp in the footer");
});
await step("Dark applies at once and the background really is dark", async () => {
  await choose(admin.page, "dark");
  expect((await theme(admin.page)) === "dark", "html is not dark");
  expect(lum(await bodyBg(admin.page)) < 0.15, `background ${await bodyBg(admin.page)} is not dark`);
});
await step("the next page is drawn dark from its first byte (the server reads the cookie: no flash)", async () => {
  const res = await admin.ctx.request.get(`${BASE}/home`);
  const html = await res.text();
  expect(/<html[^>]*data-theme="dark"/.test(html), "server-rendered html is not data-theme=dark");
});
await step("a reload keeps Dark", async () => {
  await admin.page.reload();
  await admin.page.waitForLoadState("networkidle");
  expect((await theme(admin.page)) === "dark", "theme was lost on reload");
});
await step("the choice is saved on the person's own account (it follows them to another device)", async () => {
  const sb = await db(ACCOUNTS.admin);
  const { data } = await sb.from("ee_staff").select("theme").eq("user_id", (await sb.auth.getUser()).data.user!.id).single();
  expect(data?.theme === "dark", `saved theme is ${data?.theme}`);
});
await step("a new device with no cookie signs in and catches up to the saved Dark", async () => {
  const other = await fresh();
  await signIn(other.page, ACCOUNTS.admin);
  await other.page.waitForTimeout(800);
  expect((await theme(other.page)) === "dark", `new device shows ${await theme(other.page)}`);
  await other.ctx.close();
});
await step("it is individual: another person's theme is untouched", async () => {
  const sb = await db(ACCOUNTS.reservations);
  const { data } = await sb.from("ee_staff").select("theme").eq("user_id", (await sb.auth.getUser()).data.user!.id).single();
  expect(data?.theme !== "dark", "Reservations picked up the Admin's dark theme");
});
await step("Auto follows the device in pure CSS, both ways", async () => {
  await choose(admin.page, "system");
  await admin.page.emulateMedia({ colorScheme: "dark" });
  expect(lum(await bodyBg(admin.page)) < 0.15, "Auto on a dark device is not dark");
  await admin.page.emulateMedia({ colorScheme: "light" });
  expect(lum(await bodyBg(admin.page)) > 0.85, "Auto on a light device is not light");
});

// ---- The database refuses what it should --------------------------------------
await step("the database: only the function writes a theme, only to your own row, only valid values", async () => {
  const sb = await db(ACCOUNTS.marketing);
  const bad = await sb.rpc("ee_set_my_theme", { p_theme: "purple" });
  expect(!!bad.error, "an invalid theme was accepted");
  const direct = await sb.from("ee_staff").update({ theme: "dark" }).neq("user_id", "00000000-0000-0000-0000-000000000000").select();
  expect(!!direct.error || (direct.data ?? []).length === 0, "a direct update of staff rows worked");
  const anon = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const a = await anon.rpc("ee_set_my_theme", { p_theme: "dark" });
  expect(!!a.error, "a signed-out caller could set a theme");
  const ok = await sb.rpc("ee_set_my_theme", { p_theme: "light" });
  expect(!ok.error, `a valid change was refused: ${ok.error?.message}`);
});

// ---- Legibility sweep: every page, every role, both themes ----------------------
const PAGES: Record<keyof typeof ACCOUNTS, string[]> = {
  admin: ["/home", "/home/achievements", "/home/announcements", "/home/suggestions", "/desk", "/desk/work", "/desk/assignments", "/desk/objectives", "/desk/workload", "/desk/analytics", "/attendance", "/messages", "/team", "/customers", "/completed", "/leads", "/leads?view=confirmed", "/calendar", "/calendar?view=week", "/tasks", "/photos", "/suppliers", "/followups", "/bookings/new"],
  reservations: ["/home", "/desk", "/leads", "/calendar", "/followups", "/completed", "/photos", "/suppliers", "/tasks"],
  operations: ["/home", "/desk", "/leads", "/calendar", "/completed", "/photos", "/suppliers", "/tasks"],
  marketing: ["/home", "/desk", "/calendar", "/completed", "/tasks"],
  inspector: ["/home", "/desk", "/leads", "/calendar", "/completed", "/photos", "/suppliers", "/followups"],
  photo_editor: ["/home", "/desk", "/completed", "/photos"],
};
for (const [role, email] of Object.entries(ACCOUNTS) as [keyof typeof ACCOUNTS, string][]) {
  const { ctx, page } = await fresh({ colorScheme: "light" });
  await signIn(page, email);
  for (const t of ["dark", "light"] as const) {
    // the account's saved theme wins on a device that disagrees, so set both
    await (await db(email)).rpc("ee_set_my_theme", { p_theme: t });
    await ctx.addCookies([{ name: "ee-theme", value: t, url: BASE }]);
    await step(`${role}: every page is legible and fits the screen in ${t} (${PAGES[role].length} pages)`, async () => {
      const problems: string[] = [];
      for (const path of PAGES[role]) {
        const res = await page.goto(`${BASE}${path}`);
        await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => {}); // a slow background request must not fail a legibility check
        if ((await theme(page)) !== t) problems.push(`${path}: shows ${await theme(page)}`);
        if (res && res.status() >= 500) problems.push(`${path}: HTTP ${res.status()}`);
        const bad = await lowContrast(page);
        if (bad.length) problems.push(`${path}: ${bad.length} low-contrast e.g. ${bad[0]}`);
      }
      expect(problems.length === 0, problems.slice(0, 4).join(" | "));
    });
  }
  if (role === "admin" || role === "photo_editor") {
    for (const [w, label] of [[1280, "desktop"], [375, "phone"]] as const) {
      for (const t of ["dark", "light"] as const) {
        await (await db(email)).rpc("ee_set_my_theme", { p_theme: t });
        await ctx.addCookies([{ name: "ee-theme", value: t, url: BASE }]);
        const p2 = await ctx.newPage();
        await p2.setViewportSize({ width: w, height: 900 });
        await p2.goto(`${BASE}/home`);
        await p2.waitForLoadState("networkidle");
        await p2.waitForTimeout(500);
        await p2.screenshot({ path: `${OUT}/theme-${role}-${label}-${t}.png`, fullPage: true });
        if (label === "phone") {
          await step(`${role}: no sideways scroll on a phone in ${t}`, async () => {
            const over = await p2.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
            expect(over <= 1, `page is ${over}px wider than the screen`);
          });
        }
        await p2.close();
      }
    }
  }
  await ctx.close();
}

// tidy: the test accounts go back to the default look
for (const email of Object.values(ACCOUNTS)) {
  const sb = await db(email);
  await sb.rpc("ee_set_my_theme", { p_theme: "light" });
}

for (const c of ctxs) await c.close().catch(() => {});
await browser.close();
console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) {
  console.log("Failed:\n - " + failures.join("\n - "));
  process.exit(1);
}
