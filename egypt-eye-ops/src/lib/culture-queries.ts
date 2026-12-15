import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { pinnedFirst, type SuggestionStatus } from "./culture";

// Reads for the personal / company-culture side of Home. Every one goes through
// the signed-in person's own database session, so the database decides what
// they may see: notes are only ever the author's, an employee's suggestions
// query returns only their own, an announcement query hides drafts from them.

type Db = SupabaseClient;

// ---- Announcements ----------------------------------------------------------

export type AnnouncementRow = {
  id: string;
  title: string;
  body: string;
  important: boolean;
  category: string | null;
  pinned: boolean;
  published: boolean;
  archived: boolean;
  audience: "everyone" | "department" | "people";
  department: string | null;
  people: string[];
  published_at: string | null;
  created_at: string;
};

const ANNOUNCEMENT_COLUMNS = "id, title, body, important, category, pinned, published, archived, audience, department, people, published_at, created_at";

/** Published, not archived, for this person (the database applies the audience). Pinned first. */
export async function listPublishedAnnouncements(db: Db, limit = 5): Promise<AnnouncementRow[]> {
  const { data, error } = await db
    .from("ee_announcements")
    .select(ANNOUNCEMENT_COLUMNS)
    .eq("published", true)
    .eq("archived", false)
    .order("created_at", { ascending: false })
    .limit(60);
  if (error) throw new Error(`Could not load announcements: ${error.message}`);
  return pinnedFirst((data ?? []) as AnnouncementRow[]).slice(0, limit);
}

/** Everything Admin manages, drafts and archived included. For an employee this returns only what is published to them. */
export async function listAnnouncementsForPage(db: Db): Promise<AnnouncementRow[]> {
  const { data, error } = await db.from("ee_announcements").select(ANNOUNCEMENT_COLUMNS).order("created_at", { ascending: false }).limit(200);
  if (error) throw new Error(`Could not load announcements: ${error.message}`);
  return pinnedFirst((data ?? []) as AnnouncementRow[]);
}

export async function getAnnouncement(db: Db, id: string): Promise<AnnouncementRow | null> {
  const { data, error } = await db.from("ee_announcements").select(ANNOUNCEMENT_COLUMNS).eq("id", id).maybeSingle();
  if (error) throw new Error(`Could not load the announcement: ${error.message}`);
  return (data as AnnouncementRow | null) ?? null;
}

// ---- Meetings ---------------------------------------------------------------

export type MeetingRow = {
  id: string;
  title: string;
  starts_on: string;
  starts_time: string | null;
  place: string | null;
  link: string | null;
  agenda: string | null;
  note: string | null;
  kind: "event" | "meeting";
  cancelled_at: string | null;
};

/** Everything from today on, meetings and plain events, cancelled ones included (the page says "cancelled"). */
export async function listUpcoming(db: Db, today: string): Promise<MeetingRow[]> {
  const { data, error } = await db
    .from("ee_events")
    .select("id, title, starts_on, starts_time, place, link, agenda, note, kind, cancelled_at")
    .gte("starts_on", today)
    .order("starts_on", { ascending: true })
    .order("starts_time", { ascending: true, nullsFirst: false })
    .limit(30);
  if (error) throw new Error(`Could not load meetings: ${error.message}`);
  return (data ?? []) as MeetingRow[];
}

// ---- Achievements -----------------------------------------------------------

export type AchievementRow = {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  awarded_on: string;
  source: string | null;
  archived: boolean;
};

const ACHIEVEMENT_COLUMNS = "id, user_id, title, description, awarded_on, source, archived";

/** The signed-in person's own, newest first. Archived ones are hidden from them by the database. */
export async function listMyAchievements(db: Db, userId: string, limit = 100): Promise<AchievementRow[]> {
  const { data, error } = await db
    .from("ee_achievements")
    .select(ACHIEVEMENT_COLUMNS)
    .eq("user_id", userId)
    .eq("archived", false)
    .order("awarded_on", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`Could not load achievements: ${error.message}`);
  return (data ?? []) as AchievementRow[];
}

/** Admin: everyone's, archived included. (For an employee the database returns only their own.) */
export async function listAllAchievements(db: Db): Promise<AchievementRow[]> {
  const { data, error } = await db.from("ee_achievements").select(ACHIEVEMENT_COLUMNS).order("awarded_on", { ascending: false }).order("created_at", { ascending: false }).limit(300);
  if (error) throw new Error(`Could not load achievements: ${error.message}`);
  return (data ?? []) as AchievementRow[];
}

// ---- Notes ------------------------------------------------------------------

export type NoteRow = { id: string; body: string; created_at: string; updated_at: string };

/** The signed-in person's own notes. Nobody else's can be returned, whoever asks. */
export async function listMyNotes(db: Db): Promise<NoteRow[]> {
  const { data, error } = await db.from("ee_notes").select("id, body, created_at, updated_at").order("updated_at", { ascending: false }).limit(100);
  if (error) throw new Error(`Could not load your notes: ${error.message}`);
  return (data ?? []) as NoteRow[];
}

// ---- Suggestions ------------------------------------------------------------

export type SuggestionRow = {
  id: string;
  user_id: string;
  title: string;
  body: string;
  status: SuggestionStatus;
  response: string | null;
  show_name: boolean;
  published_at: string | null;
  recognition: string | null;
  bonus_egp: number | null;
  bonus_approved_at: string | null;
  bonus_paid_at: string | null;
  created_at: string;
  updated_at: string;
};

const SUGGESTION_COLUMNS = "id, user_id, title, body, status, response, show_name, published_at, recognition, bonus_egp, bonus_approved_at, bonus_paid_at, created_at, updated_at";

/** Suggestions this person wrote. */
export async function listMySuggestions(db: Db, userId: string, limit = 50): Promise<SuggestionRow[]> {
  const { data, error } = await db.from("ee_suggestions").select(SUGGESTION_COLUMNS).eq("user_id", userId).order("created_at", { ascending: false }).limit(limit);
  if (error) throw new Error(`Could not load your suggestions: ${error.message}`);
  return (data ?? []) as SuggestionRow[];
}

/** Admin: every suggestion, optionally one status. (For an employee the database returns only their own.) */
export async function listSuggestionsForReview(db: Db, status: SuggestionStatus | null, limit = 200): Promise<SuggestionRow[]> {
  let q = db.from("ee_suggestions").select(SUGGESTION_COLUMNS).order("created_at", { ascending: false }).limit(limit);
  if (status) q = q.eq("status", status);
  const { data, error } = await q;
  if (error) throw new Error(`Could not load suggestions: ${error.message}`);
  return (data ?? []) as SuggestionRow[];
}

export async function getSuggestion(db: Db, id: string): Promise<SuggestionRow | null> {
  const { data, error } = await db.from("ee_suggestions").select(SUGGESTION_COLUMNS).eq("id", id).maybeSingle();
  if (error) throw new Error(`Could not load the suggestion: ${error.message}`);
  return (data as SuggestionRow | null) ?? null;
}

export type SuggestionComment = { id: string; from_management: boolean; internal: boolean; body: string; created_at: string };

/** The thread. The database hides internal comments from everyone but Admin. */
export async function listSuggestionComments(db: Db, id: string): Promise<SuggestionComment[]> {
  const { data, error } = await db.from("ee_suggestion_comments").select("id, from_management, internal, body, created_at").eq("suggestion_id", id).order("created_at", { ascending: true });
  if (error) throw new Error(`Could not load the thread: ${error.message}`);
  return (data ?? []) as SuggestionComment[];
}

export type PublishedSuggestion = { id: string; title: string; body: string; response: string | null; author_name: string | null; published_at: string };

/** What everyone may see: published suggestions only, name only if Admin chose to show it. */
export async function listPublishedSuggestions(db: Db, limit = 3): Promise<PublishedSuggestion[]> {
  const { data, error } = await db.rpc("ee_published_suggestions");
  if (error) throw new Error(`Could not load published suggestions: ${error.message}`);
  return ((data ?? []) as PublishedSuggestion[]).slice(0, limit);
}

/** Admin: how many are waiting on a decision. */
export async function countSuggestionsWaiting(db: Db): Promise<number> {
  const { count, error } = await db.from("ee_suggestions").select("id", { count: "exact", head: true }).in("status", ["submitted", "under_review"]);
  if (error) throw new Error(`Could not count suggestions: ${error.message}`);
  return count ?? 0;
}
