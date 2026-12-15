# Egypt Eye OS — Personal Employee Space
## Design proposal for the Home page (nothing here is built, migrated or deployed)

Status: **for your review.** No code, no migration, no deployment has been done for this proposal.
Scope: Egypt Eye only. Roles and departments, never personal names.
Existing system: verified against the code and the live schema (migration `005_home.sql` and the Home page), not from memory.

---

## 0. How to read this

Sections follow your list of ten. Every feature is tagged:

- **ESSENTIAL**: the concept is not delivered without it.
- **RECOMMENDED**: clearly improves the experience for little complexity. I suggest building it.
- **OPTIONAL / LATER**: worth knowing about; not worth building until the first two groups are in use.

Section 12 lists the few questions that genuinely change the design. Everything else I decided with the defaults stated.

---

## 1. My understanding of the Personal Employee Space

Today's Home is a good start (greeting, quote, vision, announcements, missions, events), but it is still half a **control panel**: it carries *Daily objectives*, the department *Tasks due* card, a *Quick links* grid, and every Admin form sits on the page itself. That is exactly the "another work dashboard" feeling you want to remove.

The new Home answers one question for a person: **"Do I feel welcome and part of Egypt Eye today?"** Not "what work is left?".

Principles I will design to:

1. **About the person, not the pipeline.** No bookings, money, counts, pending work or department metrics on Home. A single quiet link, "Open my work", goes to their department dashboard.
2. **Read mostly, write lightly.** Employees mainly read (greeting, vision, announcements) and occasionally write (a note, an idea). Anything heavy lives on its own page.
3. **Recognition, never ranking.** No leaderboards, points or streaks (see research, §2).
4. **Private means private.** Notes and unreviewed ideas are readable only by their owner (and, for ideas, Admin), enforced by the database.
5. **Admin controls the voice of the company**, from a separate management area, not by editing the employee page.
6. **Reuse what exists.** Staff accounts, roles, announcements, missions, events, avatars and quotes are extended, not duplicated.

---

## 2. Research findings (what I looked at, and what I took from it)

I searched official documentation and credible sources. Where a search returned only vendor marketing or nothing, I say so. I did **not** open whole product manuals, so treat these as pattern sources, not feature specifications.

| Source | What it shows | What I take for Egypt Eye |
|---|---|---|
| **Microsoft Viva Connections**: [dashboard cards](https://learn.microsoft.com/viva/connections/available-dashboard-cards), [audience targeting](https://learn.microsoft.com/en-us/viva/connections/use-audience-targeting-in-viva-connections) | The employee home is a dashboard of *cards*; each card can be targeted to an audience, and admins can preview "as" an audience. | Home as modular cards; our existing audience model (everyone / department / people) already matches. An Admin "preview as department" is a cheap, useful extra. |
| **Viva Engage "Praise"** ([Microsoft support](https://support.microsoft.com/sk-sk/office/eb096f3b-ef81-49d8-9b44-9bec6fe50c3c)) | Praise = choose a colleague, pick an image, write the reason, optionally notify their manager. | A **thank-you note** between colleagues: specific, short, with a reason. (My search did not show praise appearing on the Connections dashboard itself, so I am borrowing the interaction, not claiming Microsoft puts it on the home page.) |
| **Microsoft Teams** ([read receipts](https://support.microsoft.com/en-us/teams/chat/use-read-receipts-for-messages-in-teams-533f2334-32ef-424b-8d56-ed30e019f856); announcements app listing) | Distinguishes a passive *read receipt* from an active **Acknowledge** that confirms "read and understood". | Acknowledge only on announcements Admin marks **important**; never on ordinary ones (acknowledging everything becomes noise). |
| **Bonusly** ([help centre](https://help.bonus.ly/articles/357120-how-does-bonusly-work)) | Recognition is most effective when specific, peer-to-peer, public, frequent, and tied to company values. Points are redeemable; G2 reviews' main complaint is redemption friction and too-small allowances. | Keep the *specific + public + values* idea. **Do not** build a points currency or catalogue. Real rewards are decided by Admin in Egyptian pounds, as missions already do. |
| **BambooHR** ([Celebrations widget](https://bamboohr.screenstepslive.com/m/53917/l/587720-celebrations-widget)) | Home widget of upcoming birthdays/anniversaries, 30 days ahead by default. | Celebrations are popular, but dates are personal data: **opt-in only**, and later (§5). |
| **ClickUp Notepad** ([help](https://help.clickup.com/hc/en-us/articles/6325819953687-Use-Notepad)) | Quick private notes, can be converted to tasks; users ask for a **Home card** and **pinning** (feedback board). | Private sticky notes on Home with pin. I deliberately do **not** copy "convert to task": you asked to keep notes separate from company tasks. |
| **Suggestion-programme guidance** ([SurveyMonkey](https://www.surveymonkey.com/learn/employee-feedback/closing-the-employee-feedback-loop/), [KaiNexus](https://www.kainexus.com/suggestion-box), [hyring](https://hyring.com/free-hr-toolkit/hr-glossary/suggestion-box)): vendor content | Boxes fail when nobody answers. Name a date even if tentative, publish outcomes regularly, show early wins. | **Every idea gets an answer** (declining requires a kind reason), the employee sees the status, and a "You said, we did" list celebrates implemented ideas. This is the most important research finding. |
| **Gamification studies** ([SHRM](https://www.shrm.org/in/topics-tools/news/technology/careful-gamification-work-can-go-wrong); [Gies 2026 on recognition leaderboards](https://giesbusiness.illinois.edu/news/2026/03/26/peer-to-peer-recognition-leaderboards-givers-vs-receivers)) | Top-N leaderboards demotivate most people; leaderboards of recognition *received* can backfire; opting out reduces harm. A few studies and trade articles, not a settled field. | **No leaderboards, no points, no streaks.** Achievements are a personal history, private to the person and Admin by default. |
| **Slack** ([canvases](https://slack.com/intl/en-gb/help/articles/19470130744595-Discover-ways-to-use-canvases)) | Pinned resources and a newsletter-style template for company-wide announcements. | Announcements can be a little richer than a text box (image, "important"), but no newsletter builder. |
| **Notion** ([Company Home guide](https://www.notion.com/help/guides/how-tech-startups-build-their-company-operating-systems-in-notion)) | A company home with mission, values and goals up front. | Supports the Vision card being prominent but not dominant. My search did not show specific widgets, so I claim nothing more. |
| **monday.com** | I found **no** suggestion-box template from monday.com (only an employee-spotlight and survey templates). | No pattern borrowed; I will not cite it as one. |

Not researched in depth: ClickUp Home as a whole, Slack kudos (no official feature found), Notion widgets. I have not invented findings for them.

---

## 3. What already exists in Egypt Eye (so we reuse, not duplicate)

| Your concept | Already there | Missing |
|---|---|---|
| Welcome, name, photo | Greeting by Cairo hour, avatar upload (private bucket), job title (`ee_staff.job_title/avatar_path`) | Nothing important |
| Quote of the day | 61 hand-written lines in code (`src/lib/quotes.ts`), same line for everyone, changes at Cairo midnight | Admin cannot add or retire lines |
| Vision | `ee_vision` (one row), Admin edits, everyone reads | Nothing |
| Announcements | `ee_announcements`: title, body, important flag, audience *everyone / department / chosen people*, archive, created by. Archived ones are visible to Admin only | Author **name** (employees cannot read other staff names today), image/attachment, "read/acknowledge", own detail page, published-idea type |
| Meeting | `ee_events`: title, date, note. Admin-only create/edit/delete, everyone reads. Shown as "Coming up" | Time, place/link, "this is the company meeting" flag. Reusing `ee_events` is enough |
| Missions / bonus opportunities | `ee_missions` + `ee_mission_claims`: eligibility, optional bonus in **EGP**, deadline, max takers, claim → submit → Admin review → **bonus paid** (Admin records payment). Works end to end | They sit inside Home with the Admin forms. Need their own page |
| Achievements | **Nothing** (no table). Approved missions are the only recognition-like record | Whole feature |
| Personal notes | **Nothing** | Whole feature |
| Suggestions | **Nothing** | Whole feature |
| Reward lifecycle | Only for missions (`bonus_paid_at`, `bonus_paid_by`) | A shared record for suggestion and manual rewards |
| Daily objectives / tasks on Home | Built in Phase 1 (Home) and Phase 4 (Tasks due card) | You now want these off Home. **Moving, not deleting** (see Q1) |
| Staff names for colleagues | Employees can read **only themselves** in `ee_staff` | A tiny, safe directory function (name, title, photo only, no email or role) for credits and thank-yous |

Reward currency: missions use whole **Egyptian pounds** (your earlier answer). Bookings are USD. These never meet: employee rewards are EGP only, no conversion, never added to booking money.

---

## 4. Recommended Home sections and layout

### 4.1 Cards (priority order)

| # | Card | Tag | Size (desktop, 12-col grid) | Colour |
|---|---|---|---|---|
| 1 | **Welcome**: photo, "Good morning, name", job title, today's quote | ESSENTIAL | 8 × 2 (hero) | Warm cream |
| 2 | **Vision** (short, one line + "Read more" opens the full message from management) | ESSENTIAL | 4 × 1 | Lavender |
| 3 | **Announcements**: one featured (important first), 2 older as one-liners, "See all" | ESSENTIAL | 7 × 2 | Soft blue |
| 4 | **My notes**: pinned sticky notes (max 3 shown), quick-add, "All notes" | ESSENTIAL | 5 × 2 (tall) | Pale yellow stickies on white |
| 5 | **Got an idea?** One friendly button + your latest idea's status | ESSENTIAL | 4 × 1 | Warm peach |
| 6 | **Next company meeting**: date, time, place/link | ESSENTIAL | 4 × 1 | Mint |
| 7 | **My achievements**: latest 1–2, "My achievements →" | ESSENTIAL | 4 × 1 | Soft green |
| 8 | **Opportunities** (extra missions): "3 open" and the nearest deadline, never counts of work | ESSENTIAL | 4 × 1 | Lavender-blue |
| 9 | **Thank-you** (send/receive a thank-you note) | RECOMMENDED | 4 × 1 | Rose |
| 10 | A single quiet link: **"Open my work →"** to the person's own department dashboard | ESSENTIAL | footer line, not a card | none |

Removed from Home: Daily objectives, the Tasks-due card, the Quick-links grid, every Admin form. Navigation already lives in the top menu.

### 4.2 Wireframe (desktop)

```
┌────────────────────────────────────────┬───────────────┐
│  (photo)  Good morning, Name           │  VISION 2027  │
│  Job title                             │  one line…    │
│  "Be early to the small things…"       │  Read more →  │
├──────────────────────────┬─────────────┴───────────────┤
│  MY NOTES (sticky)       │  ANNOUNCEMENTS              │
│  ▢ remind me…  📌        │  ★ Important: title         │
│  ▢ idea for…             │    first lines… [Got it]    │
│  ▢ + quick add           │  · older headline           │
│  All notes →             │  · older headline  See all →│
├────────────┬─────────────┼─────────────┬───────────────┤
│ GOT AN     │ NEXT        │ MY          │ OPPORTUNITIES │
│ IDEA?      │ MEETING     │ ACHIEVEMENTS│ 3 open        │
│ [Share it] │ Sun 10:00   │ latest ✦    │ nearest: 20/12│
└────────────┴─────────────┴─────────────┴───────────────┘
             Open my work →
```

Different sizes, different colours, one tall tile, one hero: not identical cards, not a long list, no charts, no numbers except dates.

### 4.3 Mobile

One column, in this order (most personal and most important first): Welcome (with quote) → Important announcement (if any) → My notes → Got an idea? → Next meeting → My achievements → Opportunities → Vision → older announcements. Tap targets ≥ 44px; sticky notes become a horizontal swipe row.

### 4.4 Visual direction

White/very light page, cream hero, pastel blue/green/lavender/peach tiles, 24px rounded corners, hairline borders, soft shadow, one friendly rounded sans for text, one serif only for the quote, tasteful coloured icons (one icon per card). The Home already uses this tile style (`Tile` with tones in `home/page.tsx`); this is an evolution of it, not a rebuild.

### 4.5 Admin preview

An Admin-only "Preview Home as …" (a department or a role) so management sees exactly what employees see. **RECOMMENDED**, small: it reuses the page with a `viewAs` parameter and never exposes anyone's private notes.

---

## 5. Concept by concept

### A. Welcome and daily quote: ESSENTIAL
- Keep today's greeting and photo. Add job title and department colour dot.
- **Quotes become manageable:** a new table of Admin-added lines (text, optional credit, active). Rotation stays "by date, same line for everyone", drawn from built-in lines plus active Admin lines. Nothing is credited to a real person unless Admin types the credit.
- **RECOMMENDED:** Admin-defined **special days** (e.g. a national holiday, company anniversary) that replace the greeting line for that date. Stored as events flagged `occasion`, no calendar maths.
- Question about language in Q5.

### B. Vision: ESSENTIAL
Exists. Change the card to a one-line summary plus "Read more" (opens the full text and "message from management"). Add an optional `signed_by` text. Admin edits in the management area.

### C. Personal notes: ESSENTIAL
- Sticky-note cards: a short text, a colour from a small pastel set, **pin**, **archive** (ESSENTIAL: archive is safer than delete for a thought you may want back; real **delete** is also offered).
- **Reminder date (RECOMMENDED):** an optional "remind me on" date; on that day the note shows a small bell on Home. **No push, email or SMS** (that needs infrastructure and starts to feel like monitoring); it only appears when they open the app.
- Separate from company tasks; no "convert to task" at all.
- Limits: 1,000 characters a note, 300 active notes per person.
- **Privacy, stated honestly:** other staff, **including Admin and the Inspector, cannot read your notes through the app or the database rules** (row-level security restricted to the owner). They are not end-to-end encrypted: someone with direct administrator access to the Supabase project could technically read them. I will not claim more than that anywhere in the screens.

### D. My achievements: ESSENTIAL
- A personal page with a timeline of **recognition**: awards, thanks from management, special contributions, and rewards received, each with date and description.
- Sources, shown together without copying data:
  1. **Recognition** Admin records by hand (new table).
  2. **Missions** approved for the person (read from existing tables).
  3. **Ideas** that were published or rewarded (from the suggestions table).
  4. **Thank-you notes** received (RECOMMENDED, §5 extras).
- Visible to the person and Admin only by default. Admin may choose to **share** one item on the announcements area ("Recognition" announcement), the same publishing flow as ideas.
- No points, ranks, levels or counts compared between people.
- Home shows the latest one or two and the link "My achievements →".

### E. Extra missions and bonus opportunities: ESSENTIAL (move, not rebuild)
- The mechanism already works (take → hand in → Admin review → bonus paid). I will **move** the list and the person's claim controls to its own page `/opportunities`, and keep **only a small highlight** on Home.
- Participation is already optional and never mixes with daily tasks (they were never `ee_tasks`).
- Completed, approved missions appear in My achievements automatically.

### F. Company announcements: ESSENTIAL, with RECOMMENDED additions
Exists: title, body, important, audience (everyone / a department / selected people), archive.
Add:
- **Author name** shown ("Posted by Management"), snapshotted at posting like the creator-tracking columns, because employees cannot read other staff names.
- **Publication date** (RECOMMENDED: optional "publish on", defaulting to now).
- **Image (RECOMMENDED)**: one image per announcement in a private storage bucket (same pattern, small size limit, image types only). Documents/PDF attachments: OPTIONAL / LATER.
- **Detail page** `/announcements/[id]` and an all-announcements list. Clicking a card opens it.
- **Acknowledge (RECOMMENDED, important only):** a "Got it ✓" button on announcements marked important. Admin sees how many acknowledged and who has not, to follow up kindly. Ordinary announcements get no button, no read-tracking. (Research: Teams treats acknowledgement as a deliberate action distinct from "seen".)
- A published idea (see §6) is an announcement of a special `kind`.

### G. Next company meeting: ESSENTIAL
- Reuse `ee_events` rather than a new table: add nullable `starts_at` time, `location`, `link`, and a flag `company_meeting`. Admin-only create/edit/delete already holds in the database.
- The card shows the **next** flagged event on/after today. Click opens a small detail view. Nothing else: no attendees, agendas, minutes or RSVP (OPTIONAL / LATER: a one-click "I'll be there").
- It also appears on the existing calendar for free.

### H. Employee suggestions and ideas: ESSENTIAL (the centrepiece)
Employee side:
- One friendly form: title, description, optional category (*Office, Culture, Customer experience, New service, Marketing, Operations, Technology, Process, Other*).
- A tick, default **on**: "I am happy to be named if management shares this" (RECOMMENDED; see Q4).
- **My ideas** page shows only that person's own ideas with a status they can read: **Received → Being looked at → Thank you, we will do it → Not right now → Done**. Admin's reply is visible to them. The private management note is not.
- An employee may edit or withdraw an idea only while it is still *Received*.

### I. Admin review and publishing: ESSENTIAL
Admin area `Manage → Ideas`:
1. Inbox of new ideas (oldest first, with a count badge in the management menu only).
2. Read the full idea; write a **private management note** (never visible to the employee).
3. Decide: **Approve / Not right now / Mark done.** "Not right now" **requires** a short kind reply (research: unanswered ideas kill the programme).
4. **Public reply** to the employee (always shown to them).
5. **Publish (optional):** creates an announcement of kind "idea" from a **snapshot** of the title, the idea summary (Admin can edit the wording), Admin's comment, the employee's name, and the reward line. Because it is a snapshot, later edits to the idea never silently change what was announced. "Unpublish" archives the announcement; the original idea and record remain.
6. **Reward (optional):** set an amount in EGP. Publication shows "a bonus was awarded" by default; the **amount is shown only if Admin ticks "show amount"**, because publishing a colleague's pay is sensitive (Q3).
7. Everything is recorded: who decided, when, what the reward decision and payment status are.

Admin controls what is published and what stays private, exactly as you asked.

---

## 6. Reward model (money, safely)

One small table for rewards that are **not** missions (suggestions and manual recognition), so Admin has one place to see "rewards to pay":

`ee_rewards`: person, source (`suggestion` | `recognition`), source id, **amount (EGP, whole pounds, > 0)**, status, approved by/at, paid by/at, cancelled reason, created by/at.

Four states you asked me to distinguish:

| State | Meaning | Who may set it |
|---|---|---|
| **Approved** (decision made) | Admin granted the reward; amount fixed | Admin only |
| **Amount** | Whole EGP, fixed at approval. To change it: cancel with a reason and issue a new one (history kept, same pattern as cost lines: never edited) | Admin only |
| **Payment pending** | Approved, not yet paid | automatic |
| **Paid** | Admin records payment (date and who). Cannot be un-paid silently | Admin only |

- Existing **missions keep their own bonus fields untouched**. A read-only view unions them with `ee_rewards` so Admin sees one "Rewards" list and an employee sees "My rewards" (only their own).
- Employees cannot create, change or see anyone else's reward. The database enforces it (row-level security plus a guard trigger), not just the screens. Rule test and break-it proof as in every previous phase.
- Not built: payroll integration, approval chains with a second approver (a single Admin both approves and pays; if you want a second pair of eyes, say so, it is a small addition), tax handling.

---

## 7. How achievements, opportunities and rewards connect

```
 Mission approved ───────────┐
 Idea rewarded/published ────┼─►  My achievements (timeline, read-only view)
 Admin recognition ──────────┤
 Thank-you note received ────┘          │
                                         ▼
 Mission bonus ──┐                  Home: latest 1–2 + link
 Idea reward ────┼─► Rewards list (Admin: approved / pending / paid)
 Manual reward ──┘    My rewards (employee: own only)
```

Achievements is a **view**, not a copy: no duplicate records, so a correction in the source is reflected everywhere.

---

## 8. Additional creative ideas (each with your five questions)

| Idea | What / why | How employees use it | Fit in the OS | Verdict |
|---|---|---|---|---|
| **Thank-you notes** | A short, specific "thanks, because…" from one colleague to another. Specific, peer-to-peer, public-to-the-recipient recognition is the part of Bonusly and Viva Praise that is well supported. No points, no money. | "Say thanks" on Home → pick a colleague (name list from the safe directory), write a reason, send. Recipient sees it in Achievements. | One small table; directory function; rate limit (e.g. 10 a day); Admin can see all, hide abusive ones. | **RECOMMENDED**, after the core |
| **"You said, we did"** | A list of ideas that became real, with the date and who suggested them. Research says visible outcomes keep a suggestion box alive. | Read-only list on the announcements page. | A filter over published ideas with status Done. Essentially free. | **RECOMMENDED**, builds with ideas |
| **Admin "recognition gap" prompt** | Admin-only list of people with no recognition in the last 90 days, so quiet contributors are not forgotten. | Admin glances at it when planning recognition. | A query in the management area. Not shown to employees; no ranking. | **OPTIONAL**, simple, but wait for real data |
| **Celebrations** | Birthdays/work anniversaries (BambooHR pattern). Warm, but a date of birth is personal. | Opt-in: each person chooses to share their day. | A nullable date and a boolean on the person. | **OPTIONAL / LATER**: needs your decision on consent |
| **Special-day greetings** | Eid, national day, company anniversary replace the greeting subtitle on that date. | Passive. | Admin adds a dated occasion. | **RECOMMENDED** (cheap, charming) |
| **New-joiner welcome card** | First two logins show a friendly "start here" card (photo, notes, ideas). | Dismissable. | A flag on the person. | **OPTIONAL** |
| **Guest-love wall** | Team shares short, kind compliments from guests (first name only). Morale tied to the real mission. | Anyone in Reservations/Operations adds a line; Admin can hide one. | Small table. **Customer data risk**, so first names only and Admin moderation. | **OPTIONAL / LATER** |
| **Mood/pulse check-in** | One-tap daily feeling. | n/a | Risk: reads as monitoring, which you said you do not want. | **Not recommended** |
| **Points, levels, leaderboards, streaks** | Typical gamification. | n/a | Evidence on harm (see §2). | **Not recommended** |

---

## 9. Data and backend plan

All additive, safe migrations (`016`…). Existing rows and relationships are not touched. A backup copy is taken before each, as before.

| Need | Table / change | Notes |
|---|---|---|
| Notes | `ee_my_notes` (owner, body ≤1000, colour, pinned, archived, remind_on, created/updated) | Policies: owner-only select/insert/update/delete. **No Admin or Inspector policy.** |
| Ideas | `ee_suggestions` (submitter, title, body, category, status, public reply, named-ok flag, created at) | Submitter reads own; Admin all. Submitter may edit/withdraw only while *Received* |
| Management note | `ee_suggestion_reviews` (idea, private note, decided by/at) | **Separate table**, Admin only. A column cannot be hidden from the submitter inside one table (same reason `ee_costs` is separate) |
| Rewards | `ee_rewards` (above) + read-only union view with missions | Admin writes; employee reads own |
| Recognition | `ee_recognitions` (person, kind, title, body, awarded on, by, optional link to a reward) | Person and Admin read; Admin writes |
| Thank-yous | `ee_thanks` (from, to, reason, created at, hidden flag) | Sender/recipient/Admin read; any staff insert (rate-limited) |
| Announcements v2 | `ee_announcements` + `kind`, `author_name`, `publish_on`, `image_path`, `suggestion_id`, `credited_name`, `reward_note` | Existing audience rules unchanged |
| Acknowledge | `ee_announcement_acks` (announcement, person, time) | Person inserts own; Admin reads all |
| Meeting | `ee_events` + `starts_at`, `location`, `link`, `company_meeting` | Existing Admin-only write policy kept |
| Quotes | `ee_home_quotes` (text, credit, active) | Admin writes; everyone reads active. Built-in 61 stay as fallback |
| Safe directory | function `ee_team_directory()` returns name, job title, photo path only | No emails, no roles. Employees need it for credits and thank-yous |
| Images | a private `ee-announcements` bucket, small size limit, image types | Same pattern as `ee-avatars` |
| Management area | `/manage` (Admin only) | Vision, Quotes, Announcements, Meeting, Ideas, Rewards, Recognition, Opportunities. Existing Admin forms move here, same actions |

Routing: `/home` (the personal page), `/announcements`, `/notes`, `/ideas`, `/achievements`, `/opportunities`, `/manage/*`.

Authentication, roles and `ee_staff` are reused as they are. **No second employee table.**

---

## 10. Permissions

| Action | Employee (all roles) | Admin | Inspector |
|---|---|---|---|
| Read vision, quote, next meeting, announcements for me | yes | all | yes (as Admin reads, audit) |
| Edit vision, quotes, meeting, announcements | no | yes | no |
| My notes | own only | own only; **cannot read others'** | own only |
| Submit an idea / read my own ideas and replies | yes | yes | yes (read-only role: can submit as a person, since it is not company data) |
| Read others' unpublished ideas, private notes, decide, publish | no | yes | no |
| Approve a reward / mark paid | no | yes | no |
| Read my rewards and achievements | own | all | read all (audit) |
| Record recognition | no | yes | no |
| Send thank-you | yes | yes | yes |
| Take a mission, hand in | yes | yes | n/a |
| Acknowledge an important announcement | yes | yes | yes |

Enforced in the database (row-level security, triggers, SECURITY DEFINER functions with a pinned search path), exactly like every earlier phase. The Inspector remains unable to change company data; submitting their own idea or note is personal, not company data (Q6 if you prefer otherwise).

---

## 11. Phased plan

I would slot this **before Phase 8 (Attendance)** if the Home matters most to you; say if you prefer the opposite order. Each phase: backup, additive migration, rules test run as every role, offline checks with break-it proof, browser test, regression of older suites, preview deploy only, and a report. No production deployment without your approval.

| Phase | Content | Tags |
|---|---|---|
| **H0** | Move Admin forms into `/manage`; move objectives and Tasks-due off Home to the department dashboards; move missions to `/opportunities` (no data change). New bento layout shell with the existing content | ESSENTIAL |
| **H1** | Notes (pin, archive, reminder date), quotes management, special days, vision "read more", meeting card (events extension) | ESSENTIAL + RECOMMENDED |
| **H2** | Announcements v2: author, detail page, image, acknowledge on important | ESSENTIAL + RECOMMENDED |
| **H3** | Ideas: submit, my ideas, admin inbox, replies, statuses, private notes | ESSENTIAL |
| **H4** | Rewards (approve, pending, paid) and **publishing an idea** as an announcement | ESSENTIAL |
| **H5** | Achievements page, recognition, "My achievements" and "Opportunities" highlights | ESSENTIAL |
| **H6** | Thank-you notes, "You said, we did", Admin preview-as | RECOMMENDED |
| later | Celebrations (opt-in), guest-love wall, attachments, RSVP, new-joiner card, recognition-gap prompt | OPTIONAL |

---

## 12. Decisions I need from you (only the ones that change the design)

**Q1. Move work off Home?** Daily objectives and the department "Tasks due" card currently sit on Home. I recommend **moving** them to the department dashboards (nothing deleted, same data). Agree?

**Q2. Who approves and pays rewards?** Default: **Admin only**, same as missions. Is one Admin enough, or do you want a second approver for rewards above some amount?

**Q3. Reward visibility.** Default: published ideas say "a bonus was awarded"; the **amount appears only if Admin ticks "show amount"**. Fine, or should the amount always show (as your example) or never?

**Q4. Naming on published ideas.** Default: a tick on the submission form, "I am happy to be named", ticked by default; Admin only publishes by name if ticked, otherwise "a team member". Fine, or always named?

**Q5. Language.** Is the team's day-to-day language English, Arabic, or both? Arabic would need right-to-left layout and Arabic quotes/announcement text; much cheaper to plan now than to retrofit.

**Q6. Inspector.** Should the Inspector be able to write personal notes, submit ideas and send thank-yous (personal, not company data)? Default: yes.

**Q7. Achievements visibility.** Default: private to the person and Admin; Admin may share one item publicly. Or should colleagues see each other's achievements by default?

Still pending from before and **unchanged**: booking-money currencies and balance-collection records (financial rules), attendance week start / day off, the Marketing workbook terms.

---

## 13. What I will not do without approval

- Build any of this, run any migration, or change the live Home page. This document is a proposal only.
- Delete, hide or overwrite existing objectives, tasks, missions, announcements, events or the vision. They are moved or extended.
- Add points, levels, leaderboards, streaks, location, device or keystroke monitoring, or any mood tracking.
- Expose notes or unpublished ideas to anyone other than the stated readers.
- Mix employee rewards (EGP) with booking money (USD).
- Deploy to production.

Awaiting your review.
