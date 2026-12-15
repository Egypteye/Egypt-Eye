# Navigation, Leads, Calendar and Completed Services: architecture assessment

Status: written before the build. Updated at the end of each stage (see the "Built" notes).

## 1. What the app is today (from the code, not from memory)

| Today | Where | Notes |
|---|---|---|
| Nav: Home, My Desk, Follow-ups, Today, Bookings, Register, Suppliers, Customers, Photos, Calendar, Tasks, Team | `src/app/(app)/layout.tsx` | Same list for every role, filtered by `roles.ts` |
| Follow-ups | `/followups` over `ee_leads` + `ee_lead_followups` | A lead links to its booking through `ee_leads.booking_id` |
| Bookings | `/bookings` over `ee_bookings` | statuses `inquiry, quoted, confirmed, completed, cancelled` |
| Today | `/ops`, one service day at a time | has the "Mark whole booking completed" button |
| Register | `/register` | lists bookings of **every** status by service date |
| Calendar | `/calendar` (month, week, list) | confirmed services, tasks, events, follow-ups, birthdays |
| Customers | `/customers` | every staff role except Photo Editor can open it; Marketing can read every customer row |
| Team | `/team` | already Admin only (page and actions and database functions) |

### Key findings

1. **Completion is recorded at booking level only.** `ee_bookings.status = 'completed'`. A service day (`ee_booking_days`) has no completion state, and the activity rows in `ee_day_items` have `planned/ready/done/cancelled`, which is about preparation, not about the guest's trip. So "one activity finished" can never be read as "booking completed", and today there is also no way to say "day 1 of 3 is finished".
2. **A computed lead stage already exists** (`leadStage()` in `src/lib/leads.ts`: new, conversation, itinerary, quoted, deposit, confirmed, in_service, completed, lost, cancelled). It reads the lead and its linked booking. It is the right basis for the Leads page, so no new status column is needed.
3. **Confirmation is a manual status, not a database-enforced deposit check.** A person sets a booking to `confirmed`; the screens show a hint when no deposit is recorded, but the database does NOT refuse confirming with deposit 0. Whether it should is the pending business rule (kept pending on your instruction). Leads therefore never confirm anything: it reads the status, and flags a confirmed booking with no deposit as "No deposit recorded" instead of hiding or refusing it.
4. **Customer data is exposed wider than the brief wants.** `ee_clients_select` allows any "reader" role, including Marketing, to read every customer. Customers is a page, but the real protection has to be the row policy.
5. **Duplicate detection (`ee_find_customer_matches`) runs as the caller.** If customers become invisible to Reservations, a duplicate could slip through unseen. It has to run with the owner's rights and return only the contact details the employee has just typed in.
6. **The calendar already links to bookings** (`/bookings/<ref>`) and already shows confirmed services; it hides services of bookings that are already `completed`.

## 2. Answers to the questions in the brief

| Question | Answer |
|---|---|
| Is "Leads" the clearest name? | It is clear to CRM people. For this team the work is "inquiries and bookings that are not finished", and "Leads" with two clearly labelled tabs (In Progress, Confirmed & Upcoming) is acceptable. The page subtitle says it plainly: "Everything we are working on, from first message to the day of service." |
| "Completed Services" or "Register"? | Completed Services. "Register" suggested a list of everything. The new page lists only finished work. |
| Two tabs or saved views? | Two tabs. They answer different questions ("what do I still have to sell?" vs "what do we have to deliver?") and employees do not have to build or find a view. The filters are shared. |
| Pure booking calendar or a separate operational schedule? | One calendar. Confirmed services are the core; follow-ups, tasks, events and birthdays are optional layers (off by default except events), so the calendar stays about the company's work. |
| Multi-day and partially completed? | A service day gets its own completion mark (migration 018). A booking becomes `completed` only when its last non-cancelled day is completed. The Completed Services list is per completed day, with a "N more days to go" chip while the booking is still open. |
| Confirmed but operationally incomplete? | Computed, not stored: a confirmed future day with no pickup time, no guide or no driver is flagged "Needs: ..." on Leads (Confirmed & Upcoming) and on the Calendar. Same helper, one rule. |
| Reschedule? | Editing the service day moves it on the calendar. The booking, ref and history are the same record. There is no second booking. |
| Cancel? | Status `cancelled` (reason required, already enforced). It leaves Confirmed & Upcoming and the Calendar, and appears under Leads, filter "Closed". |
| Understandable to non-CRM employees? | Plain words in the nav, one sentence under each page title, the same labels everywhere, a "Needs" chip instead of a status code. |

## 3. Research (what the established tools do, and what was useful)

Findings come from the vendors' public documentation. Where a page could not be read in detail this is said.

- **HubSpot**: contacts, leads and deals are different record types; a lead is an early, unqualified interest and a deal is the transaction. Useful: keep **Customer / Lead / Booking separate and linked**, which this app already does.
- **Odoo**: the contact is a separate record from the opportunity; the pipeline is a kanban by stage, with won, lost (with a reason, restorable) and a calendar as just another view of the same records. Useful: **a calendar is a view, not a second database**.
- **Pipedrive**: highlights deals that have had no activity for N days ("rotting"). Useful: the "overdue / delayed" filter on Leads.
- **Zoho CRM**: profiles decide which modules and fields a person can use; the role hierarchy decides whose records they can see. Useful: **menu visibility and record visibility are separate controls**; both must be enforced.
- **Salesforce**: tab visibility and object permissions are separate, and the most restrictive wins. Useful: hiding a tab is a convenience, the object permission is the protection.
- **monday CRM and Freshsales**: duplicate handling is mostly "flag for review". Not enough detail was found to compare Freshsales. Useful: **review before merge**, which the app's merge flow already does.
- **Travel and tour software** (Bókun, FareHarbor and similar): only marketing-level descriptions were found, not stage-by-stage workflows. Nothing is claimed beyond: inquiry, quote, deposit, confirmed, delivered is the common shape, which matches the lifecycle in the brief.

Patterns adopted: separate linked records; computed stage rather than a new status; calendar and completed list as views of the booking records; admin-only areas protected in the database as well as hidden; system-generated work lists (already in My Desk); flag, do not auto-fix, incomplete information.

## 4. Decisions

### 4.1 Navigation (all roles see the same labels in the same order)

`Home · My Desk · Team · Customers · Completed Services · Leads · Calendar`, then a quiet second group `Photos · Suppliers · Tasks` so that nothing useful is lost. Home is the personal landing page and is not one of the six.

Visibility: Team and Customers appear for Admin only. Leads, Completed Services and Calendar follow the access each role really has in the database:

| Role | My Desk | Team | Customers | Completed Services | Leads | Calendar |
|---|---|---|---|---|---|---|
| Admin | full | yes | yes | full | full | full |
| Reservations | yes | no | no | full | full, edits | full |
| Operations | yes | no | no | full | read, marks completion and operations notes | full |
| Inspector | yes | no | no | full, read-only | read-only | read-only |
| Marketing | yes | no | no | restricted (no money, no notes, first name only) | **hidden: no database access to leads or bookings** | restricted (no customer names beyond first name) |
| Photo Editor | yes | no | no | restricted (photo status only) | **hidden** | no |

Marketing and Photo Editor do not get Leads. The brief says "all employees", but the database today gives these two roles no access to leads or bookings and the brief also says not to weaken data protection. This is flagged as a decision for the owner.

### 4.2 One underlying record, several views

```
Customer (ee_clients) 1 --- n Lead (ee_leads) 0..1 --- 1 Booking (ee_bookings) 1 --- n Service day (ee_booking_days) 1 --- n Activity (ee_day_items)
```

- **Leads / In Progress**: a lead or booking whose computed stage is new, conversation, itinerary, quoted or deposit.
- **Leads / Confirmed & Upcoming**: stage confirmed or in_service (status `confirmed`, deposit received, not every day completed).
- **Calendar**: service days of bookings with status `confirmed` or `completed` (completed shown in a quiet style).
- **Completed Services**: service days with `completed_at`, plus days of bookings already `completed` before this change (covered by the same query, so no history is rewritten).
- One row per lead-or-booking on Leads: a lead that has a booking appears once, as its booking.

### 4.3 Customers become Admin only, in the database

Migration 017 (additive; policy changes only):
- `ee_clients` select: Admin sees all. Reservations, Operations and Inspector see **only customers attached to a lead or booking they can already read**. Marketing and Photo Editor see none.
- Customer notes and customer history: Admin only.
- Customer writes: Admin only (a Reservations employee still creates customers through the intake form, which runs with the owner's rights, and still edits the contact fields on the lead).
- `ee_find_customer_matches` becomes security definer (returns the same few columns, only for the contact details typed in) so duplicates are still caught.
- `ee_birthdays(from, to)` (new, security definer): name and birthday only, for Admin, Reservations, Marketing and Inspector, so the calendar birthday layer does not need table access.

What this costs, and is reported rather than hidden: Marketing can no longer fill in missing customer details; Reservations can no longer correct a customer profile (Admin does, or Reservations edits the lead's contact fields); merging stays Admin only.

### 4.4 Follow-ups inside My Desk

The Follow-ups tab disappears. My Desk gets a Follow-ups section for Reservations (and Admin and Inspector, read-only for the last): Overdue, Due today, Upcoming, Unplanned. Rows are the same `ee_leads` records. Logging a follow-up, rescheduling or closing uses the existing actions and the existing history table. The detail page (`/followups/<id>`) is kept, the list page redirects to My Desk.

### 4.5 Google Calendar

See `docs/google-calendar-integration.md`. Short version: it needs a Google Cloud OAuth client created by the owner, so it is **designed but not built**; building screens that cannot work would be fake functionality.

## 5. Safe order of work and rollback

1. Backup (`ee_backup_p9`: staff, clients, bookings, days, leads) before any migration.
2. 017 customers admin-only (policy changes). Rollback: re-apply the 007 policies.
3. App: navigation, redirects, Admin-only pages, Follow-ups into My Desk, Leads.
4. 018 per-day completion (new nullable columns and a guard). Rollback: columns are additive; drop the guard trigger.
5. Calendar and Completed Services.
6. Everything is preview-only. Nothing is promoted to production without the owner's say-so.

## 6. Open decisions for the owner

1. Marketing and Photo Editor: confirm that they do not get Leads (database has no access for them).
2. Marketing can no longer fill in customer details: acceptable, or should Marketing's profile completion move to Reservations/Admin?
3. Reservations cannot correct a customer's master profile any more: acceptable (Admin does it)?
4. Which weekday is the day off, and is it the same for everyone (attendance, still pending)?
5. Google Cloud OAuth client for the calendar import (see the Google Calendar document).

## 7. Built (preview only)

- **Navigation**: Home, My Desk, Team (Admin), Customers (Admin), Completed Services, Leads, Calendar; Photos, Suppliers and Tasks stay as a quieter second group. `src/lib/nav.ts` holds the "which tab is lit" rule; the old addresses (`/followups`, `/bookings`, `/register`, `/ops`) still work and keep the right tab lit.
- **Admin-only Team and Customers**: page layout gate, every server action, and the database (migration 017: policies, notes, history, view, merge). Other roles reach customer information only through Leads and booking pages, a contact card function, duplicate matching for typed details, and birthdays (name and date only).
- **Leads** (`/leads`): two tabs, In Progress and Confirmed & Upcoming, computed from existing lead and booking records (nothing stored). Filters: search, owner, source, service, destination, stage, department, dates, missing information, overdue. A confirmed booking with deposit 0 is flagged, never hidden or refused (pending rule).
- **Completed Services** (`/completed`): a view over service days that carry a completion stamp (migration 018) or whose booking was marked completed the old way. Month navigation, filters, totals counted once per booking, partial completion visible. Marketing and the Photo Editor see a restricted view (first name, ref, service, photo status).
- **Per-day completion**: "Mark this day completed" on the day sheet and the booking page; the booking completes automatically when no open day remains; the database refuses completing a booking that still has future days (applies to Admin too: a rule change). Admin can reopen a day with a reason, kept in the history.
- **Calendar**: Month, Week, Day and List; filters for destination, service type, guide, driver, booking status and "missing details"; services only from confirmed and completed bookings; upcoming, today, not-recorded and completed look different; "!" marks a confirmed day without pickup time, guide, driver or place. Department filter applies to tasks. Photo Editor has no calendar (no booking access). Marketing sees events, tasks and birthdays but no services.
- **Google Calendar**: not built, see the integration document.
