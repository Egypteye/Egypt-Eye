# Egypt Eye Ops — the simple operations system

A small web app for Egypt Eye Travel & Tours. It does five things and nothing else:

1. **Clients** — a profile for each client: contact details, preferences, special requests, notes.
2. **Bookings** — create a booking for a new or existing client; one or more days; price, deposit, balance.
3. **Today** — the daily operations view: who is being picked up, when, where, by whom, with the itinerary and important notes.
4. **Dashboard** — today at a glance, the next 7 days, what still needs a time or a person, bookings by status.
5. **Team & login** — sign in with email and password; three roles decide who can do what.

It works in any browser on a phone or a computer. There is no inbox, no social-media feature, no invoicing and no
reporting. Those can be added later, one at a time.

---

## What it costs

Nothing new. It uses the **same Supabase project** the website already has (new tables named `ee_…`, so the website's
own tables are never touched) and can be hosted on a free Vercel project.

## Who can do what

| | Admin | Reservations | Operations |
|---|---|---|---|
| See everything | yes | yes | yes |
| Add / edit clients | yes | yes | no |
| Create bookings, change prices and deposit | yes | yes | no |
| Add / remove / re-date a day | yes | yes | no |
| Pickup time, pickup place, assignment, driver, guide, day notes | yes | yes | **yes** |
| Crew notes on a booking | yes | yes | **yes** |
| Mark a booking Completed | yes | yes | **yes** |
| Cancel a booking (needs a reason) | yes | yes | no |
| Manage the team | **yes** | no | no |

**Nobody can delete a client or a booking.** Clients are *archived*, bookings are *cancelled with a reason*, so the
history is never lost. A day can only be removed while the booking still has another day.

These limits are enforced **by the database itself**, not just by hiding buttons. Even someone who tampers with the page
cannot do more than their role allows.

## How a booking moves

`Inquiry` → `Quoted` → `Confirmed` (deposit received) → `Completed`, or `Cancelled`.

**Only Confirmed and Completed bookings appear on the Today view.** A new booking starts as *Quoted*. When the deposit
arrives, change it to *Confirmed* and it shows up on the day sheet. The dashboard lists any dated booking that is not
yet confirmed, so a paid booking is not forgotten.

The money is stored as whole cents in US dollars. Balance = total − deposit, calculated by the database.

---

## Putting it online (about 10 minutes, no terminal)

The app is a separate folder (`egypt-eye-ops`) in the repository, so the live website is not affected.

1. In **Vercel**, choose **Add New → Project**, pick this repository, and select the branch
   `claude/egypt-eye-os-design-qk2zdv`.
2. Set **Root Directory** to `egypt-eye-ops`. Framework: Next.js (detected automatically).
3. Add two **Environment Variables** — copy the values from the website's own Vercel project:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`

   Both are public by design. **Do not add any secret key; this app does not use one.**
4. Deploy. Vercel gives you an address like `egypt-eye-ops.vercel.app`. A custom address such as
   `ops.egypteyetravel.com` can be added later under the project's Domains.

The database tables are **already created** in the Supabase project, and the rules are already switched on. The file
`supabase/001_schema.sql` is the record of exactly what was created.

## Signing in for the first time

Two people already have access, using their **existing website admin email and password**:

| Person | Role |
|---|---|
| Bishoy (`bishomelika@gmail.com`) | Admin |
| Veron (`vazer997@gmail.com`) | Reservations |

To add anyone else (for example the Operations team, or Fady Farag):

1. In Supabase: **Authentication → Users → Add user**. Enter their email and a password, and tick *Auto confirm*.
2. In the app, open **Team → Add a team member**, enter the same email, and pick a role.

To remove access, untick **Can sign in** on the Team page. (Website customers also have logins in the same Supabase
project; they can sign in here but see nothing and are shown a "no access" page. They are not staff.)

## Backups

- **Nothing existing was replaced or changed.** The original website and the earlier OS drafts are untouched on their own
  branches. Their final commits at the time this was built:
  - website production: `e7e54a4`
  - earlier simplified OS: `c513484`
  - earlier larger OS design: `b0dbec5`
- **The database:** Supabase keeps automatic backups on paid plans. On the free plan, take a copy yourself before relying on
  this for real work: Supabase → Database → Backups, or export the four tables (`ee_clients`, `ee_bookings`,
  `ee_booking_days`, `ee_staff`) as CSV from the Table Editor.

## Before you start using it

- **Rotate the old secret key.** A Supabase `sb_secret_…` key was pasted into a chat earlier. Anyone who saw it has full
  access to the database. In Supabase → Project Settings → API Keys, create a new one and revoke the old one. This app
  does not need it, but the website might, so update the website's Vercel variable at the same time.
- Make a few real test entries, then archive the test clients (bookings can be cancelled with the reason "test").

## What was tested

- **The rules, in the real database:** 56 checks as a stranger, a website customer, switched-off staff, Operations,
  Reservations and Admin — all pass (`supabase/tests/001_rules_test.sql`). It cleans up after itself.
- **The whole app in a real browser, against the real database:** 25 steps — sign in, wrong password, add a client, create a
  two-day booking, edit money, cancel with a reason, set pickup and assignment from the Today view, the dashboard,
  the Team page, a phone-sized screen with no sideways scrolling, and Operations-role limits including a forged edit.
  (`e2e/run.mts`). All 25 pass. All test data was removed afterwards.
- **Offline safety checks:** 50 checks on dates (including Cairo time), money, roles, redirects, "every action checks the
  login", "no secret key", and the database's security settings (`npm run check`). Each was proven by deliberately
  breaking the rule and watching the check fail.

## Honest limits of version one

- **Not tested on a real phone or on the live Vercel deployment** — only in a desktop browser simulating a phone, locally.
- Pickup times are plain times (no time zone); dates use Cairo time for "today".
- One person editing the same booking at the same moment: last save wins.
- No file uploads (itineraries are a link), no emails or WhatsApp sending, no payments, no reports.
- Prices are in US dollars only.
- Fady Farag has no access yet (needs a login, see above).

## Ideas for later (not built — decide together after you have used it)

Follow-up reminders; an itinerary or document attached to a booking; a printable day sheet; a driver/guide list instead of
free typing; a payments log; a simple weekly calendar; WhatsApp message templates.

---

## For developers

```
npm install
cp .env.local.example .env.local     # fill in the two public values
npm run dev                          # http://localhost:3000
npm run typecheck && npm run lint
npm run check                        # offline checks, no database needed
npx tsx e2e/run.mts                  # browser test, needs two test logins (see the header of the file)
```

- Next.js 16 (App Router; `src/proxy.ts` replaces middleware; `params` and `searchParams` are Promises).
- All database access is server-side, as the signed-in person (Supabase Auth cookies). Row-level security, triggers and
  `SECURITY DEFINER` functions in `supabase/001_schema.sql` are the real permission system; `src/lib/roles.ts` only
  decides what the screens offer, and `npm run check` keeps the two in step.
- If the app server runs somewhere that needs an outbound proxy, start Node with `NODE_USE_ENV_PROXY=1`.
