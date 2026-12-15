import type { Metadata } from "next";
import Link from "next/link";
import { Flash, buttonClass, inputClass } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { SUGGESTION_LABELS, SUGGESTION_TONES, longDateLine, pickNextMeeting, snippet } from "@/lib/culture";
import {
  countSuggestionsWaiting,
  listMyAchievements,
  listMyNotes,
  listMySuggestions,
  listPublishedAnnouncements,
  listPublishedSuggestions,
  listUpcoming,
  type MeetingRow,
} from "@/lib/culture-queries";
import { formatDate, formatTime, todayInCairo } from "@/lib/dates";
import { cairoHour, departmentLabel, greetingForHour, initialsOf, quoteForDate } from "@/lib/home";
import { avatarUrl, getVision, listMissions, listPeople } from "@/lib/home-queries";
import { canManageHome } from "@/lib/roles";
import { AvatarUploader } from "./AvatarUploader";
import { MissionList } from "./missions";
import { AddBox, Heading, Lbl, Tile, WhoFor, firstName, linkQuiet, pill, smallButton, smallPrimary } from "./parts";
import {
  addMissionAction,
  deleteEventAction,
  removeAvatarAction,
  saveVisionAction,
} from "./actions";
import {
  addMeetingAction,
  addNoteAction,
  deleteNoteAction,
  setMeetingCancelledAction,
  submitSuggestionAction,
  updateMeetingAction,
  updateNoteAction,
} from "./culture-actions";

export const metadata: Metadata = { title: "Home" };

type Search = { ok?: string; error?: string };

/**
 * Home is the employee's personal starting point: who they are here, where the
 * company is heading, what they have been recognised for, what is new, and a
 * place for their own notes and ideas. It is deliberately NOT a work screen:
 * tasks, bookings, follow-ups, attendance and reports live under My Desk.
 */
export default async function HomePage({ searchParams }: { searchParams: Promise<Search> }) {
  const { supabase, staff } = await requireStaff();
  const { ok, error } = await searchParams;
  const manager = canManageHome(staff.role);
  const today = todayInCairo();

  const [vision, people, announcements, upcoming, photo, achievements, notes, mySuggestions, published, waiting] = await Promise.all([
    getVision(supabase),
    listPeople(supabase),
    listPublishedAnnouncements(supabase, 4),
    listUpcoming(supabase, today),
    avatarUrl(supabase, staff.avatarPath),
    listMyAchievements(supabase, staff.userId, 4),
    listMyNotes(supabase),
    listMySuggestions(supabase, staff.userId, 4),
    listPublishedSuggestions(supabase, 3),
    manager ? countSuggestionsWaiting(supabase) : Promise.resolve(0),
  ]);
  const missions = await listMissions(supabase, staff.userId, manager);

  const nameOf = (id: string) => {
    const p = people.find((x) => x.user_id === id);
    return p ? (p.name ?? p.email) : null;
  };

  const greeting = greetingForHour(cairoHour());
  const quote = quoteForDate(today);
  const dept = departmentLabel(staff.role);
  const { next, cancelled } = pickNextMeeting(upcoming, today);
  const otherEvents = upcoming.filter((e) => e.kind === "event").slice(0, 3);
  const hasVision = Boolean(vision?.title || vision?.body);

  return (
    <div className="-mx-1">
      <Flash error={error} ok={ok} />

      <div className="grid gap-4 lg:grid-cols-12">
        {/* A. Welcome */}
        <Tile tone="white" className="lg:col-span-7">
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
              <p className="text-sm text-slate-500" data-testid="welcome-greeting">
                {greeting},
              </p>
              <h1 className="truncate text-3xl font-semibold tracking-tight text-slate-800 sm:text-4xl" data-testid="welcome-name">
                {firstName(staff.name, staff.email)}
              </h1>
              <p className="mt-1 text-sm text-slate-600" data-testid="welcome-role">
                {staff.jobTitle ? `${staff.jobTitle} · ${dept}` : dept}
              </p>
              <p className="mt-2 text-xs text-slate-500" data-testid="welcome-date">
                {longDateLine(today)}
              </p>
            </div>
          </div>
        </Tile>

        {/* B. Quote of the day */}
        <Tile tone="violet" className="flex flex-col justify-center lg:col-span-5">
          <Heading tone="violet">Quote of the day</Heading>
          <blockquote className="font-serif text-xl leading-snug text-slate-700 sm:text-[1.35rem]" data-testid="daily-quote">
            &ldquo;{quote}&rdquo;
          </blockquote>
        </Tile>

        {/* C. Company vision */}
        <section
          id="vision"
          data-testid="vision"
          className="scroll-mt-24 rounded-3xl border border-amber-200/70 bg-gradient-to-br from-amber-50 via-white to-sky-50 p-6 shadow-sm sm:p-7 lg:col-span-7"
        >
          <Heading tone="amber" aside={<span className="text-3xl font-semibold leading-none tracking-tight text-amber-300 sm:text-4xl">2027</span>}>
            Egypt Eye Vision 2027
          </Heading>
          {hasVision ? (
            <div data-testid="vision-text">
              {vision?.title ? <p className="text-2xl font-semibold leading-snug text-slate-800 sm:text-3xl">{vision.title}</p> : null}
              {vision?.body ? <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-slate-700 sm:text-base">{vision.body}</p> : null}
            </div>
          ) : (
            <div data-testid="vision-empty">
              <p className="text-xl font-semibold leading-snug text-slate-500">Where Egypt Eye is heading.</p>
              <p className="mt-2 text-sm text-slate-600">
                <span className={`${pill} mr-2 bg-amber-100 text-amber-900`}>Awaiting approval</span>
                {manager ? "Write the vision for 2027 below. Nothing is shown to the team until you do." : "Management will share the 2027 vision here once the wording is approved."}
              </p>
            </div>
          )}
          {manager ? (
            <AddBox label={hasVision ? "Edit the vision" : "Write the vision"}>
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
        </section>

        {/* D + G. Achievements and the next meeting, stacked beside the vision */}
        <div className="flex flex-col gap-4 lg:col-span-5">
          <Tile id="achievements" tone="emerald" testId="achievements-card">
            <Link href="/home/achievements" className="block rounded-2xl outline-offset-4" data-testid="achievements-link">
              <Heading tone="emerald" aside={<span className="text-xs font-semibold text-emerald-700">History →</span>}>
                My achievements
              </Heading>
              {achievements.length === 0 ? (
                <p className="text-sm text-slate-600" data-testid="achievements-empty">
                  Nothing here yet. When management recognises your work, it will appear here.
                </p>
              ) : (
                <ul className="space-y-2">
                  {achievements.slice(0, 3).map((a) => (
                    <li key={a.id} className="rounded-2xl bg-white/80 px-3.5 py-2.5 ring-1 ring-emerald-100" data-testid="achievement">
                      <p className="text-sm font-semibold text-slate-800">{a.title}</p>
                      <p className="text-xs text-slate-500">
                        {formatDate(a.awarded_on)}
                        {a.source ? ` · ${a.source}` : ""}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </Link>
            {manager ? (
              <p className="mt-3">
                <Link href="/home/achievements#award" className={linkQuiet} data-testid="award-link">
                  Award an achievement
                </Link>
              </p>
            ) : null}
          </Tile>

          <Tile id="meeting" tone="sky" testId="meeting-card">
            <Heading tone="sky">Next company meeting</Heading>
            {next ? <MeetingBlock meeting={next} manager={manager} /> : null}
            {!next && cancelled ? (
              <div data-testid="meeting-cancelled" className="rounded-2xl bg-white/80 px-4 py-3 ring-1 ring-rose-100">
                <p className="text-sm font-semibold text-slate-700 line-through decoration-rose-300">{cancelled.title}</p>
                <p className="mt-1 text-xs text-slate-500">
                  <span className={`${pill} mr-1.5 bg-rose-100 text-rose-800`}>Cancelled</span>
                  {formatDate(cancelled.starts_on)}
                </p>
                {manager ? (
                  <form action={setMeetingCancelledAction.bind(null, cancelled.id)} className="mt-2">
                    <input type="hidden" name="cancel" value="no" />
                    <button type="submit" className={smallButton}>
                      Bring it back
                    </button>
                  </form>
                ) : null}
              </div>
            ) : null}
            {!next && !cancelled ? (
              <p className="text-sm text-slate-600" data-testid="meeting-empty">
                No company meeting is scheduled. When there is one, it will be here.
              </p>
            ) : null}
            {next && cancelled ? (
              <p className="mt-2 text-xs text-slate-500" data-testid="meeting-cancelled-note">
                {cancelled.title} on {formatDate(cancelled.starts_on)} was cancelled.
              </p>
            ) : null}

            {otherEvents.length > 0 ? (
              <div className="mt-4 border-t border-sky-100 pt-3" data-testid="other-events">
                <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">Also coming up</p>
                <ul className="space-y-1.5">
                  {otherEvents.map((e) => (
                    <li key={e.id} className="flex items-start gap-3 text-sm text-slate-700" data-testid="event">
                      <span className="shrink-0 rounded-lg bg-white px-2 py-0.5 text-xs font-semibold text-sky-800 ring-1 ring-sky-100">{formatDate(e.starts_on)}</span>
                      <span className="min-w-0 flex-1">
                        {e.title}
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
              </div>
            ) : null}

            {manager ? (
              <AddBox label="Schedule a meeting or event" testId="add-meeting">
                <form action={addMeetingAction} className="space-y-3">
                  <MeetingFields />
                  <button type="submit" className={buttonClass}>
                    Save
                  </button>
                </form>
              </AddBox>
            ) : null}
          </Tile>
        </div>

        {/* F. Announcements */}
        <Tile id="announcements" tone="white" className="lg:col-span-7" testId="announcements-card">
          <Heading
            tone="white"
            aside={
              <Link href="/home/announcements" className={linkQuiet} data-testid="announcements-all">
                {manager ? "Manage all" : "See all"} →
              </Link>
            }
          >
            Company announcements
          </Heading>
          {announcements.length === 0 ? (
            <p className="text-sm text-slate-600" data-testid="announcements-empty">
              Nothing new. You are all caught up.
            </p>
          ) : (
            <ul className="space-y-2">
              {announcements.map((a) => (
                <li key={a.id} data-testid={a.important ? "announcement-important" : "announcement"}>
                  <Link
                    href={`/home/announcements/${a.id}`}
                    className={`block rounded-2xl px-4 py-3 transition ${a.important ? "bg-rose-50 ring-2 ring-rose-200 hover:bg-rose-50/70" : "bg-slate-50/80 ring-1 ring-slate-100 hover:bg-sky-50/60 hover:ring-sky-200"}`}
                  >
                    <span className="flex flex-wrap items-center gap-1.5">
                      {a.pinned ? <span className={`${pill} bg-amber-100 text-amber-900`}>Pinned</span> : null}
                      {a.important ? <span className={`${pill} bg-rose-100 text-rose-800`}>Important</span> : null}
                      {a.category ? <span className={`${pill} bg-slate-100 text-slate-600`}>{a.category}</span> : null}
                      <span className="font-medium text-slate-800">{a.title}</span>
                    </span>
                    <span className="mt-1 block text-sm text-slate-600">{snippet(a.body, 130)}</span>
                    <span className="mt-1 block text-xs text-slate-500">{formatDate((a.published_at ?? a.created_at).slice(0, 10))}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {manager ? (
            <p className="mt-3">
              <Link href="/home/announcements#new" className={linkQuiet} data-testid="new-announcement-link">
                Write an announcement
              </Link>
            </p>
          ) : null}
        </Tile>

        {/* E. Extra achievements and bonus opportunities */}
        <Tile id="missions" tone="violet" className="lg:col-span-5" testId="opportunities-card">
          <Heading tone="violet">Extra achievements &amp; bonus opportunities</Heading>
          <MissionList missions={missions} today={today} manager={manager} nameOf={nameOf} />
          {manager ? (
            <AddBox label="Create an opportunity">
              <form action={addMissionAction} className="grid gap-3">
                <label className="block">
                  <Lbl>Title</Lbl>
                  <input name="title" required maxLength={120} className={inputClass} />
                </label>
                <label className="block">
                  <Lbl>Description and conditions</Lbl>
                  <textarea name="body" rows={3} maxLength={1000} className={inputClass} />
                </label>
                <label className="block">
                  <Lbl>Potential reward in EGP (optional)</Lbl>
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
                <WhoFor people={people} allowPeople allowPerson={false} />
                <button type="submit" className={buttonClass}>
                  Publish
                </button>
              </form>
            </AddBox>
          ) : null}
        </Tile>

        {/* H. My notes */}
        <Tile id="notes" tone="amber" className="lg:col-span-5" testId="notes-card">
          <Heading tone="amber" aside={<span className="text-xs text-amber-800/80">Only you can see these</span>}>
            My notes
          </Heading>
          <form action={addNoteAction} className="space-y-2">
            <textarea name="body" rows={3} maxLength={2000} required placeholder="Jot something down…" className={inputClass} aria-label="New note" data-testid="note-input" />
            <button type="submit" className={smallPrimary}>
              Save note
            </button>
          </form>
          {notes.length === 0 ? (
            <p className="mt-3 text-sm text-slate-600" data-testid="notes-empty">
              No notes yet. They stay private to you, even from management.
            </p>
          ) : (
            <ul className="mt-3 max-h-80 space-y-2 overflow-y-auto pr-1" data-testid="notes">
              {notes.map((n) => (
                <li key={n.id} className="rounded-2xl bg-white/85 px-3.5 py-2.5 ring-1 ring-amber-100" data-testid="note">
                  <p className="whitespace-pre-line text-sm text-slate-700">{n.body}</p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                    <span>{formatDate(n.updated_at.slice(0, 10))}</span>
                    <details className="group">
                      <summary className="cursor-pointer list-none underline-offset-2 hover:underline [&::-webkit-details-marker]:hidden">Edit</summary>
                      <form action={updateNoteAction.bind(null, n.id)} className="mt-2 space-y-2">
                        <textarea name="body" rows={3} maxLength={2000} required defaultValue={n.body} className={inputClass} aria-label="Edit note" />
                        <button type="submit" className={smallPrimary}>
                          Save
                        </button>
                      </form>
                    </details>
                    <form action={deleteNoteAction.bind(null, n.id)}>
                      <button type="submit" className="underline-offset-2 hover:text-rose-700 hover:underline">
                        Delete
                      </button>
                    </form>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Tile>

        {/* I. Employee suggestions */}
        <Tile id="suggestions" tone="sky" className="lg:col-span-7" testId="suggestions-card">
          <Heading
            tone="sky"
            aside={
              <Link href="/home/suggestions" className={linkQuiet} data-testid="suggestions-all">
                {manager ? `Review queue${waiting > 0 ? ` (${waiting})` : ""}` : "All mine"} →
              </Link>
            }
          >
            Suggestions
          </Heading>
          <p className="mb-3 text-sm text-slate-600">Have an idea to make Egypt Eye better? Send it privately to management. Nobody else sees it unless management publishes it.</p>
          <form action={submitSuggestionAction} className="space-y-2" data-testid="suggestion-form">
            <input name="title" required maxLength={120} placeholder="A short title" className={inputClass} aria-label="Suggestion title" />
            <textarea name="body" required rows={3} maxLength={2000} placeholder="Describe your idea" className={inputClass} aria-label="Your suggestion" />
            <button type="submit" className={smallPrimary}>
              Send to management
            </button>
          </form>

          {mySuggestions.length > 0 ? (
            <div className="mt-4" data-testid="my-suggestions">
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">Your suggestions</p>
              <ul className="space-y-1.5">
                {mySuggestions.map((s) => (
                  <li key={s.id}>
                    <Link href={`/home/suggestions/${s.id}`} className="flex items-center justify-between gap-3 rounded-2xl bg-white/85 px-3.5 py-2.5 ring-1 ring-sky-100 transition hover:ring-sky-300" data-testid="my-suggestion">
                      <span className="min-w-0 truncate text-sm font-medium text-slate-800">{s.title}</span>
                      <span className={`${pill} ${SUGGESTION_TONES[s.status]}`}>{SUGGESTION_LABELS[s.status]}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {published.length > 0 ? (
            <div className="mt-4 border-t border-sky-100 pt-3" data-testid="published-suggestions">
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">Ideas from the team</p>
              <ul className="space-y-2">
                {published.map((p) => (
                  <li key={p.id} className="rounded-2xl bg-white/85 px-3.5 py-2.5 ring-1 ring-violet-100" data-testid="published-suggestion">
                    <p className="text-sm font-semibold text-slate-800">{p.title}</p>
                    <p className="text-sm text-slate-600">{snippet(p.body, 160)}</p>
                    {p.response ? <p className="mt-1 text-xs text-violet-800">Management: {snippet(p.response, 160)}</p> : null}
                    {p.author_name ? <p className="mt-0.5 text-xs text-slate-500">— {p.author_name}</p> : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </Tile>
      </div>
    </div>
  );
}

// ---- Meeting pieces ---------------------------------------------------------

function MeetingFields({ meeting }: { meeting?: MeetingRow }) {
  return (
    <>
      <label className="block">
        <Lbl>Title</Lbl>
        <input name="title" required maxLength={120} defaultValue={meeting?.title ?? ""} className={inputClass} />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <Lbl>Date</Lbl>
          <input name="starts_on" type="date" required defaultValue={meeting?.starts_on ?? ""} className={inputClass} />
        </label>
        <label className="block">
          <Lbl>Start time</Lbl>
          <input name="starts_time" type="time" defaultValue={meeting?.starts_time?.slice(0, 5) ?? ""} className={inputClass} />
        </label>
      </div>
      <label className="block">
        <Lbl>Place (optional)</Lbl>
        <input name="place" maxLength={200} defaultValue={meeting?.place ?? ""} className={inputClass} />
      </label>
      <label className="block">
        <Lbl>Link (optional)</Lbl>
        <input name="link" maxLength={500} placeholder="https://" defaultValue={meeting?.link ?? ""} className={inputClass} />
      </label>
      <label className="block">
        <Lbl>Short description or agenda (optional)</Lbl>
        <textarea name="agenda" rows={3} maxLength={1000} defaultValue={meeting?.agenda ?? ""} className={inputClass} />
      </label>
      <label className="block">
        <Lbl>What is it?</Lbl>
        <select name="kind" defaultValue={meeting?.kind ?? "meeting"} className={inputClass}>
          <option value="meeting">A company meeting</option>
          <option value="event">Another event</option>
        </select>
      </label>
    </>
  );
}

function MeetingBlock({ meeting: m, manager }: { meeting: MeetingRow; manager: boolean }) {
  const time = formatTime(m.starts_time);
  return (
    <div data-testid="meeting">
      <p className="text-lg font-semibold leading-snug text-slate-800" data-testid="meeting-title">
        {m.title}
      </p>
      <p className="mt-1 text-sm text-slate-700" data-testid="meeting-when">
        {longDateLine(m.starts_on)}
        {time ? ` · ${time}` : ""}
      </p>
      {m.place ? (
        <p className="text-sm text-slate-600" data-testid="meeting-place">
          {m.place}
        </p>
      ) : null}
      {m.link ? (
        <p className="text-sm">
          <a href={m.link} target="_blank" rel="noopener noreferrer" className="font-semibold text-sky-800 underline underline-offset-2" data-testid="meeting-link">
            Join link
          </a>
        </p>
      ) : null}
      {m.agenda ? (
        <p className="mt-2 whitespace-pre-line text-sm text-slate-600" data-testid="meeting-agenda">
          {m.agenda}
        </p>
      ) : null}
      {manager ? (
        <div className="mt-3 flex flex-wrap items-start gap-2">
          <details className="group w-full rounded-2xl border border-dashed border-slate-300 bg-white/60 open:bg-white" data-testid="edit-meeting">
            <summary className="flex min-h-9 cursor-pointer list-none items-center px-3.5 text-xs font-semibold text-slate-700 [&::-webkit-details-marker]:hidden">Edit or reschedule</summary>
            <form action={updateMeetingAction.bind(null, m.id)} className="space-y-3 border-t border-slate-100 px-3.5 py-3.5">
              <MeetingFields meeting={m} />
              <button type="submit" className={smallPrimary}>
                Save changes
              </button>
            </form>
          </details>
          <form action={setMeetingCancelledAction.bind(null, m.id)}>
            <input type="hidden" name="cancel" value="yes" />
            <button type="submit" className={smallButton} data-testid="cancel-meeting">
              Cancel this meeting
            </button>
          </form>
        </div>
      ) : null}
    </div>
  );
}
