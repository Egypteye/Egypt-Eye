import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isDepartment } from "./home";
import { ROLES, type Role } from "./roles";

// Reads for the Home page. Every one goes through the signed-in person's own
// database session, so the database decides what they may see: an employee's
// query returns only what is for them, even though the code does not filter.

type Db = SupabaseClient;

export type Person = { user_id: string; name: string | null; email: string; role: Role; job_title: string | null };

export type Vision = { title: string | null; body: string | null; updated_at: string };

export type Objective = {
  id: string;
  title: string;
  description: string | null;
  scope: "company" | "department" | "person";
  department: string | null;
  assignee: string | null;
  due_on: string | null;
  closed: boolean;
  created_at: string;
};
export type ObjectiveView = Objective & {
  /** Has the signed-in person ticked it? */
  done: boolean;
  /** Management only: how many of the people it is for have ticked it. */
  doneCount?: number;
  totalCount?: number;
};

export type Announcement = {
  id: string;
  title: string;
  body: string;
  important: boolean;
  audience: "everyone" | "department" | "people";
  department: string | null;
  people: string[];
  archived: boolean;
  created_at: string;
};

export type Mission = {
  id: string;
  title: string;
  description: string | null;
  eligible: "everyone" | "department" | "people";
  department: string | null;
  people: string[];
  bonus_egp: number | null;
  deadline: string | null;
  max_takers: number;
  status: "open" | "closed";
  created_at: string;
};
export type Claim = {
  mission_id: string;
  user_id: string;
  state: "interested" | "accepted" | "submitted" | "approved" | "rejected";
  submission_note: string | null;
  review_note: string | null;
  submitted_at: string | null;
  reviewed_at: string | null;
  bonus_paid_at: string | null;
};
export type MissionView = Mission & {
  taken: number;
  mine: Claim | null;
  /** Management only: everyone's claims on this mission. */
  claims?: Claim[];
};

export type CompanyEvent = { id: string; title: string; starts_on: string; note: string | null };

export async function getVision(db: Db): Promise<Vision | null> {
  const { data, error } = await db.from("ee_vision").select("title, body, updated_at").eq("id", 1).maybeSingle();
  if (error) throw new Error(`Could not load the vision: ${error.message}`);
  return (data as Vision | null) ?? null;
}

/** Active team members. Only management can read everyone; others get just themselves. */
export async function listPeople(db: Db): Promise<Person[]> {
  const { data, error } = await db
    .from("ee_staff")
    .select("user_id, name, email, role, job_title, active")
    .eq("active", true)
    .order("name");
  if (error) throw new Error(`Could not load the team: ${error.message}`);
  return ((data ?? []) as (Person & { active: boolean })[]).filter((p) => (ROLES as readonly string[]).includes(p.role));
}

/**
 * Open objectives for this person (the database already hides the rest), each
 * marked done or not for them. For management, with the full team list, also
 * how many of the people each one is for have ticked it.
 */
export async function listObjectives(db: Db, userId: string, people: Person[] | null): Promise<ObjectiveView[]> {
  const { data, error } = await db
    .from("ee_objectives")
    .select("id, title, description, scope, department, assignee, due_on, closed, created_at")
    .eq("closed", false)
    .order("due_on", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw new Error(`Could not load objectives: ${error.message}`);
  const rows = (data ?? []) as Objective[];
  if (rows.length === 0) return [];

  const { data: doneRows, error: doneError } = await db
    .from("ee_objective_done")
    .select("objective_id, user_id")
    .in("objective_id", rows.map((r) => r.id));
  if (doneError) throw new Error(`Could not load objective progress: ${doneError.message}`);
  const done = (doneRows ?? []) as { objective_id: string; user_id: string }[];

  return rows.map((o) => {
    const view: ObjectiveView = { ...o, done: done.some((d) => d.objective_id === o.id && d.user_id === userId) };
    if (people) {
      const audience = people.filter((p) =>
        o.scope === "company" ? true : o.scope === "department" ? p.role === o.department : p.user_id === o.assignee,
      );
      const ids = new Set(audience.map((p) => p.user_id));
      view.totalCount = audience.length;
      view.doneCount = done.filter((d) => d.objective_id === o.id && ids.has(d.user_id)).length;
    }
    return view;
  });
}

export async function listAnnouncements(db: Db, limit = 6): Promise<Announcement[]> {
  const { data, error } = await db
    .from("ee_announcements")
    .select("id, title, body, important, audience, department, people, archived, created_at")
    .eq("archived", false)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`Could not load announcements: ${error.message}`);
  return (data ?? []) as Announcement[];
}

/**
 * Missions this person can see, with how many have taken each and (for them)
 * their own claim. Management also gets everyone's claims.
 */
export async function listMissions(db: Db, userId: string, isManager: boolean): Promise<MissionView[]> {
  const { data, error } = await db
    .from("ee_missions")
    .select("id, title, description, eligible, department, people, bonus_egp, deadline, max_takers, status, created_at")
    .order("created_at", { ascending: false })
    .limit(60);
  if (error) throw new Error(`Could not load missions: ${error.message}`);
  const missions = (data ?? []) as Mission[];
  if (missions.length === 0) return [];
  const ids = missions.map((m) => m.id);

  const [{ data: claimData, error: claimError }, { data: takenData, error: takenError }] = await Promise.all([
    db
      .from("ee_mission_claims")
      .select("mission_id, user_id, state, submission_note, review_note, submitted_at, reviewed_at, bonus_paid_at")
      .in("mission_id", ids),
    db.rpc("ee_missions_taken", { p_ids: ids }),
  ]);
  if (claimError) throw new Error(`Could not load mission claims: ${claimError.message}`);
  if (takenError) throw new Error(`Could not load mission counts: ${takenError.message}`);
  const claims = (claimData ?? []) as Claim[];
  const taken = new Map(((takenData ?? []) as { mission_id: string; taken: number }[]).map((t) => [t.mission_id, t.taken]));

  const views = missions.map((m): MissionView => {
    const mine = claims.find((c) => c.mission_id === m.id && c.user_id === userId) ?? null;
    return { ...m, taken: taken.get(m.id) ?? 0, mine, ...(isManager ? { claims: claims.filter((c) => c.mission_id === m.id) } : {}) };
  });

  // Employees see what they can still take, plus anything they have a claim on.
  // Management sees everything that is still live or waiting on them.
  return views.filter((m) => {
    if (isManager) {
      return m.status === "open" || (m.claims ?? []).some((c) => c.state === "submitted" || (c.state === "approved" && m.bonus_egp !== null && !c.bonus_paid_at));
    }
    return m.status === "open" || m.mine !== null;
  });
}

export async function listEvents(db: Db, today: string, limit = 4): Promise<CompanyEvent[]> {
  const { data, error } = await db
    .from("ee_events")
    .select("id, title, starts_on, note")
    .gte("starts_on", today)
    .order("starts_on", { ascending: true })
    .limit(limit);
  if (error) throw new Error(`Could not load events: ${error.message}`);
  return (data ?? []) as CompanyEvent[];
}

/** A short-lived link to the person's own photo (the bucket is private). */
export async function avatarUrl(db: Db, path: string | null): Promise<string | null> {
  if (!path) return null;
  const { data, error } = await db.storage.from("ee-avatars").createSignedUrl(path, 3600);
  if (error || !data?.signedUrl) return null;
  return data.signedUrl;
}

export { isDepartment };
