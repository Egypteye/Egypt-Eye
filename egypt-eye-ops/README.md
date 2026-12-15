# Egypt Eye Ops — the simple operations system

A small web app for Egypt Eye Travel & Tours. It does nine things and nothing else:

1. **Home** — the first page after signing in: a personal welcome, a quote of the day, the company vision, your achievements, the next company meeting, announcements, bonus opportunities, your private notes and suggestions to management. (No work items: those are in My Desk.)
2. **Customers** — one permanent profile per person, started with a name and filled in over time; the same profile is used by follow-ups, bookings, on-ground and marketing.
3. **Bookings** — create a booking for a new or existing client; one or more days; price, deposit, balance.
4. **Today** — the daily operations view: who is being picked up, when, where, by whom, with the itinerary and important notes.
5. **Dashboard** — today at a glance, the next 7 days, what still needs a time or a person, bookings by status.
6. **Team & login** — sign in with email and password; four roles decide who can do what.
7. **Follow-ups** — the Reservations team's handwritten "Follow Up List", on screen, with reminders and history.
8. **Register** — the "Photoshoot Checklist" on screen: every booking in one table, with photo delivery and camel/horse counts.
9. **Excel / CSV export** of the customer list (Admin only).

It works in any browser on a phone or a computer. There is no inbox, no social-media feature, no invoicing and no
reporting. Those can be added later, one at a time.

---

## The main menu (current)

Home, **My Desk**, **Team**, **Customers**, **Completed Services**, **Leads**, **Calendar** (then Photos, Suppliers, Tasks).
The same labels and order everywhere. Older addresses still work and lead to the new place (`/bookings` to Leads,
`/register` to Completed Services, `/followups` to My Desk).

| Tab | Who | What it is |
|---|---|---|
| My Desk | everyone, content depends on role | your own work: system-generated work, assigned tasks, and for Reservations the **Follow-ups** section (overdue, today, upcoming, unplanned) |
| Team | **Admin only** | people, roles, job titles |
| Customers | **Admin only** | the customer database, merge, export |
| Completed Services | everyone (Marketing and Photo Editor see a restricted view: first name, reference, date, service, photos) | work that has actually been done, one row per completed service day |
| Leads | Admin, Reservations, Operations, Inspector (read only) | **In Progress** (inquiries and bookings before the deposit) and **Confirmed & Upcoming** (confirmed, waiting for the day) |
| Calendar | everyone except the Photo Editor | Month / Week / Day / List of every confirmed service, plus follow-ups, tasks, events, birthdays |

- **Team and Customers are Admin only in the database**, not just hidden: the customer tables, the customers view, notes
  and merge refuse everyone else (migration 017). Reservations, Operations and the Inspector see only the customer on a
  lead or booking they can already read; Marketing and the Photo Editor see none. Marketing can still see birthdays through
  a narrow function that returns only name and date.
- **Nothing is copied.** Leads, Calendar and Completed Services are views over the same bookings, service days and leads.
  Confirming, rescheduling or cancelling a booking changes what all three show. A quoted or cancelled booking is never a
  calendar service.
- **Completion is recorded per service day** (migration 018). *Mark this day completed* (Admin, Reservations, Operations)
  stamps the day; when the last open day of a confirmed booking is stamped the booking becomes Completed by itself. A day
  in the future cannot be completed, and a booking cannot be marked Completed while it still has a future day, even by
  Admin. Admin can reopen a day with a reason; it is kept in the history. Older bookings already marked Completed appear
  in Completed Services as "closed with the whole booking".
- **Zero deposit:** a Confirmed booking with no deposit recorded is flagged "No deposit recorded" in Leads. It is not
  refused: the rule for that case is still to be decided by the owner.
- **Google Calendar** is not built. The design (read-only import, preview, matching, no two-way sync) is in
  `docs/google-calendar-integration.md`; it needs a Google Cloud OAuth client from the owner.
- Architecture notes and research: `docs/navigation-architecture.md`.

---

## The Home page (personal space)

Everyone lands here after signing in (`/home`). Home is the employee's **personal** starting point: who they are here,
where the company is heading, what they have been recognised for, what is new, and a private place for their own notes
and ideas. It is deliberately **not** a work screen. Tasks, objectives, bookings, leads, follow-ups, attendance and
reports live under **My Desk** and the other menu items, and none of them appears on Home. It is an uneven grid of soft
pastel cards on a computer and a single column on a phone (the order on a phone is Welcome, Quote, Vision,
Achievements, Next meeting, Announcements, Opportunities, Notes, Suggestions). The booking dashboard is still at `/`.

| Card | What it does | Who changes it |
|---|---|---|
| **Welcome** | Photo, first name, job title, department, today's date and *Good morning / afternoon / evening* by the time in Cairo. | Each person uploads their own photo. Admin sets job titles on **Team**. |
| **Quote of the day** | One short line, the same for everyone all day, changing at Cairo midnight (about 60 original lines in `src/lib/quotes.ts`, chosen by date). | Edit the list in code for now. Letting Admin manage quotes in the app is **not built yet**. |
| **Egypt Eye Vision 2027** | The large card. A headline and a paragraph. Until management writes it, it says *Awaiting approval*: **no company targets, numbers or promises are invented**. | Admin |
| **My achievements** | The person's own recognition (title, description, date, who recognised it), newest first. The whole card opens their full history at `/home/achievements`. No scores or points. | Admin awards, edits and hides (hiding takes it out of the person's history; nothing is deleted). Employees only read their own. |
| **Next company meeting** | Title, date, start time, place, an optional join link (must be a web address), and a short description or agenda. A clean "no meeting scheduled" state when there is none. A cancelled meeting is shown as *Cancelled*, never silently dropped. Other upcoming events appear under "Also coming up". | Admin schedules, edits, reschedules and cancels. Nothing is created automatically. |
| **Company announcements** | Pinned first, then newest. Title, category, a short preview; a click opens the full text at `/home/announcements/<id>`. Important ones are shaded. For everyone, a department or selected people. | Admin writes, **saves as a draft or publishes**, pins, archives and restores. A draft is invisible to employees, even by its address. |
| **Extra achievements and bonus opportunities** | The existing missions: title, description and conditions, who is eligible, optional reward in Egyptian pounds, optional deadline, how many people can take it. Completed, full, closed and expired ones are shown muted and labelled. | Admin creates, reviews and marks the bonus paid; **nothing is ever awarded automatically**. |
| **My notes** | A private notepad: write, edit, delete. Kept across sign-ins. Up to 100 notes of 2000 characters. | Only the author. **Management cannot read, edit, delete or create them**: the database has no rule that allows it. |
| **Suggestions** | An employee writes a suggestion that goes **privately to management** and sees its status: *Submitted, Under review, Needs clarification, Approved, Rejected, Published*. They can answer a question from management. Ten a day at most. | Admin reviews (approve, reject, ask a question, answer), adds **internal comments the employee never sees**, decides whether an approved suggestion is **published** on Home (with or without the author's name, with a response), and may assign a bonus or recognition that stays unpaid until marked paid. Nothing is published automatically. |

The daily objectives that used to sit on Home moved, unchanged, to **My Desk → Daily objectives** (`/desk/objectives`);
the tasks-due card is on **Today** (`/ops`) as before; the Home quick links were removed because the menu has them.

*Department* means the person's role: Management (admin), Reservations, On-Ground (operations), Marketing,
Inspection, Photo Editing. Only **Admin** manages company content. Every active team member is an "employee" here.
Permissions are enforced in the database (row-level rules and checked functions), not only by hiding buttons.

Database changes (all additive, nothing deleted; a backup copy of the altered tables is in schema `ee_backup_p12`):
`supabase/023_home_redesign.sql` (announcement category, pin and draft/publish; meeting fields on events; new tables
`ee_achievements`, `ee_notes`, `ee_suggestions`, `ee_suggestion_comments` and the suggestion functions) and
`supabase/024_home_redesign_grants.sql` (the privileges the screens need). The rules test is
`supabase/tests/023_home_redesign_test.sql`; the browser test is `e2e/culture.mts` (plus the updated `e2e/home.mts`).

Not built (on purpose, or waiting for you): Admin editing of the quote list in the app, a quote author field, a
separate meeting history, and any automatic award or publication.

---

## The customer database

Open **Customers** in the menu. Everyone who signs in sees it. There is **one profile per person**, and it is the only
place a person lives: follow-ups, bookings, the register and notes all point at the same profile, so nobody types a
person in twice. (Earlier this was called "Clients"; the old addresses still work and lead here.)

**Adding someone is short.** *Add customer* asks for a name and, if you have them, a phone, email, Instagram, country,
how they found us and one note. Nothing except the name is required. Everything else can be added later from the
profile, by whoever learns it.

**Before anything is created, the database is asked "who might this already be?"** It compares the phone, WhatsApp,
email, Instagram and other social handles, **never the name** (two people can share a name, and one person is often written
three ways). Phones are compared by their last 8 digits, so `+66 81 111 2222` and `081-111-2222` are the same number;
emails ignore capitals; Instagram accepts `@name`, `name` or a full link. If something matches, the matching profiles are
shown first with **Open profile** (or **Use this customer** when you are about to make a booking). If it really is a
different person (a shared family phone), **Different person: add as a new customer** goes ahead. A new follow-up does
the same check, and **Add to Sarah's profile** joins the inquiry to the existing person.

**The profile** has a summary at the top (contact links, country, how they first reached us, a stage badge), then:
*Trips* (every booking: reference, status, service, dates, guests; Admin and Reservations also see the money, taken
straight from the bookings, nothing typed twice), *Inquiries* (their follow-up records), *Add a note*, the *Profile*
form in short folding sections (basic details, contact and social, where they came from, travel, preferences and
requests) and an *Activity* timeline. "Worth learning next" lists what is still missing and says nothing is required.
A detail you are unsure of can be ticked **Not confirmed with the customer yet**, and it stays marked until someone clears it.

**History.** Every change is recorded with the old value, the new value, who and when (a save that changes several things
shows as one line). Notes (general, inquiry, preference, feedback, complaint, review, on-ground, marketing, photos) are
added with your name and the time and **cannot be edited or deleted**; add another to correct one. Nobody, including
Admin, can rewrite the history.

**Stages** are worked out from what really happened, not typed in: *New lead*, *Inquiring*, *Follow-up required*, *Booked*,
*Traveling*, *Completed*, *Returning* (a second trip) and *Inactive / lost*. The same profile just moves along as bookings
and follow-ups change. A cancelled booking does not count.

**Merging.** If two profiles turn out to be one person, Admin or Reservations opens one, chooses *Merge with another
profile*, compares them side by side and confirms. Bookings, follow-ups, notes and history all move to the profile that
stays, blanks are filled from the other, anything that differs is written into a note, and the other profile is archived
with a pointer to the kept one. Nothing is deleted.

**Search and filters.** One box searches name, phone (any way it is typed), email and @instagram. Filters: stage,
country or nationality, original source, and "has booked before" / "never booked (not converted)". Archived customers are
hidden unless asked for.

**Export.** Admin only. *Excel* gives two sheets, **Customers** and **Bookings** (with price, deposit and balance, taken
from the bookings; cancelled ones are left out of the totals); *CSV* gives the customer sheet. Both follow the filters
currently on the screen. Text that starts with `=`, `+`, `-` or `@` is written with a leading apostrophe so a spreadsheet
can never run it as a formula (so a phone number starting with `+` shows an apostrophe in front).

**Who may change what on a profile** (enforced by the database, see the table below): Admin and Reservations can add,
correct, archive and merge. **Operations (On-Ground) and Marketing can only fill in what is still empty and add notes**,
never change or erase something already recorded; to change a recorded detail they ask Reservations. Marketing does not
see prices, booking pages, the register or the follow-up list; it sees a customer's trip list (what, when, status) so it
knows who it is talking to.

**Nothing was imported.** The team's monthly sheet (`Egypt_Eye_Workplace_2026`) was looked at to confirm that first names
repeat and that phone numbers and Instagram handles are the reliable identifiers, but none of its customer data was
loaded. See "Ideas for later".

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

## Phase 1: departments, roles and the unified inquiry form

**Departments.** Every person has a *role* (what the database lets them do) and a *department* (which desk they work
at): Reservations, Operations, Marketing, and Sales (not active yet; it exists only as a value an admin can pick, so
nothing has to be rebuilt when Sales starts). The department defaults from the role. Admins set it on the Team page.

**Two new roles.**
- **Inspector**: read-only. Sees customers, follow-ups/leads, bookings and the register, including prices, and can
  change nothing. The database refuses every write from an Inspector (proved by a generic test that tries to update and
  delete on every table).
- **Photo Editor**: sees no customers, leads or bookings at all (the database returns nothing). Their photo-job screen
  arrives with the photo phase.

**New inquiry** (Follow-ups → *New inquiry*, also *New inquiry* on a customer's profile) is one form in three sections:
*A Customer*, *B Inquiry and follow-up*, *C Booking and price (optional, collapsed)*. One button saves everything
together, or nothing. Behind the scenes the customer, the inquiry (lead) and the booking stay three separate records.
- Only **where they contacted us** is mandatory. A name, phone, WhatsApp, email or social username is enough to
  identify the customer (a phone-only inquiry is saved under the number).
- Customers are matched by phone, WhatsApp, email and Instagram, never by name. On a match **nothing is saved** until you
  choose "add to this customer's profile" or "different person".
- The next follow-up and its action are optional. Each lead has an **owner** (defaults to you). The follow-up list opens
  on *My leads* for Reservations staff; *Everyone's leads* is one click away. This is a view, not a lock, so a
  colleague can cover for you and duplicates are still detected.
- Section C creates a booking only if you fill it in, needs the service date, and the booking is **always saved as
  Quoted**, even with a deposit. It becomes Confirmed only when someone confirms it on the booking. A lead whose booking
  has a deposit shows the stage **Deposit entered**, never Confirmed.
- The original source platform and the time the inquiry arrived are kept even if the platform is corrected later.

**Follow-up outcomes.** Recording a follow-up now asks *what came of it*: Ready to book, Follow up again (needs a next
date and an action), Waiting for the customer, Not interested (needs a reason and closes the lead with it), or Other
(needs a note). Leaving it as "Not recorded" works exactly as before.

**Stage.** Each lead shows a stage worked out from the lead and its booking (never stored, so it cannot disagree with
the facts): New, In conversation, Itinerary sent, Quoted, Deposit entered, Confirmed, In service, Completed, Not going
ahead, Cancelled. The lead's own status is still Open / Booking created / Closed.

Database changes (all additive; nothing dropped or rewritten): `007_departments_roles.sql`, `008_unified_intake.sql`,
`009_lead_owners.sql`, each with a rules test in `supabase/tests/`. A full copy of the data was taken first.

## Phase 3: history and status dates

Every booking now shows **when it was Created, Quoted, Confirmed, Completed and Cancelled**, stamped by the database (a
typed value is discarded). Bookings made before this existed show "not recorded"; the past is not invented.

Under each booking there is a **History** card, and under each follow-up record a **Changes to this record** card: what
changed (status, deposit, dates, notes, owner, a service day added or removed), the old and new value, who and when.
Prices and deposits are shown in dollars. Nobody can edit or delete the history. **Operations** sees the history and a
"Recent changes, last 48 hours" panel on Today, but never the price and deposit rows. Marketing and the Photo Editor see
none of it. Migration `010_history.sql` (additive), rules test `supabase/tests/010_history_test.sql`.

## Phase 4: tasks and calendar

**Tasks** (menu → *Tasks*) are for work that has no record to live on ("prepare content for Tuesday's shoot"). A task has a
title, an optional date and time, an optional person from the same department, and notes. People see and work **their own
department's** tasks; Admin sees and works all of them (and can filter by department); the Inspector reads all and changes
nothing; the Photo Editor has no tasks. Tasks are completed, reopened or **cancelled, never deleted**; the database
stamps who completed a task and when. Tasks due today or overdue show as a small card on Today and Follow-ups.
Follow-ups, service days and photo jobs are not tasks; they stay on their own records.

**Calendar** (menu → *Calendar*): month, week and list views of what already exists, **nothing copied into a calendar
table**: follow-up dates of open leads, confirmed service days, tasks, company events (from Home) and customer
birthdays. Each item links to its record. What you see follows your role: Reservations and the Inspector see
everything, Operations sees services, tasks and events (no customer follow-ups or birthdays), Marketing sees birthdays,
tasks and events (no bookings), the Photo Editor has no calendar. A 29 February birthday shows on 28 February in years
without one. The week starts on **Monday** (one setting, `WEEK_STARTS_ON` in `src/lib/calendar.ts`, until you confirm it).

Migration `011_tasks.sql` (additive), rules test `supabase/tests/011_tasks_test.sql`.

---

## Phase 5: photo editing and delivery

**Photos** (menu → *Photos*) is one line per confirmed booking, so photo work has its own list instead of living in a
spreadsheet column. A job is created **automatically when a booking is confirmed** (or completed). Its statuses are
*Not required*, *Photos pending*, *Waiting for editing*, *Editing*, *Ready for review* and *Delivered*. No photos are stored
here, only a **link** (Google Drive or similar) and notes. Tabs: Editing queue (opens first), Waiting for photos,
Delivered, Not required, All.

- **Photo Editor:** sees the queue with the customer's **first name and booking number only** (no phone, email, surname,
  price or booking page). A name that is really a phone number or email shows as "Customer". They can set *Waiting for
  editing*, *Editing* or *Ready for review*, add the link and notes, and nothing else. **They cannot mark a job Delivered:
  the team confirms delivery.** Their only way in is the database function `ee_photo_update`; they have no table access.
- **Admin, Reservations, Operations:** change any job to any status, also from the booking page ("Photo delivery" card).
- **Inspector:** reads the list and the booking card, changes nothing. **Marketing:** sees the list (first name, booking
  number, link) read-only, with no booking links.
- **Overdue:** a job whose last service day has passed and that is not Delivered or Not required is flagged on the
  list and on the Today page ("Photos not delivered"). Cancelled bookings never appear.
- **The Register's "Photos" column stays in step:** Delivered on the job shows as Delivered in the Register, and flipping
  the Register back to pending reopens the job as *Ready for review*. Both directions are done in the database.
- Every confirmed booking starts as *Photos pending*, including services without photos; mark those *Not required*.
- The job keeps its own dates (editing started, ready, delivered, set by the database from the status change) and who
  last changed it. It is not written into the Phase 3 history list.

Migration `012_photos.sql` (additive), rules test `supabase/tests/012_photos_test.sql`, browser test `e2e/phase5.mts`.

---

## Phase 6: itinerary and suppliers

The itinerary lives **inside the booking card**, on top of the service days that were already there (nothing about a day changed).

- **Activities.** Open a booking, open a day, and under **Activities** type a name (and optionally a time) and press *Add*. Open an
  activity to add where it is, pickup time and place, a description, special instructions, a **status** (*Planned, Ready, Done,
  Cancelled*) and its **guide, driver, vehicle and another supplier**. Activities read in time order (untimed ones after). The same
  list is on the **Today** page, so the crew edits it where they are looking at it. Nothing is mandatory except the name.
- **Suppliers** (menu → *Suppliers*): a small directory of **guides, drivers, vehicles, operators and photographers** with a phone
  number and notes. A phone number is a tap-to-call link inside the activity. *Booked for* on a supplier lists the bookings they
  are on. A supplier is **archived, never deleted**: an archived one cannot be picked for new activities, but past itineraries still
  show them. The same name for the same kind twice is refused.
- **Who:** Admin, Reservations and Operations add, edit and remove activities. **Admin and Operations** keep the supplier
  directory; Reservations and the Inspector read it. Marketing and the Photo Editor see neither. The database enforces it.
- **No money here.** A supplier's cost is Phase 7 and will be kept apart, so nobody who can read an itinerary can read what it cost.
- **History:** adding, changing (old value, new value, who, when) or removing an activity goes into the booking's history, and
  Operations is told on Today when Reservations changes one on a booking still to be delivered.
- **The old free-text fields** on a day (assigned to, driver, guide, pickup) are still there and still work. Nothing was migrated
  silently: use the directory when you want it, ignore it when you do not.
- Rules the database keeps whatever the screen does: a guide must be listed as a guide (same for driver and vehicle), the booking
  always comes from the day, a day cannot be swapped, and who created an activity cannot be rewritten.

Migration `014_itinerary.sql` (additive; two new tables, one widened history check), rules test
`supabase/tests/014_itinerary_test.sql`, browser test `e2e/phase6.mts`.

---

## Phase 7: quotes, costs and profit

Money the customer never sees, kept apart from the price they pay.

- **Quotes** (on a follow-up record, *Quotes* card): each price offered is saved as **Quote 1, Quote 2, ...** with a note, who and
  when. An old quote is never changed or removed. The booking's own **Total stays the agreed price**; on the booking page
  Reservations, Admin and the Inspector also see *Last quoted $X ... agreed price is $Y below the last quote*.
- **Costs** (on the booking, *Costs* card): one line per cost (what for, amount, optionally the supplier and the activity it was for).
  A line is **an estimate** (what we expect) or **an actual** (what was really paid).
  **Reservations** enters and sees **estimates**; **Operations** enters and sees **actuals**; **Admin** both; the **Inspector** reads
  everything and changes nothing; **Marketing and the Photo Editor** see no costs at all. The database enforces this line by line.
- **A cost line is never edited or deleted.** If it is wrong, **void** it with a reason (it stays on file, struck through, and drops
  out of every total) and add a corrected line.
- **Profit** = agreed price minus cost, worked out when you look, never stored. It is shown to **Admin and the Inspector only**
  (they are the only ones who can read both kinds of line). The cost used is the **actual** lines if there are any, otherwise the
  **estimates**, and the screen says which ("Based on estimates"). **No cost entered** or **no agreed price** gives "not known",
  never a made-up zero, and a blank amount is refused when adding a line.
- **Still pending, by your instruction:** currencies. Everything is in **USD**, nothing is converted, and nothing here adds
  different currencies together. No "balance collected" records either. These wait for your answer.
- Customer PDFs (Phase 11) will be built from a whitelist that cannot include cost, profit or quote fields.

Migration `015_money.sql` (additive; two new tables, nothing existing changed), rules test
`supabase/tests/015_money_test.sql`, browser test `e2e/phase7.mts`.

---

## Who created each record

Every **Customer profile, Lead (inquiry) and Booking** shows, near the top of its page, **"Created by <name> · <date and time>"**
(Cairo time). It is filled in by the database from the signed-in account at the moment the record is created: nobody types it,
and nobody can change it afterwards, not the person who created it, not Admin, and not through the app or the database API.
Editing a record, taking a lead over or reassigning it never changes who created it (the lead's *owner* and its *creator* are
separate things; the owner changes are in the history). The creator's **name is stored with the record**, so it still reads
correctly for staff who cannot see other people's accounts, and if the account is ever removed. Everyone who can open the
record sees it, including the **Inspector**; the Photo Editor opens none of these records. Records from before this was kept
(and anything created directly in the database with no signed-in person) say **"not recorded"**: nothing is guessed.

**The change history was already there and is reused, not duplicated:** the booking page, the lead page and the customer page
each list every change with **who, what, the previous value, the new value and when**. The creator fields are deliberately
left out of that history because they never change.

Migration `013_creator.sql` (additive: one column per table and one guard trigger), rules test
`supabase/tests/013_creator_test.sql`, browser test `e2e/creator.mts`.

---

## Attendance (My Desk, D3)

People **check in and check out on purpose**, from the **Attendance card on My Desk** or the **Attendance** page. A login is never
counted as attendance. Admin, Reservations, Operations, Marketing and Photo Editor have attendance; the **Inspector has none** but
can read everyone's, read-only.

- **Hours count only after check-out.** The card shows Today / This week / This month, with the time left or the extra time against
  the expected **7 hours a working day, 6 days a week (42 hours)**. This is information only: nothing is deducted or enforced.
- **A forgotten check-out is never guessed.** A check-in still open after 16 hours is "not closed": it counts for nothing, is flagged,
  and only Admin can correct it.
- **Only Admin can add a missed session, correct one or void one**, and must give a reason. The old times stay in the history; nothing
  is deleted. A person sees only their own sessions and history; Admin and the Inspector see everyone's.
- **The day off is a setting per person** (Admin sets it; Friday until the business says otherwise). The week runs from the day after
  the day off. It affects attendance only, not task scheduling.
- **No location, IP address, device or photo is stored.** No holiday or leave records exist yet, so a day on leave looks like a day not worked.
- All of it is enforced in the database: people cannot write attendance rows directly, only through the check-in / check-out functions.

Migration `019_attendance.sql` (additive: three tables and their functions), rules test `supabase/tests/019_attendance_test.sql`
(96 checks), browser test `e2e/attendance.mts` (25 steps; it can be re-run without a reset because it voids what it adds).

---

## Messages (My Desk, D4)

A small, plain way for two people on the team to write to each other. It is **not** an inbox for customers and not a chat room.

- **One person to one person.** Pick a name from the Team list, write, send. Admin, Reservations, Operations, Marketing and Photo Editor
  have it. The **Inspector has none** (read-only role).
- **Only the sender and the recipient can read a message.** Admin cannot read other people's conversations (database rule, not only
  a hidden screen). Nothing is edited or deleted, so a conversation is a permanent record.
- **A message can be about one booking or one inquiry**, from the **Message someone about this** link on that record. A record is linked
  only when **both people can open it**; otherwise the message goes without the link and the screen says so. No customer link is offered,
  because customer details are Admin-only. The reference shown on the link is written by the database, not by the sender.
- **Unread count on My Desk.** Opening a conversation does **not** mark it read; the person presses **Mark N as read** on purpose. The sender
  sees "not read yet" or "read" with the time.
- The team list shows names and job titles only, never e-mail addresses.
- All of it is enforced in the database: people cannot write the messages table directly, only through the send and mark-read functions.

Migration `020_messages.sql` (additive: one table and three functions), rules test `supabase/tests/020_messages_test.sql` (68 checks),
browser test `e2e/messages.mts` (24 steps; re-runnable without a reset because it tags its own messages and nothing is ever deleted).

---

## Waiting on others (My Desk, D5)

A plain way to say "this booking (or inquiry) is stuck, and here is who it is waiting for", so it stops looking like the employee's overdue work.

- **A mark on a booking or an inquiry.** On the record's page, the **Waiting on** panel: choose a **team member**, **Management**, or
  **someone outside the team** (written by name: a hotel, the customer…), add an optional note (300 characters at most), press **Mark as waiting**.
- **One open mark per record.** Marking again **replaces** it; the earlier mark stays under **Earlier marks** with who set it and when.
  **No longer waiting** clears it (optionally with a note). Nothing is ever edited or deleted, so it is a permanent record.
- **Who may mark and clear:** a booking: Admin, Reservations, Operations; an inquiry: Admin, Reservations. The read-only **Inspector** sees the marks
  but not the form. Marketing and Photo Editor see none. An inquiry's marks are hidden from Operations (they cannot open inquiries).
- **A team member's name is copied by the database** from the staff list (and must be an active person); it is never typed.
- **A finished record cannot be marked**, and a mark on a record that has since been completed, cancelled, closed or booked disappears from My Desk
  (the page keeps the history).
- **My Desk** lists them under **Waiting on others**, never as overdue work: each person sees the marks they set; Admin and the Inspector see everyone's.
  Two things are also shown there without anyone marking them: a quoted booking with no deposit (waiting on the customer) and photos still with the
  Photo Editor (waiting on the editor, for Reservations, Admin and the Inspector). **See all** opens the full list.
- No message is sent to the person who is waited on (use Messages: the booking and inquiry pages have a link). All of it is enforced in the database:
  people cannot write the waiting table directly, only through the mark and clear functions.

Migration `021_waiting.sql` (additive: one table and three functions), rules test `supabase/tests/021_waiting_test.sql` (95 checks),
browser test `e2e/waiting.mts` (19 steps; re-runnable without a reset because it makes its own booking and inquiry each run).

## Team workload (My Desk, D6)

**Admin only.** My Desk → **Team workload** (also under Admin's quick actions). It answers "who is carrying what, and what has been stuck for too long",
so work can be shared out. It changes nothing and has no buttons that act.

- **By team** (Admin, Reservations, Operations, Marketing, Photo Editor) and **By person**: open work, how much of it is late, how many records are
  marked "waiting on someone", the oldest late item, and the hours logged this week next to the hours expected so far.
- "Open work" is the person's own open inquiries, tasks assigned to them and tasks for their department. A "waiting on" mark is **not** counted as
  open work (it is shown separately as Waiting), so a person is not penalised for something that is stuck on someone else.
- **Inquiries nobody owns yet** are counted once, under the teams, with how many have a late follow-up.
- **Delayed handovers**: a booking or inquiry that is still open and has been marked "waiting on" for 7 days or more, longest first, each linking to the record.
- **No ranking, on purpose.** Everyone is listed A to Z, never by load, and nothing is scored. Hours are only explicit check-ins (see Attendance),
  shown for information; expected hours are 7 hours for each working day so far this week (the day-off setting applies).
- Only Admin can open it (anyone else is sent back to My Desk), and the numbers are read through each person's own session, so nothing
  is shown that the database would not already allow Admin to read. If a part cannot be read, a red note says which, rather than showing zero.
- Limits: teams are by role (there is no separate department column on the attendance list); inactive people are not listed; the Inspector has no hours.

No migration. Browser test `e2e/workload.mts` (11 steps; re-runnable without a reset; the numbers on the page are compared with the database).

## Lead analytics (Phase 10)

**Admin and the Inspector, read only.** My Desk → **Lead analytics**. How many inquiries arrived, where they came from, what became a booking, why
the rest were lost, and how fast the team answered. It changes nothing.

- **Range and owner:** pick From, To (by the date the inquiry was received; the last 90 days by default, 366 days at most) and an owner (everyone,
  nobody yet, or one person). A date that does not make sense is replaced and the page says so.
- **What happened:** inquiries, became a booking (the booking is confirmed or completed), lost (the inquiry was closed with a reason, or its booking was
  cancelled), still open. **Conversion = booked ÷ (booked + lost)**, shown with its counts ("20 of 35 finished"). Open inquiries are left out and
  shown beside it, so a recent range is not unfairly low. Fewer than 10 finished inquiries prints **"too few to compare"** and no percentage; none at
  all prints **n/a**.
- **By source, by service asked for, by owner**, each with booked / lost / open and the same rule. Sources and services are grouped ignoring capital
  letters; a missing one is its own "Not recorded" row. **Owners are listed A to Z, never ordered by results** ("Nobody yet" last): this is not a league table.
- **How fast** (the middle value, so one slow inquiry does not distort it): inquiry to first answer (only inquiries with an arrival time; a follow-up
  logged *before* the arrival time is "not recorded", and unanswered ones are counted), inquiry to quote, inquiry to confirmed. A booking from before
  timestamps were kept, or an order of times that cannot be right, is counted as **not recorded**, never as 0.
- **Why inquiries were lost** (the closing reason, or "Booking cancelled") and **follow-ups logged** per person in the range (A to Z; counts of
  contacts, not a measure of quality).
- **No money.** Value, cost and profit are not calculated: how currencies are handled has not been decided. When it is, financial analytics will be
  added as its own section.
- If a read fails, or the range holds more inquiries than the page reads (3000), a red note says so instead of showing a number as complete.
- Limits: everything is as complete as what was recorded (the arrival time is optional on the form); conversion counts a lead at the moment the page
  is opened; the Reservations team does not see this page (management = Admin only; the Inspector reads).

No migration (everything is read through each person's own session). Browser test `e2e/analytics.mts` (14 steps; re-runnable without a reset: it makes
one inquiry of its own and closes it; the page's totals are compared with a separate count from the database).

---

## Booking PDFs (Phase 11)

Two documents, both on the booking page as **real links** (they open the PDF; nothing pretends):

- **Customer itinerary (PDF)** — what you can send a guest: the reference, the experience, the guests, the guest's **name** (nothing else about them),
  then each day with its place, written plan, pickup time and place, and its activities in time order (cancelled activities are left out).
  **For Admin, Reservations and Operations only**; there is no link on a cancelled booking and a cancelled booking has no itinerary to send.
- **Operations sheet (PDF, staff only)** — the working paper for the day: customer and phone, special requests, booking and operations notes, per day
  the pickup, who is assigned, driver and guide, day notes, each activity with its instructions and the supplier's name and phone. Marked
  "INTERNAL — STAFF ONLY" on every page. For everyone who can read bookings (Admin, Reservations, Operations, Inspector).
- **No money on either.** No price, deposit, balance, cost or profit: how currencies and balances are handled has not been decided.

**How the customer copy is kept clean.** It is not the sheet with things hidden. Its only source is a database function (`ee_customer_itinerary`,
migration 022) that selects *only* the fields above, checks the caller's role itself, and refuses a cancelled booking. The code then copies only the
named fields again, so even a field added to the function later would not reach the page. The browser test fills a booking with "secret" notes, names,
phones, a price and a link and checks none of them is in the customer PDF.

- **Arabic and accents:** the PDFs carry their own fonts (Noto Sans and Noto Naskh Arabic, SIL Open Font License, in `fonts/`), so a guest called
  "Sarah محمد علي" prints correctly with no internet access. A character none of the fonts has (for example Chinese) prints as `?` rather than a blank box.
- Safe to download as often as you like; nothing is stored, nothing is emailed. Files are named `EE-0042-itinerary.pdf` and `EE-0042-operations-sheet.pdf`.
- **Not in this version (decided on purpose, ask if you want them):** the company's contact line or logo (not known, so not invented), an "included /
  not included" list (the booking has no such field), prices, sending by e-mail or WhatsApp, and the guest's own language (English only).

Migration `022_customer_itinerary.sql` is additive (one function; no table or row touched); its rules test is
`supabase/tests/022_customer_itinerary_test.sql` (36 checks). Browser test `e2e/pdf.mts` (16 steps; makes its own booking, re-runnable) reads the PDFs
with `pdftotext`.

## The register (replaced)

> The Register tab was replaced by **Completed Services** (work done), **Leads** (work in progress and confirmed) and the
> **Calendar** (what is scheduled). This section describes the old list for reference; the animal counts, source and
> photo-delivery fields it described still live on the booking page and still show on Completed Services.

The old Register was in the menu for everyone. It is the handwritten Photoshoot Checklist, built from the bookings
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

| | Admin | Reservations | Operations | Marketing | Inspector | Photo Editor |
|---|---|---|---|---|---|---|
| See bookings, Today, dashboard | yes | yes | yes | **no** | yes | no |
| Add customers, correct details, archive, merge (Customers tab) | **yes (Admin only)** | no | no | no | no | no |
| Fill in empty customer details, add customer notes | **yes (Admin only)** | no | no | no | no | no |
| See a customer through their own lead or booking | yes | yes | yes | no | yes | no |
| See prices on a customer profile | yes | yes | no | no | yes | no |
| Export customers to Excel / CSV | **yes** | no | no | no | no | no |
| Create bookings, change prices and deposit | yes | yes | no | no | no | no |
| Add / remove / re-date a day | yes | yes | no | no | no | no |
| Pickup time, pickup place, assignment, driver, guide, day notes | yes | yes | **yes** | no | no | no |
| Crew notes on a booking | yes | yes | **yes** | no | no | no |
| Mark a booking Completed | yes | yes | **yes** | no | no | no |
| Cancel a booking (needs a reason) | yes | yes | no | no | no | no |
| Follow-up list (see, add, edit, record follow-ups, close, convert to a booking) | yes | yes | **no** | no | read only | no |
| See the register | yes | yes | yes | no | yes | no |
| Mark photos Delivered / Pending, set camels, horses, running horses | yes | yes | **yes** | no | no | no |
| Change a booking's source | yes | yes | no | no | no | no |
| Manage the team (including job titles) | **yes** | no | no | no | no | no |
| Leads tab | yes | yes | yes | no | read only | no |
| Completed Services | yes | yes | yes | restricted | yes | restricted |
| Record a service day as completed | yes | yes | yes | no | no | no |
| Reopen a completed day (with a reason) | **yes** | no | no | no | no | no |
| Home page: see announcements meant for them, their own achievements, the next meeting; take and hand in missions; keep private notes; send and follow their own suggestions; set their own photo | yes | yes | yes | yes | yes | yes |
| Daily objectives (My Desk): see their own and tick them | yes | yes | yes | yes | yes | yes |
| Home page: write the vision, write/publish/pin/archive announcements, schedule or cancel meetings, award achievements, create missions and review them, review suggestions and decide to publish them, assign suggestion bonuses; create and close objectives | **yes** | no | no | no | no | no |
| Read another person's private notes or private suggestions they did not send to you | **nobody** (notes) / Admin only (suggestions) | no | no | no | no | no |

**Nobody can delete a customer or a booking.** Customers are *archived* (or *merged*), bookings are *cancelled with a reason*, so the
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
   For someone in marketing, pick the **Marketing** role: they can search customers, fill in details that are still empty
   and add notes, and see a customer's trip list without prices — but not bookings, the register, or the export.

To remove access, untick **Can sign in** on the Team page. (Website customers also have logins in the same Supabase
project; they can sign in here but see nothing and are shown a "no access" page. They are not staff.)

## Backups

- **Nothing existing was replaced or changed.** The original website and the earlier OS drafts are untouched on their own
  branches. Their final commits at the time this was built:
  - website production: `e7e54a4`
  - earlier simplified OS: `c513484`
  - earlier larger OS design: `b0dbec5`
- **The database:** Supabase keeps automatic backups on paid plans. On the free plan, take a copy yourself before relying on
  this for real work: Supabase → Database → Backups, or export the eight tables (the register and customer list are views, so there is nothing extra to back up) (`ee_clients`, `ee_bookings`,
  `ee_booking_days`, `ee_staff`, `ee_leads`, `ee_lead_followups`, `ee_customer_notes`, `ee_customer_changes`) as CSV from the Table Editor.

## Before you start using it

- **Rotate the old secret key.** A Supabase `sb_secret_…` key was pasted into a chat earlier. Anyone who saw it has full
  access to the database. In Supabase → Project Settings → API Keys, create a new one and revoke the old one. This app
  does not need it, but the website might, so update the website's Vercel variable at the same time.
- Make a few real test entries, then archive the test customers (bookings can be cancelled with the reason "test").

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
- **The old Register browser test (48 steps, `e2e/register.mts`) was retired** when the Register tab was replaced. It tested
  a page that no longer exists. Its booking-form, animal-count, source-lock and Operations-limit checks are covered by
  `e2e/phase1b.mts`, `e2e/phase5.mts` and the database rules tests; its list and date checks are replaced by
  `e2e/services.mts` (Completed Services and the Calendar) and `e2e/nav.mts` (Leads).
- **Navigation, Completed Services and Calendar (`e2e/nav.mts`, `e2e/services.mts`, `supabase/tests/017_customers_test.sql`,
  `supabase/tests/018_completion_test.sql`):** the menu by role; direct addresses and the database refusing non-admins for
  Team and Customers; Leads' two views, deposit flag and filters; Follow-ups inside My Desk linked to the original lead;
  per-day completion with partial completion, the future-day refusal and Admin reopen; Completed Services listing only
  finished work; the Calendar showing only confirmed services, operational warnings, rescheduling and cancelling; phone
  width on every new screen. Rules tests: 53 checks (017) and 46 checks (018). Offline checks: 607.
- **The customer rules, in the real database:** 176 checks (`supabase/tests/004_customers_test.sql`) as a stranger, a
  website customer, switched-off staff, Marketing, Operations, Reservations and Admin: matching uses phone, WhatsApp,
  email and social handles and never the name; Marketing and Operations can fill empty details and add notes but cannot
  change a filled one (including a forged update); history and notes cannot be edited or deleted; Marketing sees a trip
  list with no prices; merging keeps every booking, note and history line; only admin and reservations can merge. Six
  deliberate breaks of the database rules were each caught.
- **The customer screens in a real browser, against the real database:** 36 steps (`e2e/customers.mts`) — the short
  form, duplicate prevention by phone, Instagram, email and name-only (a same-name stranger is *not* blocked), "Different
  person", progressive updates with unverified marks, notes and the history timeline, a booking on the same profile
  turning it to Booked, search and every filter, follow-ups joining the same profile, merge, the Marketing and Operations
  limits (page and database, plus a forged form), archive and restore, CSV and Excel export (formula guard, filters, never
  cached, admin only, 401/403), a 375px phone screen, signed-out access and the old `/clients` addresses. The 25 booking,
  35 follow-up and 48 register steps were re-run on the final code and all pass. All test data and test accounts were
  removed afterwards.
- **The Home rules, in the real database:** `supabase/tests/005_home_test.sql` ran 243 checks as a stranger, a website
  customer, switched-off staff, Marketing, Operations, Reservations and Admin. 241 passed. The other 2 tried to delete a
  photo file with plain SQL, which Supabase never allows for anyone, so they tested nothing real; I removed them and did
  not re-run the file afterwards. They cover: who sees which objective, announcement and mission; ticking only your own;
  the place limit on missions; the approval and bonus steps; admin-only writing; nobody writing claims directly; job
  titles; and photos only inside your own folder.
- **The Home page in a real browser, against the real database:** 30 steps (`e2e/home.mts`) — sign-in lands on Home,
  greeting, name and department from the account, the same quote for everyone, vision writing and viewing, job titles,
  photo upload (shrunk to 400 by 400, a small JPEG, private), objectives for company, department and one person with
  each person seeing only theirs, ticking and unticking with the management count, announcements by audience with
  important ones standing out, a full mission cycle (interested, take, the limit, hand in, send back with a note,
  approve, bonus paid), events, role-based quick links, the dashboard still at `/`, a 375px phone with one column and no
  sideways scrolling, and an employee's attempts to write straight to the database being refused. Proven by breaking the
  code: the management check removed on two actions, the greeting boundary moved, the quote taken from chance, decimals
  allowed in a bonus (all five caught by the offline checks), and in the browser the page treating everyone as
  management, the important style removed, and Marketing given the bookings links (each caught). All test data, test
  accounts and test photos were removed afterwards.
- **Offline safety checks:** 320 checks (`npm run check`) on dates (including Cairo time), money, roles, redirects,
  phone/email/handle matching and search, fill-only updates, the export (formula guard, cancelled bookings left out of
  totals), "every action checks the login", "no secret key", and the database's security settings.
- **Proven by deliberately breaking the code (mutation tests):** 20 offline breaks — 18 were caught by a check; one
  turned out to change nothing visible, and one slipped through (removing the signed-out 401 guard on the download), so
  that check was tightened and the break is now caught. In the browser, five more breaks were each caught by the step
  meant for them: the duplicate check ignoring the phone number, the download open to every role, prices shown to
  everyone, the spreadsheet formula guard removed, and the follow-up form losing its drop-down choices after a match
  appeared. Every break was undone afterwards and the final code re-tested.

## Honest limits of version one

- **Not tested on a real phone or on the live Vercel deployment** — only in a desktop browser simulating a phone, locally.
- Pickup times are plain times (no time zone); dates use Cairo time for "today".
- One person editing the same booking at the same moment: last save wins.
- No file uploads (itineraries are a link), no emails or WhatsApp sending, no payments, no reports.
- Prices are in US dollars only.
- Fady Farag has no access yet (needs a login, see above).
- Home: the quotes are written by us and are not attributed to anyone; the vision text is blank until management writes it; bonuses are whole Egyptian pounds and nothing is paid by the app, it only records that management paid; the Home pages and photo upload have not been tried on a real phone or on the live site.

## Ideas for later (not built — decide together after you have used it)

Animal costs and a supplier report (once prices are known); a separate Photographer field if "Assigned to" is not enough; camel/horse counts on the Today view; importing the team's monthly sheets into Customers (needs a one-off review of the repeats first); a manual "inactive" flag or a not-contacted-for-90-days rule;  an itinerary or document attached to a booking; a printable day sheet; a driver/guide list instead of
free typing; a payments log; WhatsApp message templates.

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
npx tsx e2e/nav.mts                  # menu by role, Admin-only Team/Customers, Leads, Follow-ups in My Desk; needs all six test logins
npx tsx e2e/services.mts             # Completed Services and the Calendar (per-day completion); needs all six test logins
npx tsx e2e/customers.mts            # customer database browser test, needs e2e-admin@, e2e-res@, e2e-ops@ and e2e-mkt@ (a Marketing login)
npx tsx e2e/home.mts                 # Home page browser test, same four test logins
npx tsx e2e/phase3.mts              # history, needs e2e-res@, e2e-ops@, e2e-insp@, e2e-mkt@ and e2e-photo@
npx tsx e2e/phase4.mts              # tasks and calendar, needs all six test logins
npx tsx e2e/phase5.mts              # photo delivery, needs all six test logins
npx tsx e2e/creator.mts             # who created each record, needs all six test logins
npx tsx e2e/messages.mts            # messages (send/read/mark read, links, privacy, Inspector), needs all six test logins; re-runnable
npx tsx e2e/waiting.mts             # waiting-on marks (mark, replace, clear, roles, finished records), needs all six test logins; re-runnable
npx tsx e2e/workload.mts            # Admin team workload (A to Z, numbers match the database, Admin only, phone layout), needs all six test logins; re-runnable
npx tsx e2e/pdf.mts                 # booking PDFs: customer copy has no secrets or money, sheet is staff only, Arabic name prints, who may download, phone layout; needs pdftotext and all six test logins; re-runnable
npx tsx e2e/analytics.mts           # Admin/Inspector lead analytics (totals match the database, filters, who can open it, phone layout), needs all six test logins; re-runnable
npx tsx e2e/attendance.mts          # attendance (check in/out, Admin corrections, Inspector read-only), needs all six test logins; re-runnable
npx tsx e2e/phase6.mts              # itinerary and suppliers, needs all six test logins
npx tsx e2e/phase7.mts              # quotes, costs and profit, needs all six test logins
npx tsx e2e/phase1b.mts              # unified inquiry form, Inspector and Photo Editor; also needs e2e-insp@ (Inspector) and e2e-photo@ (Photo Editor)
```

- Next.js 16 (App Router; `src/proxy.ts` replaces middleware; `params` and `searchParams` are Promises).
- All database access is server-side, as the signed-in person (Supabase Auth cookies). Row-level security, triggers and
  `SECURITY DEFINER` functions in `supabase/001_schema.sql`, `002_followups.sql`, `003_register.sql`, `004_customers.sql`, `005_home.sql`, `006_next_action.sql`, `007_departments_roles.sql`, `008_unified_intake.sql`, `009_lead_owners.sql`, `010_history.sql`, `011_tasks.sql`, `012_photos.sql`, `013_creator.sql`, `014_itinerary.sql` and `015_money.sql` (run in order) are the real permission system; `src/lib/roles.ts` only
  decides what the screens offer, and `npm run check` keeps the two in step.
- If the app server runs somewhere that needs an outbound proxy, start Node with `NODE_USE_ENV_PROXY=1`.
