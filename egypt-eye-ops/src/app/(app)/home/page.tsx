import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { TasksDueCard } from "@/components/TasksDueCard";
import { Flash, buttonClass, buttonQuietClass, inputClass } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { formatDate, todayInCairo } from "@/lib/dates";
import {
  AUDIENCE_PEOPLE,
  AUDIENCE_PERSON,
  CLAIM_LABELS,
  MISSION_STATUS_LABELS,
  audienceLabel,
  audienceOptions,
  cairoHour,
  departmentLabel,
  formatEgp,
  greetingForHour,
  initialsOf,
  missionStatus,
  objectiveStatus,
  progressLabel,
  quoteForDate,
} from "@/lib/home";
import {
  avatarUrl,
  getVision,
  listAnnouncements,
  listEvents,
  listMissions,
  listObjectives,
  listPeople,
  type Announcement,
  type MissionView,
  type ObjectiveView,
  type Person,
} from "@/lib/home-queries";
import { canManageHome, canManageTeam, canSeeBookings, canSeeCustomers, canSeeFollowups, canSeePhotos, canSeeSuppliers, taskDepartmentsFor } from "@/lib/roles";
import { tasksDueSafe } from "@/lib/task-queries";
import { AvatarUploader } from "./AvatarUploader";
import {
  addAnnouncementAction,
  addEventAction,
  addMissionAction,
  addObjectiveAction,
  archiveAnnouncementAction,
  claimMissionAction,
  closeObjectiveAction,
  deleteEventAction,
  removeAvatarAction,
  reviewMissionAction,
  saveVisionAction,
  setBonusPaidAction,
  setMissionStatusAction,
  setObjectiveDoneAction,
  submitMissionAction,
} from "./actions";

export const metadata: Metadata = { title: "Home" };

type Search = { ok?: string; error?: string };

// ---- Small shared pieces ----------------------------------------------------

/** A soft pastel card. Each section keeps one colour so the page reads at a glance. */
function Tile({ id, tone, className = "", children }: { id?: string; tone: Tone; className?: string; children: ReactNode }) {
  return (
    <section id={id} className={`scroll-mt-24 rounded-3xl border p-5 shadow-sm ${TONES[tone]} ${className}`}>
      {children}
    </section>
  );
}

type Tone = "white" | "sky" | "emerald" | "violet" | "amber";
const TONES: Record<Tone, string> = {
  white: "border-slate-200/80 bg-white",
  sky: "border-sky-100 bg-sky-50/70",
  emerald: "border-emerald-100 bg-emerald-50/70",
  violet: "border-violet-100 bg-violet-50/70",
  amber: "border-amber-100 bg-amber-50/70",
};
const HEADING: Record<Tone, string> = {
  white: "text-slate-600",
  sky: "text-sky-800",
  emerald: "text-emerald-800",
  violet: "text-violet-800",
  amber: "text-amber-800",
};

function Heading({ tone, children, aside }: { tone: Tone; children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 className={`text-xs font-bold uppercase tracking-[0.14em] ${HEADING[tone]}`}>{children}</h2>
      {aside}
    </div>
  );
}

const pill = "inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold";
const smallButton =
  "inline-flex min-h-9 items-center justify-center rounded-full bg-white/90 px-3.5 text-xs font-semibold text-slate-700 ring-1 ring-slate-200 transition hover:bg-white hover:ring-slate-300";
const smallPrimary =
  "inline-flex min-h-9 items-center justify-center rounded-full bg-slate-800 px-3.5 text-xs font-semibold text-white transition hover:bg-slate-700";

/** Management's "add something" box: a plain disclosure, no JavaScript. */
function AddBox({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details className="group mt-4 rounded-2xl border border-dashed border-slate-300 bg-white/60 open:bg-white">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-4 text-sm font-semibold text-slate-700 [&::-webkit-details-marker]:hidden">
        <span aria-hidden className="text-lg leading-none text-slate-400 group-open:rotate-45">
          +
        </span>
        {label}
      </summary>
      <div className="border-t border-slate-100 px-4 py-4">{children}</div>
    </details>
  );
}

function Lbl({ children }: { children: ReactNode }) {
  return <span className="block text-xs font-semibold uppercase tracking-wider text-slate-500">{children}</span>;
}

function WhoFor({ people, allowPeople, allowPerson }: { people: Person[]; allowPeople: boolean; allowPerson: boolean }) {
  const options = audienceOptions({ allowPeople, allowPerson });
  return (
    <div className="space-y-3">
      <label className="block">
        <Lbl>Who is it for?</Lbl>
        <select name="audience" defaultValue="everyone" className={inputClass}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      {allowPerson ? (
        <label className="block">
          <Lbl>If &ldquo;One person&rdquo;, who?</Lbl>
          <select name="person" defaultValue="" className={inputClass}>
            <option value="">—</option>
            {people.map((p) => (
              <option key={p.user_id} value={p.user_id}>
                {p.name ?? p.email}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {allowPeople ? (
        <fieldset>
          <legend>
            <Lbl>If &ldquo;Selected people&rdquo;, tick them</Lbl>
          </legend>
          <div className="mt-1 grid gap-1 sm:grid-cols-2">
            {people.map((p) => (
              <label key={p.user_id} className="flex min-h-9 items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" name="people" value={p.user_id} className="size-4" />
                {p.name ?? p.email}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}
    </div>
  );
}

function firstName(name: string | null, email: string): string {
  const source = (name ?? "").trim() || email.split("@")[0];
  const first = source.split(/[\s._-]+/).filter(Boolean)[0] ?? source;
  return first.charAt(0).toUpperCase() + first.slice(1);
}

// ---- The page ---------------------------------------------------------------

export default async function HomePage({ searchParams }: { searchParams: Promise<Search> }) {
  const { supabase, staff } = await requireStaff();
  const { ok, error } = await searchParams;
  const manager = canManageHome(staff.role);
  const today = todayInCairo();

  const [vision, people, announcements, events, photo] = await Promise.all([
    getVision(supabase),
    listPeople(supabase),
    listAnnouncements(supabase),
    listEvents(supabase, today),
    avatarUrl(supabase, staff.avatarPath),
  ]);
  const [objectives, missions] = await Promise.all([
    listObjectives(supabase, staff.userId, manager ? people : null),
    listMissions(supabase, staff.userId, manager),
  ]);

  const nameOf = (id: string) => {
    const p = people.find((x) => x.user_id === id);
    return p ? (p.name ?? p.email) : null;
  };

  const dueTasks = await tasksDueSafe(supabase, taskDepartmentsFor(staff.role, staff.department), today);
  const greeting = greetingForHour(cairoHour());
  const quote = quoteForDate(today);
  const dept = departmentLabel(staff.role);

  // Objectives that apply to the signed-in person (management also sees the rest, to follow progress).
  const forMe = (o: ObjectiveView) => o.scope === "company" || (o.scope === "department" && o.department === staff.role) || o.assignee === staff.userId;
  const mineOpen = objectives.filter((o) => forMe(o) && !o.done).length;

  const links: { href: string; label: string; hint: string }[] = [];
  if (canSeeBookings(staff.role)) links.push({ href: "/", label: "Dashboard", hint: "Bookings at a glance" });
  if (canSeeFollowups(staff.role)) links.push({ href: "/desk#followups", label: "Follow-ups", hint: "Who to contact today" });
  if (canSeeBookings(staff.role)) links.push({ href: "/leads", label: "Leads", hint: "In progress, and confirmed and upcoming" });
  links.push({ href: "/calendar", label: "Calendar", hint: "Every confirmed service, past and future" });
  if (canSeePhotos(staff.role)) links.push({ href: "/photos", label: "Photos", hint: "Photo editing and delivery" });
  if (canSeeSuppliers(staff.role)) links.push({ href: "/suppliers", label: "Suppliers", hint: "Guides, drivers and vehicles" });
  if (canSeeCustomers(staff.role)) links.push({ href: "/customers", label: "Customers", hint: "Everyone we have worked with" });
  links.push({ href: "/completed", label: "Completed Services", hint: "Work that has been done" });
  if (canManageTeam(staff.role)) links.push({ href: "/team", label: "Team", hint: "Roles, titles and access" });

  return (
    <div className="-mx-1">
      <Flash error={error} ok={ok} />
      <TasksDueCard tasks={dueTasks} today={today} showDepartment={taskDepartmentsFor(staff.role, staff.department).length > 1} />

      <div className="grid gap-4 lg:grid-cols-12">
        {/* A. Welcome */}
        <Tile tone="white" className="order-1 lg:col-span-7">
          <div className="flex items-center gap-4 sm:gap-5">
            <div className="shrink-0">
              {photo ? (
                // eslint-disable-next-line @next/next/no-img-element -- a short-lived signed link to a private file
                <img src={photo} alt="" width={88} height={88} className="size-20 rounded-full object-cover ring-4 ring-sky-100 sm:size-24" data-testid="avatar-img" />
              ) : (
                <div
                  aria-hidden
                  className="flex size-20 items-center justify-center rounded-full bg-gradient-to-br from-sky-100 to-violet-100 text-2xl font-semibold text-slate-600 ring-4 ring-white sm:size-24"
                  data-testid="avatar-initials"
                >
                  {initialsOf(staff.name, staff.email)}
                </div>
              )}
              <div className="mt-1 text-center">
                <AvatarUploader />
                {photo ? (
                  <form action={removeAvatarAction}>
                    <button type="submit" className="text-xs text-slate-500 underline-offset-2 hover:underline">
                      Remove
                    </button>
                  </form>
                ) : null}
              </div>
            </div>
            <div className="min-w-0">
              <p className="text-sm text-slate-500">{greeting},</p>
              <h1 className="truncate text-3xl font-semibold tracking-tight text-slate-800 sm:text-4xl" data-testid="welcome-name">
                {firstName(staff.name, staff.email)}
              </h1>
              <p className="mt-1 text-sm text-slate-600" data-testid="welcome-role">
                {staff.jobTitle ? `${staff.jobTitle} · ${dept}` : dept}
              </p>
              <p className="mt-2 text-xs text-slate-500">
                {mineOpen === 0 ? "Nothing waiting on you today." : `${mineOpen} ${mineOpen === 1 ? "objective is" : "objectives are"} waiting on you.`}
              </p>
            </div>
          </div>
        </Tile>

        {/* B. Daily quote */}
        <Tile tone="violet" className="order-2 flex flex-col justify-center lg:col-span-5">
          <Heading tone="violet">Today</Heading>
          <blockquote className="font-serif text-xl leading-snug text-slate-700 sm:text-[1.35rem]" data-testid="daily-quote">
            &ldquo;{quote}&rdquo;
          </blockquote>
        </Tile>

        {/* D. Daily objectives */}
        <Tile id="objectives" tone="sky" className="order-3 lg:col-span-7">
          <Heading tone="sky" aside={<span className="text-xs text-sky-700/80">{objectives.length === 0 ? "" : `${objectives.length} open`}</span>}>
            Daily objectives
          </Heading>
          <ObjectiveList objectives={objectives} today={today} manager={manager} forMe={forMe} nameOf={nameOf} />
          {manager ? (
            <AddBox label="Add an objective">
              <form action={addObjectiveAction} className="space-y-3">
                <label className="block">
                  <Lbl>Title</Lbl>
                  <input name="title" required maxLength={120} className={inputClass} />
                </label>
                <label className="block">
                  <Lbl>Short description (optional)</Lbl>
                  <textarea name="body" rows={2} maxLength={600} className={inputClass} />
                </label>
                <label className="block">
                  <Lbl>Due date (optional)</Lbl>
                  <input name="due_on" type="date" className={inputClass} />
                </label>
                <WhoFor people={people} allowPeople={false} allowPerson />
                <button type="submit" className={buttonClass}>
                  Add objective
                </button>
              </form>
            </AddBox>
          ) : null}
        </Tile>

        {/* C. Vision */}
        <Tile id="vision" tone="amber" className="order-6 lg:order-4 lg:col-span-5">
          <Heading tone="amber">Egypt Eye Vision 2027</Heading>
          {vision?.title || vision?.body ? (
            <div data-testid="vision-text">
              {vision.title ? <p className="text-xl font-semibold leading-snug text-slate-800">{vision.title}</p> : null}
              {vision.body ? <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-700">{vision.body}</p> : null}
            </div>
          ) : (
            <p className="text-sm text-slate-600" data-testid="vision-empty">
              {manager ? "Write the vision for 2027 so the whole team can see it here." : "Management will share the 2027 vision here."}
            </p>
          )}
          {manager ? (
            <AddBox label={vision?.title || vision?.body ? "Edit the vision" : "Write the vision"}>
              <form action={saveVisionAction} className="space-y-3">
                <label className="block">
                  <Lbl>Headline</Lbl>
                  <input name="title" required maxLength={120} defaultValue={vision?.title ?? ""} className={inputClass} />
                </label>
                <label className="block">
                  <Lbl>The vision</Lbl>
                  <textarea name="body" rows={6} maxLength={2000} defaultValue={vision?.body ?? ""} className={inputClass} />
                </label>
                <button type="submit" className={buttonClass}>
                  Save vision
                </button>
              </form>
            </AddBox>
          ) : null}
        </Tile>

        {/* E. Announcements */}
        <Tile id="announcements" tone="emerald" className="order-4 lg:order-5 lg:col-span-7">
          <Heading tone="emerald">Announcements</Heading>
          <AnnouncementList items={announcements} manager={manager} nameOf={nameOf} />
          {manager ? (
            <AddBox label="Post an announcement">
              <form action={addAnnouncementAction} className="space-y-3">
                <label className="block">
                  <Lbl>Title</Lbl>
                  <input name="title" required maxLength={120} className={inputClass} />
                </label>
                <label className="block">
                  <Lbl>Message</Lbl>
                  <textarea name="body" required rows={4} maxLength={2000} className={inputClass} />
                </label>
                <label className="flex min-h-11 items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" name="important" className="size-5" />
                  Mark as important
                </label>
                <WhoFor people={people} allowPeople allowPerson={false} />
                <button type="submit" className={buttonClass}>
                  Publish
                </button>
              </form>
            </AddBox>
          ) : null}
        </Tile>

        {/* G. Events and quick links, stacked beside announcements */}
        <div className="order-7 flex flex-col gap-4 lg:order-6 lg:col-span-5">
          <Tile id="events" tone="white">
            <Heading tone="white">Coming up</Heading>
            {events.length === 0 ? (
              <p className="text-sm text-slate-500">No events planned.</p>
            ) : (
              <ul className="space-y-2">
                {events.map((e) => (
                  <li key={e.id} className="flex items-start gap-3">
                    <span className="mt-0.5 shrink-0 rounded-xl bg-sky-50 px-2.5 py-1 text-center text-xs font-semibold leading-tight text-sky-800">
                      {formatDate(e.starts_on)}
                    </span>
                    <span className="min-w-0 flex-1 text-sm text-slate-700">
                      <span className="font-medium">{e.title}</span>
                      {e.note ? <span className="block text-xs text-slate-500">{e.note}</span> : null}
                    </span>
                    {manager ? (
                      <form action={deleteEventAction.bind(null, e.id)}>
                        <button type="submit" className="text-xs text-slate-400 hover:text-rose-600" aria-label={`Remove ${e.title}`}>
                          Remove
                        </button>
                      </form>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
            {manager ? (
              <AddBox label="Add an event">
                <form action={addEventAction} className="space-y-3">
                  <label className="block">
                    <Lbl>What</Lbl>
                    <input name="title" required maxLength={120} className={inputClass} />
                  </label>
                  <label className="block">
                    <Lbl>Date</Lbl>
                    <input name="starts_on" type="date" required className={inputClass} />
                  </label>
                  <label className="block">
                    <Lbl>Note (optional)</Lbl>
                    <input name="note" maxLength={300} className={inputClass} />
                  </label>
                  <button type="submit" className={buttonClass}>
                    Add event
                  </button>
                </form>
              </AddBox>
            ) : null}
          </Tile>

          <Tile id="links" tone="white">
            <Heading tone="white">Quick links</Heading>
            <ul className="grid grid-cols-2 gap-2">
              {links.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="block min-h-11 rounded-2xl bg-slate-50 px-3 py-2 ring-1 ring-slate-100 transition hover:bg-sky-50 hover:ring-sky-200">
                    <span className="block text-sm font-semibold text-slate-700">{l.label}</span>
                    <span className="block text-xs text-slate-500">{l.hint}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Tile>
        </div>

        {/* F. Extra missions and bonus opportunities */}
        <Tile id="missions" tone="violet" className="order-5 lg:order-7 lg:col-span-12">
          <Heading tone="violet">Extra missions &amp; bonus opportunities</Heading>
          <MissionList missions={missions} today={today} manager={manager} nameOf={nameOf} />
          {manager ? (
            <AddBox label="Create a mission">
              <form action={addMissionAction} className="grid gap-3 sm:grid-cols-2">
                <label className="block sm:col-span-2">
                  <Lbl>Title</Lbl>
                  <input name="title" required maxLength={120} className={inputClass} />
                </label>
                <label className="block sm:col-span-2">
                  <Lbl>Description</Lbl>
                  <textarea name="body" rows={3} maxLength={1000} className={inputClass} />
                </label>
                <label className="block">
                  <Lbl>Bonus in EGP (optional)</Lbl>
                  <input name="bonus" inputMode="numeric" placeholder="e.g. 500" className={inputClass} />
                </label>
                <label className="block">
                  <Lbl>Deadline (optional)</Lbl>
                  <input name="deadline" type="date" className={inputClass} />
                </label>
                <label className="block">
                  <Lbl>How many people can take it</Lbl>
                  <input name="max_takers" type="number" min={1} max={50} defaultValue={1} className={inputClass} />
                </label>
                <div className="sm:col-span-2">
                  <WhoFor people={people} allowPeople allowPerson={false} />
                </div>
                <div className="sm:col-span-2">
                  <button type="submit" className={buttonClass}>
                    Publish mission
                  </button>
                </div>
              </form>
            </AddBox>
          ) : null}
        </Tile>
      </div>
    </div>
  );
}

// ---- Objectives -------------------------------------------------------------

const OBJECTIVE_PILL = {
  done: "bg-emerald-100 text-emerald-800",
  overdue: "bg-rose-100 text-rose-800",
  due_today: "bg-amber-100 text-amber-800",
  open: "bg-white text-slate-600 ring-1 ring-slate-200",
} as const;

function ObjectiveList({
  objectives,
  today,
  manager,
  forMe,
  nameOf,
}: {
  objectives: ObjectiveView[];
  today: string;
  manager: boolean;
  forMe: (o: ObjectiveView) => boolean;
  nameOf: (id: string) => string | null;
}) {
  if (objectives.length === 0) {
    return <p className="text-sm text-slate-600">No objectives right now. Enjoy the quiet.</p>;
  }
  return (
    <ul className="space-y-2.5">
      {objectives.map((o) => {
        const mine = forMe(o);
        const status = objectiveStatus(o.done, o.due_on, today);
        const label = status === "done" ? "Done" : status === "overdue" ? `Overdue · ${formatDate(o.due_on!)}` : status === "due_today" ? "Due today" : o.due_on ? `Due ${formatDate(o.due_on)}` : "No due date";
        return (
          <li key={o.id} className="rounded-2xl bg-white/80 px-4 py-3 ring-1 ring-sky-100" data-testid="objective">
            <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
              <div className="min-w-0 flex-1">
                <p className={`font-medium ${o.done && mine ? "text-slate-400 line-through" : "text-slate-800"}`}>{o.title}</p>
                {o.description ? <p className="mt-0.5 text-sm text-slate-600">{o.description}</p> : null}
                <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                  <span className={`${pill} ${OBJECTIVE_PILL[status]}`}>{label}</span>
                  <span>{audienceLabel({ scope: o.scope, department: o.department, assignee: o.assignee }, nameOf)}</span>
                  {manager && o.totalCount !== undefined ? <span className="text-sky-800">· {progressLabel(o.doneCount ?? 0, o.totalCount)}</span> : null}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {mine ? (
                  <form action={setObjectiveDoneAction.bind(null, o.id)}>
                    <input type="hidden" name="done" value={o.done ? "no" : "yes"} />
                    <button type="submit" className={o.done ? smallButton : smallPrimary}>
                      {o.done ? "Undo" : "Mark done"}
                    </button>
                  </form>
                ) : null}
                {manager ? (
                  <form action={closeObjectiveAction.bind(null, o.id)}>
                    <button type="submit" className={smallButton}>
                      Close
                    </button>
                  </form>
                ) : null}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

// ---- Announcements ----------------------------------------------------------

function AnnouncementList({ items, manager, nameOf }: { items: Announcement[]; manager: boolean; nameOf: (id: string) => string | null }) {
  if (items.length === 0) return <p className="text-sm text-slate-600">Nothing new. You are all caught up.</p>;
  return (
    <ul className="space-y-2.5">
      {items.map((a) => (
        <li
          key={a.id}
          data-testid={a.important ? "announcement-important" : "announcement"}
          className={`rounded-2xl px-4 py-3 ${a.important ? "bg-rose-50 ring-2 ring-rose-200" : "bg-white/80 ring-1 ring-emerald-100"}`}
        >
          <div className="flex flex-wrap items-center gap-2">
            {a.important ? <span className={`${pill} bg-rose-100 text-rose-800`}>Important</span> : null}
            <p className="font-medium text-slate-800">{a.title}</p>
          </div>
          <p className="mt-1 whitespace-pre-line text-sm text-slate-700">{a.body}</p>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-3 text-xs text-slate-500">
            <span>{formatDate(a.created_at.slice(0, 10))}</span>
            {manager ? <span>For: {audienceLabel({ audience: a.audience, department: a.department, people: a.people }, nameOf)}</span> : null}
            {manager ? (
              <form action={archiveAnnouncementAction.bind(null, a.id)} className="inline">
                <button type="submit" className="underline-offset-2 hover:text-rose-700 hover:underline">
                  Remove from page
                </button>
              </form>
            ) : null}
          </p>
        </li>
      ))}
    </ul>
  );
}

// ---- Missions ---------------------------------------------------------------

function MissionList({ missions, today, manager, nameOf }: { missions: MissionView[]; today: string; manager: boolean; nameOf: (id: string) => string | null }) {
  if (missions.length === 0) {
    return <p className="text-sm text-slate-600">No extra missions at the moment. Check back soon.</p>;
  }
  return (
    <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {missions.map((m) => {
        const status = missionStatus(m, m.taken, today);
        const bonus = formatEgp(m.bonus_egp);
        return (
          <li key={m.id} className="flex flex-col rounded-2xl bg-white/85 p-4 ring-1 ring-violet-100" data-testid="mission">
            <div className="flex flex-wrap items-center gap-1.5">
              {bonus ? <span className={`${pill} bg-emerald-100 text-emerald-800`}>Bonus {bonus}</span> : null}
              <span className={`${pill} bg-violet-100 text-violet-800`}>{MISSION_STATUS_LABELS[status]}</span>
            </div>
            <p className="mt-2 font-medium text-slate-800">{m.title}</p>
            {m.description ? <p className="mt-1 text-sm text-slate-600">{m.description}</p> : null}
            <p className="mt-2 text-xs text-slate-500">
              {m.deadline ? `By ${formatDate(m.deadline)} · ` : ""}
              {m.taken} of {m.max_takers} taken
              {manager ? ` · ${audienceLabel({ eligible: m.eligible, department: m.department, people: m.people }, nameOf)}` : ""}
            </p>

            <div className="mt-3 border-t border-violet-100 pt-3">
              {manager ? <ManagerClaims mission={m} nameOf={nameOf} /> : <MyClaim mission={m} status={status} />}
              {manager ? (
                <form action={setMissionStatusAction.bind(null, m.id)} className="mt-3">
                  <input type="hidden" name="status" value={m.status === "open" ? "closed" : "open"} />
                  <button type="submit" className={smallButton}>
                    {m.status === "open" ? "Close mission" : "Reopen mission"}
                  </button>
                </form>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** What an employee can do with a mission, depending on where they are with it. */
function MyClaim({ mission: m, status }: { mission: MissionView; status: ReturnType<typeof missionStatus> }) {
  const mine = m.mine;
  const claim = claimMissionAction.bind(null, m.id);

  if (mine?.state === "submitted") {
    return <p className="text-sm text-violet-800">{CLAIM_LABELS.submitted}. Management will get back to you.</p>;
  }
  if (mine?.state === "approved") {
    return (
      <p className="text-sm text-emerald-800">
        Approved. Thank you!{m.bonus_egp !== null ? (mine.bonus_paid_at ? " Your bonus has been paid." : " Your bonus is on its way.") : ""}
      </p>
    );
  }
  if (mine?.state === "accepted" || mine?.state === "rejected") {
    return (
      <div className="space-y-2">
        {mine.state === "rejected" ? (
          <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
            {CLAIM_LABELS.rejected}
            {mine.review_note ? `: ${mine.review_note}` : "."}
          </p>
        ) : (
          <p className="text-sm text-slate-600">It&rsquo;s yours. Hand it in when it&rsquo;s done.</p>
        )}
        <form action={submitMissionAction.bind(null, m.id)} className="space-y-2">
          <textarea name="note" rows={2} maxLength={1000} placeholder="What did you do? (optional)" className={inputClass} aria-label="What did you do?" />
          <button type="submit" className={smallPrimary}>
            {mine.state === "rejected" ? "Hand in again" : "Hand in for review"}
          </button>
        </form>
        {mine.state === "accepted" ? (
          <form action={claim}>
            <input type="hidden" name="action" value="withdraw" />
            <button type="submit" className="text-xs text-slate-500 underline-offset-2 hover:underline">
              I can&rsquo;t do this one after all
            </button>
          </form>
        ) : null}
      </div>
    );
  }
  if (status !== "open") {
    return <p className="text-sm text-slate-500">{status === "full" ? "All places are taken." : status === "expired" ? "The deadline has passed." : "This mission is closed."}</p>;
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <form action={claim}>
        <input type="hidden" name="action" value="accepted" />
        <button type="submit" className={smallPrimary}>
          Take it
        </button>
      </form>
      {mine?.state === "interested" ? (
        <form action={claim}>
          <input type="hidden" name="action" value="withdraw" />
          <button type="submit" className={smallButton}>
            Not interested after all
          </button>
        </form>
      ) : (
        <form action={claim}>
          <input type="hidden" name="action" value="interested" />
          <button type="submit" className={smallButton}>
            I&rsquo;m interested
          </button>
        </form>
      )}
    </div>
  );
}

/** Management's view of a mission: who is on it, what needs a decision, who still needs paying. */
function ManagerClaims({ mission: m, nameOf }: { mission: MissionView; nameOf: (id: string) => string | null }) {
  const claims = m.claims ?? [];
  if (claims.length === 0) return <p className="text-sm text-slate-500">Nobody has responded yet.</p>;
  return (
    <ul className="space-y-3">
      {claims.map((c) => (
        <li key={c.user_id} className="text-sm" data-testid="claim">
          <p className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-slate-800">{nameOf(c.user_id) ?? "Former team member"}</span>
            <span className={`${pill} bg-violet-100 text-violet-800`}>{CLAIM_LABELS[c.state]}</span>
            {c.state === "approved" && m.bonus_egp !== null ? (
              <span className={`${pill} ${c.bonus_paid_at ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>{c.bonus_paid_at ? "Bonus paid" : "Bonus not paid yet"}</span>
            ) : null}
          </p>
          {c.submission_note ? <p className="mt-1 text-slate-600">&ldquo;{c.submission_note}&rdquo;</p> : null}
          {c.state === "submitted" ? (
            <div className="mt-2 space-y-2">
              <form action={reviewMissionAction.bind(null, m.id, c.user_id)} className="space-y-2">
                <input name="note" maxLength={600} placeholder="Note (needed if you send it back)" className={inputClass} aria-label="Note for the employee" />
                <div className="flex gap-2">
                  <button type="submit" name="decision" value="approve" className={smallPrimary}>
                    Approve
                  </button>
                  <button type="submit" name="decision" value="reject" className={smallButton}>
                    Send back
                  </button>
                </div>
              </form>
            </div>
          ) : null}
          {c.state === "approved" && m.bonus_egp !== null ? (
            <form action={setBonusPaidAction.bind(null, m.id, c.user_id)} className="mt-2">
              <input type="hidden" name="paid" value={c.bonus_paid_at ? "no" : "yes"} />
              <button type="submit" className={smallButton}>
                {c.bonus_paid_at ? "Mark as not paid" : "Mark bonus as paid"}
              </button>
            </form>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

// Keep the shared button helpers referenced so a future restyle stays in one place.
void buttonQuietClass;
void AUDIENCE_PEOPLE;
void AUDIENCE_PERSON;
