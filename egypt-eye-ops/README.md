# Egypt Eye Ops — the simple operations system

A small web app for Egypt Eye Travel & Tours. It does seven things and nothing else:

1. **Clients** — a profile for each client: contact details, preferences, special requests, notes.
2. **Bookings** — create a booking for a new or existing client; one or more days; price, deposit, balance.
3. **Today** — the daily operations view: who is being picked up, when, where, by whom, with the itinerary and important notes.
4. **Dashboard** — today at a glance, the next 7 days, what still needs a time or a person, bookings by status.
5. **Team & login** — sign in with email and password; three roles decide who can do what.
6. **Follow-ups** — the Reservations team's handwritten "Follow Up List", on screen, with reminders and history.
7. **Register** — the "Photoshoot Checklist" on screen: every booking in one table, with photo delivery and camel/horse counts.

It works in any browser on a phone or a computer. There is no inbox, no social-media feature, no invoicing and no
reporting. Those can be added later, one at a time.

---

## The follow-up list

Open **Follow-ups** in the menu (Admin and Reservations only; Operations do not see it, and the database returns
nothing to them). It replaces the paper sheet: everyone who asked but has not booked yet.

**On the list** the four boxes at the top show **Overdue**, **Today**, **Next 7 days** and **No date set**; tap one to
filter to it. Below, open records are grouped Overdue → Today → Next 7 days → Later → No next date. Filters: search
(name, phone, email), request platform, booked status (Not booked yet / Booked / Closed / Everyone) and follow-up date.
The Dashboard shows the same counts and the most urgent names.

**Add customer** asks for a name, where they contacted us, and **when to follow up next**. Everything else (phone with
country code, email, country, date of request, what they are interested in, passengers, travel dates / length,
itinerary status, notes) is optional. The next date is a quick choice (Tomorrow, In 2 days, 3 days, 1 week, 2 weeks,
1 month) or "Pick a date". It can never be set in the past.

**Each record** shows the paper columns at a glance, with Call and WhatsApp links when there is a number (the
WhatsApp link needs the country code, like `+216…`).
- **Record a follow-up:** the date (defaults to today, never in the future), what happened, the itinerary status, and the
  next date. The *last follow-up* date is worked out by the database from the history. It never goes backwards when you
  enter an older call from the paper sheet.
- **History:** every follow-up, close, reopen, client link and booking is kept with date, note and who did it. History
  can only be added to, never edited or deleted, so a correction is a new entry.
- **Change the next follow-up** without recording a call.
- **Not going ahead?** *Close* the record with a reason. It leaves the Overdue list but stays on file with its full
  history, and **Reopen** brings it back with a new date. (This is how a customer who did not book stays available.)

**When the customer books:** open their record and press *Customer is booking*. If a client with the same email, phone
or name already exists, it offers "Use this one"; otherwise it creates the client profile from the record (name, phone,
email, country). You land on the booking form with the client already chosen, passengers filled in, and the
request details in the notes. Saving the booking marks the record **Booked** and links record, client and booking
together, in one step (all or nothing). If the booking already exists, type its reference (like `EE-0007`) and press
*Link*. A booked record is read-only history; the client page and the booking page link back to it.

Things decided for you, easy to change: *Itinerary status* has three values (Not sent yet / Itinerary sent / Revised
itinerary) where the paper writes dates, since the dates live in the history. *Travel dates / length* is its own field
because the paper's "Date of Request" column really holds things like "September, 10 days". The platform list is the
website's source list plus "Other". The five sample rows on the paper sheet were **not** entered.

---

## The register

Open **Register** in the menu (everyone can see it). It is the handwritten Photoshoot Checklist, built from the bookings
themselves: **it is not a second list.** A booking appears here the moment it is created and changes here the moment it is
edited, because the register is just a live view of the bookings. Nobody types anything twice.

| Column | Where it comes from |
|---|---|
| Date | the booking's day(s); a several-day booking shows "first → last" |
| Customer | the client's name (click the reference to open the booking) |
| Source | the booking's **Source** (e.g. Egypt Eye, Trip B); if blank, the client's own source |
| Service | the booking's service (Photoshoot, Tour, Fayoum tour…) |
| Photographer | the **Assigned to** name on the booking's days (several names are all shown) |
| Guests | number of guests |
| Camels / Horses / Running horses | the three numbers that replace the "D.Date" boxes: animals booked from outside suppliers |
| Photos | **Pending** or **Delivered** (replaces the "Our Rate" tick) |

- **Dates:** it opens on *this month*. Buttons: Today, Next 7 days, This month, All dates. Or type From / To dates
  (the same date in both is a single day). A booking is listed if **any of its days** is in the range.
- **Filters:** source, service, photographer, status, photos pending/delivered, and a search box for a customer name or a
  booking reference. They combine.
- **Totals** above the table: bookings, guests, camels, horses, running horses, and how many bookings still wait for photos.
  They follow whatever you filtered, so a supplier's monthly usage is one click: pick the month, read the three numbers.
- **Cancelled bookings** are hidden unless you choose "All, cancelled too". They are never counted in the totals.
- **Photo delivery:** one tap on *Mark delivered* in the register (or the Photos box on the booking). Everyone, including
  Operations, can do it.
- **Adding a booking by hand:** *Add booking* opens the normal booking form (pick or add the client, then details). It now
  also asks for Source, Assigned to and the three animal counts, so the new booking is in the register straight away.
  Only Admin and Reservations can add bookings.
- **Changing the details later:** on the booking page, the *Register details* card. Operations can change photo delivery
  and the animal counts but not the source.
- On a phone each booking is a card; on a computer it is a table.

Not built (no prices were provided): costs for camels and horses. The three counts are stored per booking, so a price list
can be added later without changing anything already entered.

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
| Follow-up list (see, add, edit, record follow-ups, close, convert to a booking) | yes | yes | **no** |
| See the register | yes | yes | yes |
| Mark photos Delivered / Pending, set camels, horses, running horses | yes | yes | **yes** |
| Change a booking's source | yes | yes | no |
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
`supabase/001_schema.sql`, `supabase/002_followups.sql` (the follow-up list) and `supabase/003_register.sql` (the register) are the record of exactly what was created.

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
  this for real work: Supabase → Database → Backups, or export the six tables (the register is a view, so there is nothing extra to back up) (`ee_clients`, `ee_bookings`,
  `ee_booking_days`, `ee_staff`, `ee_leads`, `ee_lead_followups`) as CSV from the Table Editor.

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
- **The follow-up rules, in the real database:** 83 checks (`supabase/tests/002_followups_test.sql`) as a stranger, a
  website customer, switched-off staff, Operations, Reservations and Admin: status and links cannot be written directly,
  history cannot be edited or deleted, closing needs a reason, one booking can only be linked to one record, and creating
  a booking from a record is all-or-nothing.
- **The follow-up screens in a real browser, against the real database:** 35 steps (`e2e/followups.mts`) — add, validation,
  WhatsApp/call links, overdue/today/upcoming grouping and the tiles, every filter, the dashboard card, recording and
  repeating follow-ups, moving the reminder, edit, close/reopen, client + booking creation ending in Booked, linking an
  existing booking, a refused foreign booking, phone-sized screens, and Operations locked out (page and database).
  The original 25 booking steps were re-run too and still pass. All test data was removed afterwards.
- **The register rules, in the real database:** 55 checks (`supabase/tests/003_register_test.sql`): strangers, customers and
  switched-off staff see nothing; the register has no money and cannot be written to; booking changes show up in it;
  photo status and animal counts only accept valid values; Operations can change delivery and animals but not the source
  (including a forged update that mixes both).
- **The register in a real browser, against the real database:** 48 steps (`e2e/register.mts`) — bookings made the normal
  way appear by themselves, every date case (first day, second day, the days just outside, ranges, backwards dates), every
  filter and search, cancelled hidden and not counted, totals, one-tap photo delivery keeping the filters, edits flowing
  through, refused bad numbers, phone cards without sideways scrolling, Operations limits (page and database) and signed-out
  access. Proven by deliberately breaking the code (date off-by-one, cancelled counted, photo tap not saving, source unlocked
  for Operations) and watching the test fail. The 25 booking steps and 35 follow-up steps were re-run and still pass.
  All test data was removed afterwards.
- **Offline safety checks:** 145 checks (110 before the register, 50 before follow-ups) on dates (including Cairo time), money, roles, redirects, "every action checks the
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

Animal costs and a supplier report (once prices are known); a separate Photographer field if "Assigned to" is not enough; camel/horse counts on the Today view; a warning when adding someone who is already on the list; importing the paper list; an itinerary or document attached to a booking; a printable day sheet; a driver/guide list instead of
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
npx tsx e2e/followups.mts            # follow-up browser test, needs e2e-res@ and e2e-ops@ test logins
npx tsx e2e/register.mts             # register browser test, needs e2e-admin@, e2e-res@ and e2e-ops@ test logins
```

- Next.js 16 (App Router; `src/proxy.ts` replaces middleware; `params` and `searchParams` are Promises).
- All database access is server-side, as the signed-in person (Supabase Auth cookies). Row-level security, triggers and
  `SECURITY DEFINER` functions in `supabase/001_schema.sql`, `002_followups.sql` and `003_register.sql` (run in order) are the real permission system; `src/lib/roles.ts` only
  decides what the screens offer, and `npm run check` keeps the two in step.
- If the app server runs somewhere that needs an outbound proxy, start Node with `NODE_USE_ENV_PROXY=1`.
