# My Desk — map of the existing OS, plan and build sequence

Rule for every item on My Desk: **an owner, a source record, a status, a next action.**
Work that already lives on a record is *read from that record*, never copied into a second list.

## 1. What exists today (inspected)

| Need | What is there | Gap |
|---|---|---|
| Dashboard | `/` = a booking overview (services today, follow-ups card, week strip, needs-attention, status counts, latest bookings). Marketing is redirected away. | Not personal; no tasks, hours, blocked work or messages |
| Work signals on records | Leads: `next_followup_on`, `status`, `assigned_to` (uuid), `itinerary_status`. Bookings: `status`, `total_cents`, `deposit_cents`, `photo_status`, timestamps. Days: `pickup_time`, `pickup_location`, `assigned_to` (text), `driver`, `guide`, `itinerary`. `ee_day_items` (activities, supplier). `ee_quotes`. `ee_photo_jobs` (6 statuses, editor). Existing "needs attention" rules (deposit recorded but not confirmed; no time/person) | Never combined per person |
| Tasks | `ee_tasks` (Phase 4): department tasks, todo/done/cancelled, optional assignee; **any department member may create them** | No recurrence, no priority, no start date; not "Admin assigns" |
| Attendance | **Built (D3, migration 019)** | Holidays/leave not recorded |
| Messaging | **Built (D4, migration 020)**: one-to-one, optional booking/inquiry link, unread count, explicit mark-read | No groups, no @-mentions, no customer link, no push or e-mail notifications |
| History | `ee_changes` (add-only, has `by_user`, `by_name`, entity, ref, field) | Reusable for Recent Activity as is |
| Names of colleagues | Non-admins cannot read other staff names | Small safe directory function needed (name only) |
| Marketing content records | **None exist yet** (Marketing prototype is Phase 9) | Marketing's system-generated work cannot exist until those records do |
| Approvals | **No approval workflow exists** (pricing, etc.) | Not invented here (see §4) |

## 2. Research (what I took, what I did not)

- **Zoho CRM Workqueue** ([help](https://help.zoho.com/portal/en/kb/crm/sales-force-automation/workqueue/articles/workqueue)): one screen for tasks, meetings, calls, approvals; a manager view of team queues. Zoho's own help and community posts disagree on details, so I borrow only the idea: *one queue, with a manager view*.
- **HubSpot recurring tasks** ([knowledge base](https://knowledge.hubspot.com/tasks/create-tasks)): the next task is created when the current one is completed, deleted or overdue. Community posts report duplicate generation, which is exactly the duplicate problem you want avoided. I therefore **generate no rows**: an occurrence is computed from the schedule and one completion row per occurrence (unique), so duplicates are impossible.
- **Odoo Attendance** ([docs](https://www.odoo.com/documentation/19.0/applications/hr/attendances.html)): explicit check-in/out; only completed logs count; extra hours beyond schedule; a check-in left open too long is flagged and fixed by an edit, not guessed. Odoo's definition of "extra hours" differs between versions, so I define ours plainly (§3, D3).
- **monday.com Workload** ([help](https://support.monday.com/hc/en-us/articles/360010699760-The-Workload-View)): work vs capacity per person, to rebalance. Vendor material; I take only "work vs capacity, for management, no ranking".
- **Salesforce / service desks:** your summary (tasks visible from the home page and from the record; unassigned / overdue / blocked kept separate) is adopted as designed. I did not re-verify it independently.

Not researched in depth: Pipedrive, Odoo Activities, notification practices. I make no claims about them.

## 3. Build sequence (each phase: backup, additive migration if any, rules test, break-it checks, browser test, regression, **preview deploy only**)

| Phase | Scope | Migration |
|---|---|---|
| **D1 (done)** | My Desk page `/desk`: **System-Generated Work** from existing records (per department), priority, aging, owner, source link, due buckets; Quick Actions by role; Recent Activity from `ee_changes`; "my workload" summary. Old dashboard kept at `/` (not deleted), linked as "Business overview". | none |
| D2 (done) | Admin-assigned tasks with Daily / Weekly / Monthly (and one-off): `ee_assignments` (schedule) + `ee_assignment_done` (one row per person per occurrence, unique, history kept). Checklist on My Desk; Admin assign page and completion/overdue view. Existing department tasks (`ee_tasks`) stay and show on My Desk when assigned to the person | 016 |
| **D3 (done)** | Attendance: explicit check-in/out (a login is **not** attendance), today / week / month, expected 7 h × 6 days = 42 h, remaining and extra (display only), corrections kept with history, Inspector read | 019 (was 017; 017 and 018 are now the Admin-only Customers and service-completion migrations) |
| **D4 (done)** | Messaging: one-to-one messages, optionally about one booking or inquiry (only when both people can open it), unread count, explicit mark-read, permanent history, name directory without e-mail. Left out on purpose: customer link (Admin-only data), @-mentions, groups, Inspector access | 020 |
| **D5 (done)** | Waiting on Others: derived where the data exists (awaiting deposit, photos with the editor) plus a small explicit "waiting on" mark on a booking or an inquiry (a team member, management, or someone outside the team, with a note). One open mark per record; a new mark or a clear keeps the old row as history. Left out on purpose: a notification to the person waited on, marks on customers or tasks | 021 |
| **D6 (done)** | Team Workload for Admin: open work vs hours logged per person and per team (by role), aging, delayed handovers (marked waiting 7 days or more). Listed A to Z, no leaderboard, no ranking, no score; waiting marks are shown but not counted as open work; read only | none |

## 4. Where I deliberately differ from, or narrow, the brief

1. **Dashboard is not deleted.** My Desk replaces it in the menu. The old overview stays at `/` and is reachable from Quick Actions, so nothing is silently removed.
2. **Existing department tasks stay.** Phase 4 lets department members create tasks. The brief says only Admin assigns official tasks. I add the Admin-assigned type and keep the old one, and ask you below whether department members should still create their own.
3. **Marketing system-generated work** cannot exist yet (no content/campaign records). Until Phase 9 their desk shows assigned tasks, department tasks, photos ready for them, and birthdays. I will not fake content items.
4. **"Pending approvals"** have no workflow today. I will not invent an approval rule for pricing. Admin's desk shows what really needs a decision (submitted missions awaiting review, unassigned work, overdue items).
5. **Rules I chose for system-generated work** (all in one small file, easy to change):
   - *Follow-up due:* open lead whose next follow-up date is today or earlier.
   - *Needs a quote:* open lead whose itinerary was sent or revised and that has no quote recorded.
   - *Needs a price:* booking (not cancelled) with a total of zero.
   - *Deposit not confirmed:* the existing rule (deposit recorded, still Inquiry/Quoted).
   - *Needs dates:* booking (not cancelled) with no service day.
   - *Day not ready:* confirmed booking, service within 14 days, missing pickup time, pickup place, assigned person, driver or guide (one item per day, listing what is missing).
   - *Needs an itinerary:* confirmed booking, service within 14 days, no itinerary text on any day, no activities, no itinerary link.
   - *Awaiting deposit* (Quoted, deposit zero) is **blocked on the customer**, shown under Waiting, not as the employee's failure.
6. **Priority is computed, not chosen:** from days until the service or days overdue, then raised one level when an item has waited 14 days or more (so old work resurfaces). Urgent / High / Normal / Low.
7. **Owners:** a lead's owner is its assigned person; a booking-level item belongs to its department queue ("Reservations team") until a person is set. Everyone in the department sees the queue; Admin sees all.
8. **Day off:** the brief gives 7 h × 6 days but not which day is the day off. It becomes a setting per person (default Friday). Please confirm.
9. **Messages privacy:** only the sender and recipient can read a message. Admin does **not** read everyone's messages by default.

## 5. Questions that change the design

1. Which weekday is the day off (default Friday), and is it the same for everyone?
2. Should department members still create their own department tasks (as today), or only Admin?
3. Should Admin be able to read all messages (oversight), or only participants (my default)?
4. Home proposal: this brief moves work off Home. Do you approve moving Daily objectives and the Tasks-due card off Home once My Desk exists? (Home itself is unchanged until you say.)


## Status after the navigation work

- D1 and D2 are built and verified (preview only).
- Follow-ups now live inside My Desk (section `#followups`, Reservations/Admin), so the separate Follow-ups tab was removed. See `docs/navigation-architecture.md`.
- Migration numbers 017 (Admin-only Customers) and 018 (per-day service completion) were taken by the navigation work. D3 attendance becomes 019, D4 messaging 020, D5 waiting-on-others 021.
- The test-data reset used between browser suites also needs the Home tables (see the reset list in the README testing notes).

## Phase 10: lead analytics (built after D6)

`/desk/analytics`, Admin and Inspector, read only, no migration. Lead and speed metrics from `docs/os-enhancement-proposal.md` §13 (total, by source / service /
owner, converted / lost / open, conversion with counts and a "too few to compare" rule, times to answer / quote / confirm, lost reasons, follow-ups logged).
**Left out on purpose:** every money metric (confirmed value, cost, profit, margin) because currency handling is still pending; "realised service volume" and
"confirmed bookings by confirmation date" (not lead analytics; the Calendar and Completed Services cover them); no department filter (the owner filter is
the useful one).
