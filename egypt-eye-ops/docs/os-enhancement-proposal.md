# Egypt Eye OS — Major Workflow & Department Enhancement
## Architecture proposal (nothing here is built or deployed)

Status: **for approval.** No code, migration or deployment has been done for this proposal.
Scope: Egypt Eye only. Departments and roles, never personal names.

---

## 0. How to read this

- Every feature is classified: **[HAVE]** already implemented · **[IMPROVE]** exists, needs change · **[NEW]** new · **[ASK]** needs your answer first · **[LATER]** future phase.
- "Verified" means I read the code or migration in this repository. "Assumption" means I did not verify it.
- Things I changed my mind about, relative to your wording, are marked **Recommendation**.

---

## 1. Understanding of the new requirements

One connected system, one source of truth, four departments (Marketing, Reservations, Operations; Sales is foundation only), and a personal working view for each employee.

The seven ideas that carry most of the weight:

1. **Every inquiry becomes a lead**, with its original date and source preserved. One customer may have many inquiries; inquiries are never merged.
2. **One Reservations form** (Customer / Inquiry+Follow-up / Booking+Commercial) that does the find-or-create work behind the scenes and keeps customer, lead and booking as separate records.
3. **Follow-ups move inside the lead.** The standalone Follow-ups tab leaves the navigation.
4. **A single lifecycle decides where a record shows up**, with no manual moving between lists. A booking is confirmed only when the existing rule is met (deposit received).
5. **Four new data areas:** photo delivery, a day-by-day itinerary with a supplier directory, price/cost/profit with history, and attendance.
6. **Two new roles:** Inspector (read-only on everything) and Photo Editor (minimum access, no money).
7. **Computed indicators and small analytics** built on real timestamps, never on manually maintained labels, and never treating missing data as zero.

---

## 2. Understanding of the existing OS (verified against the code)

**Stack and rules.** Next.js 16 app in `egypt-eye-ops/`, Supabase tables `ee_*`, staff sign in as themselves, and the **database** enforces permissions (row-level security, triggers, SECURITY DEFINER functions, column grants). `src/lib/roles.ts` only decides what screens offer. The app holds no secret key.

**Roles today:** `admin`, `reservations`, `operations`, `marketing` (check constraint `ee_staff_role_check`).

**Tables today (migrations 001–006):**

| Area | Tables | Notes |
|---|---|---|
| Staff | `ee_staff` | role, job_title, avatar |
| Customers | `ee_clients`, `ee_customer_changes`, `ee_customer_notes` | `birth_date` already exists; `channels text[]`; `unverified`; `merged_into`; `match_keys`; progressive profile; merge and duplicate matching functions |
| Leads | `ee_leads`, `ee_lead_followups` | many leads per customer already allowed; unique only on `booking_id`; status `open / booked / closed`; add-only follow-up history; `next_action` (migration 006) |
| Bookings | `ee_bookings`, `ee_booking_days` | status `inquiry / quoted / confirmed / completed / cancelled`; `total_cents`, `deposit_cents`, generated `balance_cents`; `photo_status` (`pending`/`delivered`); one row per service day with free-text `guide`, `driver`, `assigned_to` |
| Home | vision, objectives, announcements, missions, claims, events | |
| Views/functions | `ee_register`, `ee_customers_v`, `ee_find_customer_matches`, `ee_merge_customers`, `ee_create_booking_for_lead`, `ee_link_lead_booking`, `ee_log_followup`, `ee_close_lead`, `ee_reopen_lead`, `ee_set_lead_client` | |

**Verified gaps:**
- No attendance, no tasks, no calendar, no birthday display (only the `birth_date` field).
- No currency column, no cost column. Money is integer cents, documented as USD-only.
- No booking change history (customer history exists). Booking status changes have no timestamp of their own.
- Operations cannot change deposits (a trigger enforces it) and sees "To collect" on Today.
- 42 policies in total. Most **select** policies are `ee_role() is not null` ("any staff"). Writes are mostly role-checked, but several write policies also use "any staff" (customer notes insert, avatars, some bookings/days policies). All of these must be reviewed for the two new roles (see §4).
- `ee_leads.name` is `NOT NULL` with a non-empty check. That conflicts with "an incomplete lead can be saved immediately" (see §5, solved without relaxing it).
- A lead's `booked` status means "a booking is attached", not "the booking is confirmed". The label is misleading (see §6).

**What I will NOT rebuild** (Part 1): progressive profiles, duplicate detection and merge, customer activity and change history, booking↔customer relationships, follow-up history, the Operations Today view, the Central Register, and the role-based database security. Everything below extends them.

---

## 3. Proposed four-department structure

**Recommendation: separate two concepts that are currently one.**

| Concept | Purpose | Stored as |
|---|---|---|
| **Role** | What the database lets you do | `ee_staff.role` (permission set) |
| **Department** | Which dashboard, calendar and task list you work in | new nullable `ee_staff.department` |

Roles: `admin`, `reservations`, `operations`, `marketing`, **`inspector`**, **`photo_editor`**.
Departments: `reservations`, `operations`, `marketing`, `sales`, or none.

- Existing staff keep working unchanged: department defaults to their role.
- **Sales** exists only as an allowed department value. No Sales role, tables, workflows or dashboards are created, because creating them would mean inventing Sales permissions.
- **Admin (management)** sees every department and can switch dashboards.
- Inspector and Photo Editor have no department; they have their own single screen.

Each department gets the same four pieces, from the same shared records:

| | Dashboard | Calendar | Tasks | Relevant info |
|---|---|---|---|---|
| Reservations | follow-ups today/overdue/upcoming, no-next-action, leads needing attention | follow-ups, calls, quotations, itineraries | own + department | leads, customers, bookings in progress |
| Operations | Today, next 7 days, missing details, recent changes | confirmed service days, pickups, supplier coordination | own + department | confirmed bookings, itineraries, suppliers |
| Marketing | shoots to cover, content pipeline, birthdays, events | content schedule, birthdays, events | own + department | completed shoots, photo links, reviews |
| Sales | (placeholder) | (placeholder) | (placeholder) | (placeholder) |

Nothing is copied between departments. They are different **views of the same records**, filtered by role and department.

---

## 4. Role and permission matrix

R = read, W = create/edit, — = no access (enforced by the database, not the screen). "As today" means I do not change existing behaviour.

| Data | Admin | Reservations | Operations | Marketing | Photo Editor | Inspector |
|---|---|---|---|---|---|---|
| Customer identity and contact | RW | RW | R (as today) | R (as today) | first name only* | R |
| Customer history/notes | RW | RW | R (as today) | R + marketing notes (as today) | — | R |
| Leads, follow-ups | RW | RW | as today | as today | — | R |
| Booking core (service, dates, guests, status) | RW | RW | R + operational fields (as today) | R (as today) | ref, service date, service type only* | R |
| Selling price, deposit, balance | RW | RW | R (as today; no deposit edits) | as today | — | R |
| **Cost, profit** (new) | RW | **[ASK]** | **[ASK]** | — | — | R |
| Itinerary days/activities (new) | RW | R | RW | R | — | R |
| Suppliers directory (new) | RW | R | RW | — | — | R |
| Photo delivery (new) | RW | RW | RW | R | status, Drive link, notes, editor only | R |
| Tasks (new) | RW all | RW own department | RW own department | RW own department | own only | R |
| Attendance (new) | RW all + corrections | own | own | own | own | R all |
| Staff list | RW | own row | own row | own row | own row | R |
| Home/missions/announcements | as today | as today | as today | as today | — | R |

\* "First name only / minimum fields" is delivered through a **separate restricted function or view**, not by hiding columns on the screen. Postgres column grants cannot separate users who share the same database role (`authenticated`), so a Photo Editor can never be given "some columns" of `ee_clients`/`ee_bookings`. They get **no direct table access at all**, only the function.

**How the new roles are enforced in the database:**

- **Inspector.** Added to every `select` policy. No insert/update/delete policy, no column grant and no SECURITY DEFINER function includes it. A **generic automated test** loops over *every* `ee_*` table and function and proves the Inspector cannot write. This protects against the next table someone adds forgetting it.
- **Photo Editor.** Excluded from every existing `ee_role() is not null` policy via a helper `ee_is_core_staff()`. They read through `ee_photo_queue()` and write through `ee_photo_update()`, both SECURITY DEFINER with their own role check.
- **Policy audit (a required first step).** All 42 policies and all write paths that use "any staff" are reviewed. The change for existing roles is **zero** (I keep today's visibility for admin, reservations, operations and marketing). I am not tightening what Marketing or Operations can see unless you ask.

---

## 5. Lead-to-booking: data model and the unified form

### 5.1 Relationship model

```
ee_staff ──< ee_leads.assigned_to
ee_clients ──< ee_leads            (many inquiries per customer; never merged)
ee_leads ──< ee_lead_followups     (add-only history; gains outcome)
ee_leads ──< ee_quotes             (append-only price versions)  [NEW]
ee_leads ── 0..1 ── ee_bookings    (existing link; unique per booking)
ee_clients ──< ee_bookings
ee_bookings ──< ee_booking_days    (existing, unchanged)
ee_booking_days ──< ee_day_items   (activities)                   [NEW]
ee_day_items ── ee_suppliers       (guide, driver, vehicle, operator) [NEW]
ee_bookings ──< ee_costs           (restricted money table)       [NEW]
ee_bookings ── 0..1 ── ee_photo_jobs                              [NEW]
ee_bookings / leads / clients ──< ee_tasks                        [NEW]
ee_bookings / leads / clients ──< ee_changes (audit history)      [NEW]
ee_staff ──< ee_attendance ──< ee_attendance_changes              [NEW]
ee_bookings ──< ee_marketing_log ──< ee_content_pieces            [NEW, prototype first]
ee_clients.birth_date  → birthdays computed on read (no events table rows)
```

All migrations are **additive** (new tables, new nullable columns, new functions). Nothing is dropped or renamed. A backup schema copy of all `ee_*` tables is taken before each migration (I already do this; `ee_backup_20261214` holds the pre-006 copy).

### 5.2 Lead additions (nullable columns on `ee_leads`)

`assigned_to` (staff), `received_at` (timestamp, optional), `requested_service`, `activity`, `travel_date`, `destinations` (text), `customer_requests` (text), `followup_reason`.
Already there and reused: `platform` (original source), `request_date` (date received), `pax`, `itinerary_status`, `next_followup_on`, `next_action`, `status`, `closed_reason`, `created_at`.

- **`created_at` is immutable** (trigger) and `request_date` is editable (for backdated inquiries). Both are kept, so the original creation date is never lost.
- **Platform is the "original source".** Changes are written to the audit history.
- **Resolves a pending item:** your Part 4 asks for an *assigned Reservations employee*. That is the "lead assignment/ownership" item I had kept pending, so I treat it as now requested. Existing leads get no owner ("unassigned").
- **Touches another pending item:** "source-field consolidation". I propose only this: the lead's `platform` is the original source and a new booking **copies it by default** (no retyping). I do not merge or remove the other source fields. Tell me if you disagree.

### 5.3 Quotes and commercial data (Recommendation: both, not either)

The inquiry estimate and the booking are different facts and must both survive:

- **`ee_quotes`** (append-only, per lead): version, currency, selling price, who, when, note. This is the *original quotation*. It is never overwritten.
- **`ee_bookings.total_cents`** remains the **agreed** price. A booking records which quote it came from, so the difference is visible.
- **`ee_costs`** (a separate **restricted** table): booking, optional activity/supplier, kind (`estimate` or `actual`), label, amount, currency. Cost lives in its own table because column grants cannot hide a column from only some roles. Row-level security on this table decides who sees it.
- **Currency:** a new `currency` column on bookings and quotes (backfilled to `USD`, which is what the README documents; **[ASK]** Q2 to confirm). **No automatic conversion, ever.** Totals are shown per currency. Two currencies are never added together.
- **Estimated vs actual cost:** a booking's cost is the sum of `actual` lines if any exist, otherwise the sum of `estimate` lines, **labelled which one it is**. No cost lines means "no cost entered", shown as a dash and excluded from margin, never as 0.
- **Financial history:** every change to price, deposit, cost or currency writes an old/new row to a restricted history table (`ee_finance_changes`), visible only to roles that may see money. The general history shows only "payment details changed" (no amounts), as already decided for Operations.
- Gross profit = selling − cost. Gross margin % = profit ÷ selling. Both computed on read, only when both values exist in the same currency.

### 5.4 The unified form ("Reservations → New")

One page, three sections, one main button. Mandatory fields: **at least one identifier** (name, phone, email or social username). Nothing else.

| Section | Fields | Notes |
|---|---|---|
| A. Customer | name, phone/WhatsApp, email, social username (stored in `channels`), nationality/country, birthday (optional), other contact | Existing customer: search and pick; section becomes a locked summary card |
| B. Inquiry & follow-up | platform, date received, requested service, activity/tour, travel date, guests, destinations, customer requests, lead status, assigned employee, optional follow-up (toggle → date, next action, reason, notes) | Defaults: platform = last used, received = today, assigned = me |
| C. Booking & commercial | service/product, selling price, estimated cost\*, deposit, currency, booking date, service date, notes | Collapsed by default. \*Only for roles allowed to see cost |

**What the single button does** (one database function `ee_intake(...)`, one transaction, role-checked inside the database):

1. **Customer:** a picked customer is used as is. Otherwise the existing `ee_find_customer_matches` runs. If candidates are found, the form returns them and asks "use this customer / create a new one". It never merges silently. If none, a new unverified (progressive) customer is created.
2. **Lead:** always created, with the original date and platform. If name is blank, the display name falls back to the phone/handle, so the existing `NOT NULL` check is satisfied without being relaxed.
3. **Follow-up:** only if the toggle is on.
4. **Booking:** created **only if section C is opened and at least one field is filled**. It is always created as `quoted`. Never `confirmed`.
5. **Quote v1 and cost estimate:** recorded if a price/cost was typed.
6. If a deposit is typed, it is saved, the booking stays `quoted`, and the existing "deposit entered but not confirmed" hint appears. **A person confirms**, on the booking page, through a confirmation prompt that shows the deposit amount.

A lead at inquiry can therefore never become a confirmed booking through this form. Customer, lead and booking remain three separate rows, linked by ids.

**Automatic intake (website, WhatsApp, Instagram, Facebook, TikTok, email).** I do not assume any of these are connectable.
- **Now:** the form above is the quick manual path. Target: under 30 seconds with only the required identifier.
- **Later, only if reliable:** a website contact form can post into the same `ee_intake` function through a narrowly scoped endpoint. WhatsApp/Meta lead ads need a verified business account and run costs, and you said no inbox, so I would not start there. **[LATER]**

---

## 6. Lifecycle and routing (Recommendation: store two statuses, compute the rest)

You asked for a global status that decides where a record appears. I recommend **not** adding a third stored status. Two already exist and are enough; a third one invites exactly the conflicts you want to avoid.

**Stored (the only sources of truth):**

| Record | Status | Values | Who changes it |
|---|---|---|---|
| Lead | `status` | `open`, `booked`*, `closed` | Reservations/Admin through the existing functions |
| Booking | `status` | `quoted` → `confirmed` → `completed`, or `cancelled` (`inquiry` stays valid for old rows) | Reservations/Admin; Operations only operational fields |

\* Display label change only: `booked` is shown as **"Booking created"**, because it does not mean confirmed. No database change.

**Computed "stage" (shown everywhere, stored nowhere):**

| Stage | Rule |
|---|---|
| New | lead open, no follow-up logged yet |
| In conversation | lead open, at least one follow-up |
| Quoted | booking exists with status `quoted` |
| Deposit entered | quoted and deposit > 0 (the existing hint; a person confirms) |
| Confirmed | booking `confirmed` |
| In service | confirmed, today within the booking's days |
| Completed | booking `completed` |
| Lost / Cancelled | lead `closed` with reason, or booking `cancelled` with reason |

**Three kinds of status that must not conflict (they live in different places):**

| Kind | Where it lives | Values |
|---|---|---|
| Lead/booking lifecycle | `ee_leads.status`, `ee_bookings.status` | above |
| Department task | `ee_tasks.status` | `todo`, `done`, `cancelled` |
| Operational completion | per activity `ee_day_items.status` | `planned`, `ready`, `done`, `cancelled` |
| Photo delivery (separate again) | `ee_photo_jobs.status` | see §9 |

A done task never changes a booking's status. A finished activity never "completes" the booking. Completion stays a human action, with a computed hint ("all service days are done").

**Routing (automatic, because each view is a query on the same rows):**

```
inquiry arrives ─▶ Lead (Reservations dashboard, by owner)
   quoted ─▶ stays in Reservations (deposit hint shows)
   person confirms (deposit received) ─▶ Operations Today / calendar / itinerary
   service days happen ─▶ Operations marks activities done
   photos exist ─▶ Photo Editor queue ─▶ delivered
   completed ─▶ Marketing (content, review, testimonial)
   lost / cancelled ─▶ leaves every active list, stays in history
```

Operations sees a booking **the moment it is confirmed**, with no copying, because the Operations views already filter on `status = 'confirmed'`.

**Confirmation rule: unchanged.** I do not automatically confirm anything. The form, the quote and the deposit field never change status. "Should the database *refuse* confirmation while the deposit is zero?" is the pending "confirmed but deposit is zero" item, left pending (**[ASK]** Q3).

---

## 7. Follow-ups inside the lead

- The **Follow-ups** nav item is removed. The routes stay (so old links and tests keep working) and the page becomes the lead list reached from the Reservations dashboard. Nothing is deleted.
- **Optional per lead:** enabled = `next_followup_on` is set; disabled = empty. Plus owner (`assigned_to`), next action, reason, notes. Already existing: date, next action, notes, add-only history. New: owner, reason, outcome.
- **Outcome on each logged contact** (new nullable `outcome` on `ee_lead_followups`):

| Outcome | What the form asks for | What happens |
|---|---|---|
| Ready to proceed | nothing extra | prompts "Create / link booking" (never automatic) |
| Needs another follow-up | next date and next action required; reason encouraged | new date set |
| Not interested | reason required | closes the lead via the existing close function |
| Waiting for customer response | next date optional | indicator "waiting for response" |
| Other | note required | nothing |

- **History is never overwritten.** Each contact is a new row, as today.
- **Who sees what:** an employee sees leads assigned to them; the whole department list is for management (admin) and for the Inspector. Enforced in the database (row-level security), not only filtered in the screen. **[ASK]** Q4: is "management" admin only?

---

## 8. Department dashboards and calendars

**Dashboards** are queries, not stored data. Each shows counts that link to filtered lists.

*Reservations:* follow-ups due today · overdue · upcoming (7 days) · open leads with no next date · open leads with no next action (already built) · quoted bookings with deposit entered · leads without an owner.
*Operations:* Today and the next 7 days · missing pickup/assignments · recent changes (48 h) · photo delivery waiting.
*Marketing:* shoots this week · content pieces not yet posted · upcoming customer birthdays (next 14 days) · company events.
*Photo Editor:* their queue only (status, ref, service date, Drive link).
*Inspector:* a read-only overview with the same indicators, plus attendance.

**Calendars.** One calendar component, three views: **Month** (desktop), **Week**, and an **Agenda list by day** (phone). I recommend no drag-and-drop in the first version; changing a date opens the record.

The calendar is a **union query**, not a table of copied events, so nothing is duplicated:

| Source | Shown to | Click opens |
|---|---|---|
| `ee_leads.next_followup_on` | Reservations | the lead |
| `ee_tasks` | the task's department | the task / linked record |
| confirmed `ee_booking_days` | Operations | the booking |
| `ee_photo_jobs` due dates | Operations, Marketing | the booking |
| `ee_events` (company events, exists) | everyone | the event |
| `ee_clients.birth_date` | Marketing | the customer profile |

**Birthdays.** Computed each day from `birth_date` (month and day). There are **no event rows**, so there is nothing to duplicate each year. A 29 February birthday is shown on 28 February in non-leap years (assumption, easy to change). It shows the name and a profile link. It runs through the normal read policy, so a role that cannot read customers sees nothing. I do not show **staff** birthdays unless you ask.

**Tasks** (`ee_tasks`): only for work that has **no home on a record** (e.g. "prepare content for Tuesday's shoot"). Follow-ups, service days and photo jobs are *not* tasks; they already live on their records. Fields: department, title, kind, due date (optional time), assignee, status, links to lead/booking/customer (all optional), who created and completed it and when.

**Computed indicators** (Part 12). Every one is a query. None is a stored label.

| Indicator | Rule (on real data) | Click goes to |
|---|---|---|
| Needs quotation | lead open, no quote and no linked booking | lead, quote section |
| Needs itinerary | lead open or booking quoted, `itinerary_status = 'not_sent'` | lead / booking itinerary |
| Needs follow-up | lead open, no `next_followup_on` | lead follow-up |
| Follow-up due today / overdue | `next_followup_on` = / < today (Cairo) | lead follow-up |
| Waiting for deposit | booking `quoted`, deposit 0 | booking payment |
| Deposit entered, not confirmed | `quoted`, deposit > 0 (already built) | booking status |
| Needs operational assignment | confirmed service day within 7 days with no guide/driver (text or directory) | that day |
| Missing pickup details | confirmed day with no pickup time or location | that day |
| Photos being edited / not delivered | photo job status; confirmed, service passed, not delivered | photo section |
| Completed | booking `completed` | booking |

---

## 9. Photo delivery workflow

**One table `ee_photo_jobs`** (one per booking), with its own policies. Fields: booking, status, Google Drive link, assigned editor, editing started, completed, delivered dates, notes.

**Statuses (simplified from your list; Recommendation):**

`Not required` · `Photos pending` (shoot not done / photos not received) · `Waiting for editing` · `Editing` · `Ready for review` · `Delivered`

I merged "Ready for review" and "Ready for delivery": in practice the same person reviews and sends, and an extra state is a state that someone forgets to move. Easy to split later.

- **Separate from the booking status.** A booking can be `confirmed` with photos `Editing`, or `completed` with photos `Waiting for editing`.
- **Compatibility:** `ee_bookings.photo_status` (pending/delivered) is used by the Register and tests. It stays as a **mirror** kept in sync by a trigger (`Delivered` → `delivered`, everything else → `pending`). No existing screen breaks.
- **Dates:** the editor sets status; started/completed/delivered dates are stamped by the database when the status changes (editors do not type them). Drive link is a plain URL; **no photos are stored in the database**.
- **Who:** Reservations/Operations/Admin read and write; Marketing reads; Inspector reads; **Photo Editor** sees only jobs that are not `Not required`, and only the fields listed in §4. They cannot see price, cost, deposit, phone, email or other departments' notes. This is achieved by the restricted function, not by hiding columns.
- **Alerts:** "Photos not delivered" (service passed, status not Delivered) is a computed indicator, shown to Operations and the editor.

---

## 10. Operations itinerary and supplier structure

Built **inside the booking card**, on top of the existing one-row-per-service-day table, so the existing Today view keeps working.

- **`ee_suppliers`** (the directory): name, kind (guide, driver, vehicle, operator, photographer, other), phone, notes, active flag. Retired by archiving, never deleted. One searchable list, no spreadsheet.
- **`ee_day_items`** (activities): belongs to a service day; sort order, title, start time, destination/location, pickup time, pickup location, description, special instructions, operational status (`planned/ready/done/cancelled`), and optional links to a **guide, driver, vehicle and supplier** from the directory. A supplier phone is read from the directory (an override text field is allowed). **Several activities and several suppliers per day** = several rows.
- **Supplier cost** goes in `ee_costs` (linked to the activity and supplier), so it inherits the money visibility rules. It is **not** a column on the activity, so a user who can see the itinerary but not costs can never see it.
- **No mandatory fields** other than the date, which already exists. **Mobile:** one card per day, activities as a stacked list, a one-field "add activity" row.
- **Existing free-text fields** (`guide`, `driver`, `assigned_to`, `pickup_*`) are left alone and still shown. No silent migration; the directory is optional and gradual.
- **Conflict flagged:** Operations cannot see or edit money today, yet supplier cost is an Operations job. Resolution depends on Q1.

---

## 11. Marketing prototype approach (based on your workbook)

**I inspected the real file.** `Egypt_Eye_Workplace_2026.xlsx` (a Marketing workbook, two identical uploads) has one sheet per month plus a "Blank", about 1000 rows × 56 columns each, **one row per client shoot**. I looked at structure and counts only; I did not copy or print customer rows.

**What the sheet actually is:** a shoot log with a content pipeline. Columns, in your own words:

- **The shoot:** Day, Client Name, Number of Guests, Platfrom, Type (Photoshoot, Tour, Flying Dresses, Soul), Photographer, Operator 2, Assist, Photos Link, Whatsapp/"photo link", Notes.
- **Posting:** Posting Status, Paid Reels, IG, Data Collected, FWYK US.
- **Content pipeline:** Idea Reel / Posted, Recap Reel 2 / Posted, Finished Reel 3 / Posted, Trending Reels (Link, Name, Posted), Accepted Collaborations (Link, Posted), Videos, Videos Count, Ideas Video, Video Testimonials, Gifts, Vlog, Engagement Post, Written Reviews, Mentions & Tags, Facebook Travel Page, Operation & Timings, Comments, Points Count.
- **Data quality problems I found:** the Platform list mixes brands and partners (Egypt Eye, Airbnb, Nomads, TripAdvisor, Gaber, Soul, Flying Dresses Egypt, Me5a), and "Type" overlaps with it. Columns such as Paid Reels, FWYK US and Assist are sparse. One early sheet spells a column differently ("FWTK US").

**Approach (prototype first, as you asked):**

1. **Step M0, a clickable prototype with placeholder data only. No database, no real names.** One list view (search, filter by month/type/posting status), one entry form, one detail page. It keeps your terminology: the same labels.
2. **Remove duplicate entry** by *connecting*, not copying:
   - Client Name, Day, Guests, Type, Platform come from the **booking and customer** (a shoot row is a view of a confirmed photo booking).
   - **Photos Link is the photo job's Drive link**, one source, not typed twice.
   - Photographer/Operator/Assist come from the **supplier/staff directory**.
3. **Replace 56 columns with a row per content piece** (`ee_content_pieces`: shoot, kind, status `to do / posted / not applicable`, link, posted date, note). The kinds use your sheet's own names (Idea Reel, Recap Reel, Finished Reel, Trending Reel, Video Testimonial, Written Review, Mentions & Tags …). A new kind is a new row, not a schema change.
4. **Clean the lists.** Platform becomes the booking source. Partner/referrer names (Airbnb, Gaber, Me5a …) become a separate "partner" value. **[ASK]** Q6 on the meaning.
5. **Do not import history yet.** Importing old rows means copying customer names into the OS. I would do that only if you ask and only after the prototype is approved.

I have **not** guessed what *FWYK US*, *Data Collected* and *Points Count* mean. The prototype keeps them as plain labelled fields until you tell me.

---

## 12. Attendance design

**Principle:** attendance is an explicit **Check In / Check Out**. Signing in to the app is **never** attendance.

**`ee_attendance`:** user, `check_in` (timestamptz), `check_out` (nullable), Cairo work date (set by trigger), note, created_at.
- **Times come from the database clock only.** Employees have no way to type a time: no insert/update grant, only the functions `ee_check_in()` and `ee_check_out()`, which use `now()`.
- **One open session per person** (a partial unique index). Checking in twice is refused with a clear message.
- **Several sessions per day** are allowed (breaks, split shifts); a day's hours are the sum.
- **Forgotten check-out:** an open session older than 16 hours (a setting) is shown as **"Open since … needs correction"**. It is **never auto-closed** and **excluded from totals**, so nobody is silently credited hours. Management is told in the dashboard.
- **Corrections** (admin only): `ee_attendance_correct()` and `ee_attendance_add()` require a **reason** and write an add-only `ee_attendance_changes` row (old/new values, who, when, why). The original is never overwritten.
- **Missing attendance** is shown as "no record" and kept distinct from "0 hours".
- **Weekly numbers.** Expected = `ee_staff.weekly_hours` (default 42 = 7 h × 6 days). Worked = sum of closed sessions in the week (Cairo time, using the proper time-zone rules including Egypt's daylight saving, so a session across midnight or a DST change is still correct). Remaining = max(0, expected − worked). Extra = max(0, worked − expected). Percentage = worked ÷ expected.
- **Dashboard widget** (every employee, on Home): `42 h expected · 28 h completed · 14 h remaining · 67%` with a progress bar, plus Check In/Out and "in progress since 09:12".
- **Inspector** reads everyone. **Admin** corrects, with history.
- **Not built:** GPS, IP checks, screenshots, device tracking, idle detection. If you ever want any of them, that is your decision and I will propose it separately.

**What I adopt from Odoo's Attendance** (official documentation): explicit check-in/check-out records, extra hours computed against the schedule, a tolerance concept for small overruns, and manager approval of extra time. **What I leave out for now:** overtime approval workflow, tolerance rules, leave/time-off. Extra hours are displayed, not approved. **[LATER]**
**Questions:** which day does the week start on, which is the weekly day off, and do breaks count? (Q5)

---

## 13. Performance calculation definitions

**Foundation first.** You can only measure what is timestamped. Today the system has lead `created_at`, follow-up history rows (with times), but **booking status changes have no timestamp**. The change history (§15, phase 3) must come before analytics. Anything before it shows **"not recorded"**, never zero.

**General rules:** missing is `n/a`, never 0; every rate shows its count ("12 of 40"); results with fewer than 10 records show "too few to compare"; money is never summed across currencies; the page states which dates and filters were applied.

**Filters:** date range, department, service, employee.

| Metric | Exact definition |
|---|---|
| Total leads | leads with `request_date` in range |
| Leads by platform/service/employee | same set grouped by `platform` / `requested_service` / `assigned_to` (unassigned shown as its own row) |
| Converted | leads in the range whose linked booking is `confirmed` or `completed` (counted at the time the report runs) |
| Lost / cancelled | leads `closed` (with reason) or whose booking was `cancelled` |
| Still open | leads neither converted nor lost, **shown next to the rate** |
| Conversion rate | converted ÷ (converted + lost). Open leads are excluded and displayed, so a recent month is not unfairly low |
| Inquiry → quotation | first quote (or quoted booking) time − lead `created_at` |
| Quotation → deposit | first time `deposit_cents > 0` − quote time |
| → confirmed | confirmation timestamp − lead `created_at` |
| Time in stage | difference between consecutive recorded timestamps; a stage with a missing timestamp is excluded and counted as "not recorded" |
| Confirmed bookings | bookings confirmed in range (by confirmation date) |
| Confirmed value, cost, gross profit, margin % | per currency; profit/margin only over bookings that have both price and cost; shows "n of m bookings have a cost" |
| Volume by service / source | confirmed bookings grouped by service type / copied source |
| Realised service volume | bookings by **service date** (a different question from confirmation date, and labelled as such) |
| Leads handled (employee) | leads assigned to them in range |
| Follow-ups completed | follow-up rows logged by them in range (kind = follow-up) |
| Response time | first logged follow-up − `received_at`. **Only measurable when `received_at` exists and the lead was not backdated.** Otherwise `n/a` |
| Confirmed bookings (employee) | confirmed bookings whose lead owner was theirs |
| Conversion (employee) | shown only with counts and the minimum-sample rule; **no ranking, no league table** |

**Fairness:** employees are compared only on the same lead sources and service mix, or not compared at all. The page defaults to the department view, not the individual one.

**Access:** financial analytics for admin and Inspector (and whoever Q1 authorises). Lead analytics for Reservations management.

---

## 14. Booking PDF export (later phase)

Two documents, built from two different sources so leakage is structurally impossible:

- **Internal Operations PDF:** reads the full itinerary, suppliers, phones, pickups, internal notes. Costs only if the exporting user is allowed to see costs.
- **Customer itinerary PDF:** built from a dedicated database function `ee_customer_itinerary(booking)` that returns **only whitelisted fields** (dates, destinations, activities, descriptions, pickup times/places, inclusions, guest names, the company's contact). It **cannot** return cost, profit, supplier cost, internal notes or staff details because those columns are not in the function. Not a template that hides things; a source that never has them.
- **Rendering:** a server-side PDF library, no browser. **Assumption, not verified:** `@react-pdf/renderer` works on Next 16 and Vercel, and it has weaker support for Arabic text shaping. I will verify before committing to it; if the customer list includes Arabic names the choice may change. **[LATER]**
- A test opens both PDFs' text and fails if any cost or internal-note string appears in the customer one.

---

## 15. Phased implementation plan

Each phase: one additive migration (with undo notes), a backup copy first, a database rules test for every role, a browser test on desktop and mobile widths, break-it proof for key checks, then **your approval before anything is deployed**.

| # | Phase | Delivers | Needs your answer |
|---|---|---|---|
| 0 | **Finish Phase 1** | Deploy the already-built Phase 1 (deposit hint, menu badges, next action); clean test data | your go-ahead |
| 1 | **Foundation** | `inspector` and `photo_editor` roles, `department`, policy audit, generic "Inspector cannot write" test, staff screen | — |
| 2 | **Unified form + leads** | `ee_intake`, new lead fields, owner, outcomes, follow-ups inside the lead, nav change, Reservations dashboard | Q4 |
| 3 | **History and timestamps** | `ee_changes` for bookings/leads, status timestamps, the indicators, Recent Changes for Operations (replaces the old Phase 2) | — |
| 4 | **Tasks and calendars** | `ee_tasks`, Reservations/Operations/Marketing calendars, birthdays | — |
| 5 | **Photo delivery** | `ee_photo_jobs`, Photo Editor view, mirror trigger | Q7 |
| 6 | **Itinerary and suppliers** | directory, activities, mobile cards | Q1 |
| 7 | **Money** | currency, quotes, costs, profit, finance history | Q1, Q2, Q3 |
| 8 | **Attendance** | check in/out, weekly progress, corrections | Q5 |
| 9 | **Marketing** | clickable prototype first, then the build | Q6 |
| 10 | **Analytics** | the §13 metrics | needs phases 3, 7 |
| 11 | **PDFs** | internal and customer PDFs | library check |
| 12 | **Sales foundation** | department value only (already in phase 1) | — |

The earlier plan's **Phase 2** (booking history, Recent Changes, customer timeline) becomes **my phase 3**, and **Phase 3** ("My Work Today", attention indicators) is absorbed by phases 2 and 4. Nothing you approved is dropped.

**Phase 11 (PDFs) — built.** The library check found that `@react-pdf/renderer` handles Arabic correctly (it applies right-to-left ordering itself), so the "weak Arabic support" worry in §12 does not apply; fonts are bundled (Noto Sans, Noto Naskh Arabic, SIL OFL). The customer PDF's whitelist source is the database function `ee_customer_itinerary` (migration 022). Neither PDF carries money (still pending your decision on currency); the company contact line and an "included" list are not included because the data does not exist yet. See the README section "Booking PDFs (Phase 11)".

The order is a suggestion. Attendance (phase 8) has no dependencies and can move forward if it is more urgent for you.

---

## 16. Feature classification

| Feature | Status |
|---|---|
| Customer profile, progressive fields, duplicates, merge, history | **[HAVE]** |
| Many leads per customer, no merging of inquiries | **[HAVE]** |
| Lead follow-up history, next date, next action | **[HAVE]** (Phase 1 committed; not deployed) |
| Operations Today, Central Register, role security | **[HAVE]** |
| Deposit-not-confirmed hint, menu badges | **[HAVE]** (committed, not deployed) |
| Lead ownership / assigned employee | **[NEW]** (resolves a pending item) |
| Lead fields: requested service, travel date, destinations, requests | **[NEW]** |
| Unified Reservations form | **[NEW]** |
| Follow-ups inside the lead, outcomes, owner, reason | **[IMPROVE]** |
| Remove Follow-ups from nav | **[IMPROVE]** |
| `booked` label | **[IMPROVE]** (label only) |
| Department column, dashboards | **[NEW]** |
| Calendars (Month/Week/Agenda), tasks | **[NEW]** |
| Birthday calendar | **[IMPROVE]** (field exists; display is new) |
| Inspector, Photo Editor | **[NEW]** |
| Photo delivery section | **[IMPROVE]** (today: 2-value status only) |
| Day-by-day itinerary, supplier directory | **[IMPROVE]** (today: one row per day, free text) |
| Price per lead and booking, quote history | **[NEW]** |
| Cost, profit, margin | **[ASK]** Q1, Q3 |
| Currency | **[ASK]** Q2 |
| Financial change history | **[NEW]** |
| Indicators on cards | **[IMPROVE]** (two exist) |
| Booking change history | **[NEW]** |
| Analytics | **[NEW]**, after history |
| Attendance | **[NEW]**, **[ASK]** Q5 |
| Marketing system | **[NEW]**, prototype first |
| PDFs | **[LATER]** |
| Automatic intake (website form) | **[LATER]** |
| WhatsApp/Meta integrations | **[LATER]**, not recommended now |
| Sales workflows | **[LATER]** |
| Leave/time-off, overtime approval | **[LATER]** |
| Global search | **[LATER]** (already skipped by decision) |
| Balance collection records, source-field consolidation, "confirmed but deposit zero" | **Pending** by your instruction |

---

## 17. Conflicts between the new requirements and today's system

1. **`inquiry` exists as a booking status** and overlaps the lead lifecycle. The new flow never creates it; it stays valid so old rows are untouched.
2. **Lead `booked` ≠ confirmed.** Label change only.
3. **`ee_leads.name NOT NULL`.** Solved with a display-name fallback, not by loosening the constraint.
4. **USD-only money and no cost.** Additive columns/tables; "USD" backfill needs your confirmation (Q2).
5. **Operations cannot see money but must enter supplier cost.** Needs Q1.
6. **"Any staff" policies.** 42 policies must be reviewed for two roles that must be more restricted. Existing roles' behaviour is unchanged.
7. **Photo status has two values; you want six.** Mirror trigger keeps the old column correct.
8. **Follow-up badges and tests assume the Follow-ups page.** Routes stay; the badge moves to the Reservations dashboard.
9. **Birthdays are personal data.** Displayed only through normal read permissions; optional field.
10. **Lead assignment and source consolidation were pending.** Part 4 asks for the first (treated as approved); the second is handled minimally (default copy only).
11. **Currency/financial rules.** You asked me not to assume. I will not: Q1–Q3 must be answered before phase 7.

---

## 18. Questions (only the ones that change the architecture)

1. **Cost and profit access.** Who may *enter* and who may *see* cost and profit? My default: Admin and Inspector see all; Reservations enters the estimate for their own quotes; Operations enters actual supplier cost; nobody else sees profit.
2. **Currencies.** Which currencies do you quote and collect in (USD, EUR, GBP, EGP …)? My default: one currency per booking, no conversion, totals per currency, existing amounts labelled USD.
3. **Confirmation rule.** Should the database **refuse** `confirmed` while the deposit is 0 (instead of only warning)? My default: warn, do not refuse.
4. **Management.** Is "management" only Admin, or are there department managers who are not Admin? My default: Admin only, with a later "department lead" flag if needed.
5. **Attendance.** Which day does the work week start on, which is the weekly day off, do breaks count, and is extra time just displayed or must it be approved? My default: displayed only.
6. **Marketing workbook terms.** What do *FWYK US*, *Data Collected* and *Points Count* mean, and what are Airbnb, Nomads, Gaber and Me5a (partners/referrers)? Should old rows be imported later?
7. **Photo Editor identification.** First name plus booking reference is my default. Is a full name needed?

I am **not** asking about Sales, PDF libraries, or platform integrations. Those are my decisions to propose, and I propose them above.

---

## 19. Research used

Official documentation consulted for the design; I adapted ideas and did not copy features.

- HubSpot: [lead funnel and sales reports](https://knowledge.hubspot.com/reports/create-sales-reports-in-the-sales-analytics-suite), [stage calculated properties](https://knowledge.hubspot.com/properties/stage-calculated-properties). *Adopted:* analytics rely on automatic "entered/exited stage" timestamps. This is why history comes before analytics.
- Pipedrive: [Calendar view](https://support.pipedrive.com/en/article/calendar-view), [Activities](https://support.pipedrive.com/en/article/activities). *Adopted:* "next activity" per record, overdue flagged and sorted first, managers see team activity. *Not adopted:* drag-and-drop.
- Odoo: [Attendances](https://www.odoo.com/documentation/19.0/applications/hr/attendances.html), [Work approvals and overtime](https://www.odoo.com/documentation/19.0/applications/hr/attendances/management.html), [Activities](https://www.odoo.com/documentation/19.0/applications/essentials/activities.html), [Merge similar leads](https://www.odoo.com/documentation/19.0/applications/sales/crm/pipeline/merge_similar.html). *Adopted:* check-in/out records, extra hours, the colour convention for due dates. *Warning adopted:* do not merge inquiries from the same organisation with different contacts, which matches "never merge separate inquiries".
- Zoho CRM: [birthday workflows (community)](https://help.zoho.com/portal/en/community/topic/birthday-reminder-task), [field-level permissions](https://help.zoho.com/portal/en/community/topic/2-1-control-entity-and-field-permissions-using-profiles). *Adopted:* date-of-birth as a month/day concept. *Not adopted:* a yearly workflow that writes records; my version computes on read, with no records to duplicate.

**Where research was thin (stated so you can weigh it):**
- I found **no official Odoo documentation** for hiding cost and margin on customer quotation PDFs, only third-party add-ons. The customer-PDF design is therefore mine (a whitelist source), not a vendor standard.
- The photo-delivery material I found (HoneyBook, ShootProof, Pixieset) covers galleries and links, **not status workflows**. The photo statuses come from your own Part 9 list.
- Several pages I used were search summaries rather than full-page reads.

---

## 20. What I will not do without approval

Deploy anything, apply any migration, change existing roles' visibility, delete any table, field or record, touch the other Vercel projects, or create a pull request.
