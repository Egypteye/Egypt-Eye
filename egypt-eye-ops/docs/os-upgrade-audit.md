# Egypt Eye OS: upgrade audit (Phase 1)

Written 2026-12-15 from the real source, the live database (read-only queries) and the Vercel deployment list. Nothing here changes a business rule. Items that would are in section 9 and stay unbuilt until approved.

## 0. The finding that explains "my updates don't appear"

| What | Value |
|---|---|
| Repository | `Egypteye/Egypt-Eye`, app folder `egypt-eye-ops/` |
| Working branch | `claude/egypt-eye-os-design-qk2zdv` |
| Latest commit on the branch | `097af4f` (Home redesign) |
| **Address people open: `egypt-eye-ops.vercel.app`** | **pinned to an older build, commit `e64d114`** (moved by hand at the owner's request; later pushes are previews only) |
| Second alias `egypt-eye-ops-egypt-eye-travel.vercel.app` | still on an even older build |
| Branch preview (has every change) | `egypt-eye-ops-git-claude-egypt-eye-os-d-553dbe-egypt-eye-travel.vercel.app` |

So every later phase (Phases 10 and 11, the Home redesign) is in the code and in the preview, and is **not** at the address that is normally opened. This is a deployment fact, not a code defect. Fix: promote on the owner's explicit say-so (production change). Until then this work adds a small **build stamp** (short commit id) in the footer and on the login page, so anyone can see which build they are looking at.

Also seen on the same Vercel project: a deployment marked *production* that failed (`ERROR`) from a different branch (`claude/egypt-eye-travel-website-fckb5t`). It did no harm because it failed, but it shows that another branch can start a production build of `egypt-eye-ops`. Worth the owner checking the project's production-branch setting. Not touched.

`egypt-eye` and `flying-dresses-egypt` fail on every push (known, out of scope by instruction).

## 1. Architecture today

- Next.js 16 (App Router, `src/proxy.ts`), React 19, TypeScript, Tailwind v4, `@supabase/ssr`. No secret key in the app: every query runs as the signed-in person.
- **64 component/page files, about 20,000 lines**; 35 routes (list in section 3); pure rule files in `src/lib` are checked offline by `scripts/check.mts` (820 checks) and 23 browser suites in `e2e/`.
- Security model: staff sign in as themselves; the **database** decides (row-level security, triggers, SECURITY DEFINER functions, column-level grants). `src/lib/roles.ts` only decides what screens offer.
- Layout: one shared shell (`(app)/layout.tsx`): dark green header, horizontal tab strip, one 6xl column. Pages are stacks of white cards.
- Styling: **no theme system.** Colours are the website palette as Tailwind tokens (`ink`, `gold-dark`, `terracotta`, `sand`...) mixed with raw utility colours.

### Database
- Same Supabase project holds three families of tables:
  - `ee_*` (40 tables): the app. All have row-level security on; none is granted to `anon`.
  - Website tables (orders, creators, hotels, game...): not this app's; some are readable by `anon` by design for the public site.
  - `os_*` (about 90 tables) and `ops_*`: the earlier, abandoned OS. Locked (RLS on, no policies, no grants), unused by this app. Left alone.
- Referential integrity checked on the live data (read-only): **0** bookings without a customer, **0** leads pointing at a missing booking, **0** leads without a customer, **0** orphan service days. Foreign keys cover booking→customer, lead→customer, lead→booking, day→booking, costs→booking/day/supplier, tasks→booking/lead/client, quotes→lead, photo jobs→booking, follow-ups→lead.
- **Test data dominates the live project:** 98 of 104 customers and 60 of 65 bookings are `E2E…` rows from my browser suites. This is known and scheduled for the end-of-project cleanup, but it also means any "counts" the owner sees today are mostly test data. Cleanup needs the owner's go-ahead (it deletes rows).
- 3 confirmed/completed bookings have a zero deposit: this is the **pending rule** (warn, do not refuse). Reported, not changed.

## 2. Relationship map (what is connected, what is not)

| From | To | Link today | Gap |
|---|---|---|---|
| Lead | Customer | `ee_leads.client_id` | none |
| Lead | Booking | `ee_leads.booking_id` | none; one-way is enough |
| Lead | Follow-ups, Quotes | `ee_lead_followups.lead_id`, `ee_quotes.lead_id` | none |
| Booking | Customer, Days, Costs, Photo job | FKs | none |
| Service day | Guide, Driver, Vehicle, Supplier | `ee_day_items` → `ee_suppliers` | none |
| Task | Booking / Lead / Customer | `ee_tasks.booking_id/lead_id/client_id` | task lists show no link to the source record (verify in Phase 4) |
| Employee | Tasks, attendance, achievements, notes, suggestions | `ee_staff` / `auth.users` | **no employee profile page**: Team lists people but nothing opens |
| Calendar event | Booking | `href` built in `lib/calendar.ts` | works; keep |
| Customer feedback | anything | **no table exists** | not built; would be a new feature, proposed only |
| Marketing content | anything | **no table exists** | not built; proposed only |
| Global search | all | **does not exist** | to build (Phase 4) |

No duplicated business entity was found. Customers, leads, bookings and service days are distinct and correctly related.

## 3. Pages (35 routes)

Home (`/home`, achievements, announcements[/id], suggestions[/id]) · My Desk (`/desk`, work, assignments, workload, analytics, objectives; `/attendance`, `/messages`) · Team · Customers (list, new, [id], merge) · Completed Services (`/completed`, `/register` redirect) · Leads (`/leads`, `/bookings`, `/bookings/new`, `/bookings/[ref]`) · Follow-ups (`/followups`, new, [id]: reached from My Desk) · Calendar (`/calendar`, `/ops`) · Tasks · Photos · Suppliers · Login · No-access.

## 4. Role × page matrix

Legend: **R** read, **W** read + change, **r** restricted view, **–** no access. "UI" is `roles.ts` and the page guards; "DB" is the live policy or grant. A row is only a *mismatch* where they disagree.

| Page / area | Admin | Reservations | Operations | Marketing | Inspector | Photo Editor | UI = DB? |
|---|---|---|---|---|---|---|---|
| Home | W (manage) | R + own | R + own | R + own | R + own | R + own | yes |
| My Desk | W | W | W | W | R | r | yes |
| Team | W | – | – | – | – | – | yes |
| Customers | W | – | – | – | – | – | yes (017) |
| Customer via own lead/booking | W | R | R | – | R | – | yes |
| Completed Services | W | R | R | r | R | r | yes |
| Leads (In progress) | W | W | – (see note) | – | R | – | **see mismatch 1** |
| Leads (Confirmed & Upcoming) | W | W | W (ops fields) | – | R | – | yes |
| Bookings (record) | W | W | W (ops fields) | – | R | – | yes |
| Prices, quotes | W | W | – | – | R | – | yes |
| Costs / profit | W / W | estimates / – | actuals / – | – | R / R | – | yes |
| Follow-ups | W | W | – | – | R | – | yes |
| Calendar | W | R | R | R | R | – | yes |
| Tasks | W | own dept | own dept | own dept | R | – | yes |
| Photos | W | W | W | – | R | own jobs | yes |
| Suppliers (guides, drivers, vehicles) | W | R | W | – | R | – | yes |
| Attendance / Messages / Waiting / Workload | own + Admin | own | own | own | per 019–021 | own | yes |

Four levels were checked: **navigation** (layout `canSee*`), **page guards** (`requireStaff` + role redirects), **server actions** (every action starts with `requireStaff()`; checked offline by `check.mts`), **database** (RLS + column grants; `ee_leads_select` = admin, reservations, inspector; `ee_bookings_select` = admin, reservations, operations, inspector; `ee_clients_select` = admin, or reservations/operations/inspector via an attached record; `ee_staff_select` = self, admin, inspector).

### Mismatches and stale text found
1. **`canSeeLeads` includes Operations, but `ee_leads_select` does not.** Operations reaches the *Confirmed & Upcoming* view through bookings (allowed), and the database refuses lead rows. This is the intended design from the navigation work, but the code comment and the Leads page should say so; a defect only if Operations is ever shown *In Progress*. Verified by the existing suites; no change needed beyond wording.
2. **Team page help text is out of date:** it still says "Marketing: customer profiles and notes". Since migration 017 Customers is Admin-only. Text fix only (planned in Phase 3).
3. No role has a permission the database does not also enforce. No mismatch in the other direction was found (nothing the database allows that the UI hides in a way that matters).
4. Inspector has no write grant anywhere; the generic read-only rules test covers it (not re-run in this audit; the last run was green).

## 5. Visual and UX findings

| # | Finding | Effect | Plan |
|---|---|---|---|
| V1 | No dark mode and no theme token layer; about 1,000 hard-coded colour uses, **0** `dark:` variants | cannot be themed by changing a setting | tokenise (Phase 2) |
| V2 | Header is a heavy dark-green bar with tabs; reference is a light shell with a compact pill nav and a search/avatar group | looks like a different product from the Home cards | restyle shared layout (Phase 3) |
| V3 | **No global search** | people re-find customers/bookings through the Leads filters | build, role-aware (Phase 4) |
| V4 | No indication of which build is running | the exact confusion in section 0 | build stamp (Phase 2) |
| V5 | Status colours are raw `amber/rose/emerald/sky-100`, not tokens | will break in dark | status tokens |
| V6 | Team page: no employee profile; stale help text | dead end | proposed (needs a decision on what Admin sees per person) |
| V7 | Tasks list shows no link to the source booking/lead/customer | extra searching | Phase 4 (links only, no data change) |
| V8 | All pages share one `max-w-6xl` column | wastes space on wide screens, fine on phone | keep; revisit only for the Calendar |

## 6. Technical risks

- A theme migration touching ~1,000 colour uses can leave unreadable text in a rarely-visited corner. Mitigation: a check that forbids raw colours from coming back, plus screenshots of every page in both themes.
- The browser suites write to the only live Supabase project (no staging). They use `E2E`-prefixed rows. Visual and theme checks in this upgrade are read-only.
- The repo copy of the Home rules test (`023_home_redesign_test.sql`) was patched after its last run and has not been re-run as written.
- Phase 4 browser suite: 2 calendar steps fail because leftover test booking EE-0066 sits in the "tomorrow" lists. Test-data collision, not a product defect; resolved by the cleanup.
- Currency: one currency per booking, USD labels, Home bonuses in EGP. Unchanged and still pending the owner's decision.

## 7. What is preserved

Everything in `docs/navigation-architecture.md` (menu order, Customers and Team Admin-only, follow-ups on My Desk), the booking lifecycle and status meanings, quotes/costs/profit rules, creator-tracking, attendance, messages, waiting, the Home concept.

## 8. Plan (each phase pushed to the preview; honest status at the end of each)

1. **Design system and dark mode** (tokens, per-user theme, no flash, build stamp).
2. **Shared shell and navigation** in the reference's style; Home polish; fix stale text.
3. **Connectivity:** global search (role-aware, database-enforced), record links (task → source, follow-up → lead/customer).
4. **Verification** by role, both themes, desktop and phone; preview check by build stamp.

## 9. Needs the owner's approval before anything is built (business rules, not design)

| Item | Why it waits |
|---|---|
| Currency handling and balance-collection records | financial rules (earlier explicit instruction to keep pending) |
| Confirmed with zero deposit: warn vs refuse | lifecycle rule (3 live bookings are in that state) |
| Reservations correcting customer profiles / merging | employee authority |
| Marketing or Photo Editor getting Leads | access expansion |
| Employee profile page: what Admin sees per person (attendance, tasks, notes?) | privacy and authority |
| Customer feedback and marketing content records | new feature; no table exists |
| Moving the live address to the new build, and checking the Vercel production branch | production change |
| Deleting the 98 test customers / 60 test bookings and the test accounts | destructive, needs go-ahead |
| Vision 2027 wording; quote management by Admin | content decisions |

## 10. Implementation record (what was done, what was verified, what is not)

**Branch** `claude/egypt-eye-os-design-qk2zdv`. Commits: `29f22c5` audit · `86ed2f6` design system and dark mode (migration 025) · `079f115` search, task links, Home grid, Team help text · `88bad9e` search suite and guards · later commits add the test fixes and this record. Preview deployments only; production was not touched.

| Area | Status | Notes |
|---|---|---|
| Design tokens, light/dark/system, per-person saved theme, no flash | **Completed** | `ee_staff.theme` + `ee_set_my_theme()`; server-read cookie; Auto is plain CSS. 13/13 mutation proofs. |
| Shell: light header, pill navigation, build stamp | **Completed** | Menu order and roles unchanged. |
| Home bento: cards no longer stretch to equal height | **Completed** | Concept and content unchanged. |
| Global search | **Completed** | `/search`, header box. Kinds a role is not offered are never queried; database row rules apply on top; no autocomplete and no API route. |
| Task → booking / lead / customer links | **Completed (dormant today)** | Shown only where the role may open the page. No screen creates a task with a source yet, and none of the 7 live tasks has one, so nothing shows until one does. Proven with an E2E task. |
| Stale Team help text | **Completed** | |
| Breadcrumbs / related-record panels | **Partial** | Lead ↔ booking ↔ customer links and "← back" links already existed and are role-gated; no new breadcrumb component was added. |
| Employee profile page | **Proposed** | Needs a decision on what Admin sees per person. |
| Customer feedback, marketing content records | **Proposed** | No tables exist; new features. |

### Verification (all against the one live Supabase project, `E2E` rows only)

- Offline checks: **846 passed, 0 failed** (includes 11 for search; each new guard was broken on purpose and caught).
- Theme suite: 26/26. Every page, every role, both themes legible, no sideways scroll on a phone.
- Search suite: 31/31 (six roles, address tampering, phone, a customer name searched by the Photo Editor and Marketing returns nothing).
- Navigation 27/27 · Home 20/20 · Culture 28/28 · Desk 20/20 · Messages 24/24 · Attendance 25/25 · Waiting 19/19 · Workload 11/11 · Analytics 14/14 · PDF 16/16 · Creator 10/10 · Phase 3 14/14 · Phase 7 17/17.
- **Not passing, and why (none is a code defect found so far):** `assignments`, `customers`, `followups`, `phase1`, `phase1b`, `phase5`, `phase6`, `services` assume an empty database or the pre-navigation menu. The live project holds 98 test customers, 60 test bookings and a second copy of every `E2E Asg …` assignment from an earlier run, so their "list starts empty", "exactly one listed" and "badge is zero" checks fail. Their behaviour is covered offline and by the rules tests, but **it was not re-proven in a browser on this build.** They can be re-run once the test data is cleaned up, which needs the owner's go-ahead.
- The `desk` suite counted forms in the header; the new search box is a form. The assertion now counts forms in the page body (a test fix, not a product change).
