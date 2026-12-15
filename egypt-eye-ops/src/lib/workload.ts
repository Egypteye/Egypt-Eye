import { totalsFor, weekRange, dayOffOf, type AttendanceRow } from "./attendance";
import { deskAssignments, openAssigned, type Assignment, type Completion } from "./assignments";
import { daysBetween } from "./dates";
import type { DeskMark } from "./desk";
import type { Role } from "./roles";

// Team workload (My Desk D6): open work next to the hours a person has logged,
// for management. Pure functions only (no database, no server-only code), so
// scripts/check.mts can test every rule directly.
//
// NOT a leaderboard. People are listed A to Z, never ordered by how much or how
// little they have done, and nothing here scores, grades or ranks anyone. The
// numbers are for rebalancing work and spotting what is stuck, not for judging.
// Admin only: it reads other people's work and hours.

export function canSeeWorkload(role: Role): boolean {
  return role === "admin";
}

/** A "waiting on" mark open this many days or more is a delayed handover. */
export const HANDOVER_DAYS = 7;

export type WorkPerson = { user_id: string; name: string; role: string; active: boolean };

export type WorkLead = { assigned_to: string | null; next_followup_on: string | null };
export type WorkTask = { assigned_to: string | null; due_on: string | null };

/** The team groups the page rolls people up into (by role: the staff list has no other grouping that is always set). */
export const GROUPS = ["admin", "reservations", "operations", "marketing", "photo_editor"] as const;
export type Group = (typeof GROUPS)[number];
export const GROUP_LABELS: Record<Group, string> = {
  admin: "Admin",
  reservations: "Reservations",
  operations: "Operations",
  marketing: "Marketing",
  photo_editor: "Photo editing",
};
export function groupOf(role: string): Group {
  return (GROUPS as readonly string[]).includes(role) ? (role as Group) : "admin";
}

export type PersonLoad = {
  user_id: string;
  name: string;
  group: Group;
  /** Open inquiries that belong to this person. */
  leads: number;
  /** Of those, follow-ups that are late. */
  leadsLate: number;
  /** Assigned tasks not done yet (today, late or coming), counting each missed day of a recurring one. */
  assigned: number;
  assignedLate: number;
  /** Department tasks handed to this person and not done. */
  deptTasks: number;
  deptTasksLate: number;
  /** Everything above that is still open. Waiting marks are NOT counted: that work is waiting on others. */
  open: number;
  late: number;
  /** Days the longest-late item has been late (0 when none is late). */
  oldestLateDays: number;
  /** "Waiting on" marks this person put on records that are still open. */
  marks: number;
  /** Of those, open for HANDOVER_DAYS days or more. */
  delayedMarks: number;
  workedMinutes: number;
  /** Expected up to today this week (working days so far x 7 hours). */
  expectedMinutes: number;
  /** Whether this person has any attendance role (the Inspector-style roles do not). */
  tracksHours: boolean;
};

export type DelayedHandover = {
  id: string;
  record_kind: DeskMark["record_kind"];
  record_id: string;
  record_label: string;
  on_label: string;
  set_by: string;
  setByName: string;
  note: string | null;
  days: number;
};

export type GroupLoad = { group: Group; label: string; people: number; open: number; late: number; marks: number; delayedMarks: number; workedMinutes: number; expectedMinutes: number };

export type Workload = {
  people: PersonLoad[];
  groups: GroupLoad[];
  /** Open inquiries nobody owns yet. */
  unownedLeads: number;
  unownedLeadsLate: number;
  /** Open marks older than HANDOVER_DAYS, longest first. */
  delayed: DelayedHandover[];
};

export type WorkloadInput = {
  people: WorkPerson[];
  leads: WorkLead[];
  assignments: Assignment[];
  completions: Completion[];
  tasks: WorkTask[];
  /** Open marks on records that are still open (already filtered). */
  marks: DeskMark[];
  attendance: AttendanceRow[];
  dayOffs: ReadonlyMap<string, number>;
};

const TRACKED: readonly string[] = ["admin", "reservations", "operations", "marketing", "photo_editor"];

export function buildWorkload(input: WorkloadInput, today: string, nowMs: number): Workload {
  const active = input.people.filter((p) => p.active);
  const assigned = deskAssignments(input.assignments, input.completions, today);
  const people: PersonLoad[] = active.map((p) => {
    const leads = input.leads.filter((l) => l.assigned_to === p.user_id);
    const leadsLate = leads.filter((l) => l.next_followup_on !== null && l.next_followup_on < today);
    const mine = openAssigned(assigned).filter((i) => i.assignment.assigned_to === p.user_id);
    const mineLate = mine.filter((i) => i.state === "overdue");
    const tasks = input.tasks.filter((t) => t.assigned_to === p.user_id);
    const tasksLate = tasks.filter((t) => t.due_on !== null && t.due_on < today);
    const marks = input.marks.filter((m) => m.set_by === p.user_id);
    const delayedMarks = marks.filter((m) => markDays(m, today) >= HANDOVER_DAYS);
    const lateDays = [
      ...leadsLate.map((l) => daysBetween(l.next_followup_on as string, today)),
      ...mineLate.map((i) => i.lateDays),
      ...tasksLate.map((t) => daysBetween(t.due_on as string, today)),
    ];
    const tracksHours = TRACKED.includes(p.role);
    const week = weekRange(today, dayOffOf(input.dayOffs.get(p.user_id)));
    const totals = tracksHours
      ? totalsFor(input.attendance.filter((r) => r.user_id === p.user_id), week.from, today, dayOffOf(input.dayOffs.get(p.user_id)), nowMs)
      : null;
    return {
      user_id: p.user_id,
      name: p.name,
      group: groupOf(p.role),
      leads: leads.length,
      leadsLate: leadsLate.length,
      assigned: mine.length,
      assignedLate: mineLate.length,
      deptTasks: tasks.length,
      deptTasksLate: tasksLate.length,
      open: leads.length + mine.length + tasks.length,
      late: leadsLate.length + mineLate.length + tasksLate.length,
      oldestLateDays: lateDays.length ? Math.max(...lateDays) : 0,
      marks: marks.length,
      delayedMarks: delayedMarks.length,
      workedMinutes: totals?.workedMinutes ?? 0,
      expectedMinutes: totals?.expectedMinutes ?? 0,
      tracksHours,
    };
  });
  // Always A to Z: never by workload, so the list can never read as a ranking.
  people.sort((a, b) => a.name.localeCompare(b.name));

  const groups: GroupLoad[] = GROUPS.map((g) => {
    const inGroup = people.filter((p) => p.group === g);
    return {
      group: g,
      label: GROUP_LABELS[g],
      people: inGroup.length,
      open: sum(inGroup, (p) => p.open),
      late: sum(inGroup, (p) => p.late),
      marks: sum(inGroup, (p) => p.marks),
      delayedMarks: sum(inGroup, (p) => p.delayedMarks),
      workedMinutes: sum(inGroup, (p) => p.workedMinutes),
      expectedMinutes: sum(inGroup, (p) => p.expectedMinutes),
    };
  }).filter((g) => g.people > 0);

  const names = new Map(input.people.map((p) => [p.user_id, p.name] as const));
  const unowned = input.leads.filter((l) => l.assigned_to === null);
  const delayed: DelayedHandover[] = input.marks
    .map((m) => ({ m, days: markDays(m, today) }))
    .filter((x) => x.days >= HANDOVER_DAYS)
    .sort((a, b) => b.days - a.days || (a.m.id < b.m.id ? -1 : 1))
    .map(({ m, days }) => ({
      id: m.id,
      record_kind: m.record_kind,
      record_id: m.record_id,
      record_label: m.record_label,
      on_label: m.on_label,
      set_by: m.set_by,
      setByName: names.get(m.set_by) ?? "A teammate",
      note: m.note,
      days,
    }));

  return {
    people,
    groups,
    unownedLeads: unowned.length,
    unownedLeadsLate: unowned.filter((l) => l.next_followup_on !== null && l.next_followup_on < today).length,
    delayed,
  };
}

/** Whole days a mark has been open, against today (never negative). */
export function markDays(m: Pick<DeskMark, "set_at">, today: string): number {
  return Math.max(0, daysBetween(m.set_at.slice(0, 10), today));
}

function sum<T>(rows: readonly T[], pick: (r: T) => number): number {
  return rows.reduce((n, r) => n + pick(r), 0);
}
