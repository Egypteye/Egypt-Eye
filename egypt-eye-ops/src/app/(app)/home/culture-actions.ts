"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/auth";
import {
  NOTE_LIMIT,
  parseAchievement,
  parseCategory,
  parseMeeting,
  parseNote,
  parseReply,
  parseReview,
  parseSuggestion,
  parseSuggestionBonus,
} from "@/lib/culture";
import { friendlyError } from "@/lib/errors";
import { done, fail } from "@/lib/flash";
import { AUDIENCE_PEOPLE, AUDIENCE_PERSON, parseAudience, parseTitleBody } from "@/lib/home";
import { isUuid } from "@/lib/queries";
import { canManageHome } from "@/lib/roles";

// Everything here is checked twice: the role check gives a clear message, and
// the database refuses the same thing even if someone posts to this endpoint
// directly (company content is Admin-only by row rule; notes are the author's
// only; suggestions are written only through functions that check the caller).

const HOME = "/home";
const ANNOUNCEMENTS = "/home/announcements";
const SUGGESTIONS = "/home/suggestions";
const ACHIEVEMENTS = "/home/achievements";
const MANAGERS_ONLY = "Only management can change this.";

function refresh(...paths: string[]) {
  revalidatePath(HOME);
  for (const p of paths) revalidatePath(p);
}

// ---- Announcements (management) -------------------------------------------

function readAudience(form: FormData) {
  const choice = String(form.get("audience") ?? "");
  if (choice === AUDIENCE_PERSON) return { error: "Choose who it is for." };
  if (choice === AUDIENCE_PEOPLE && form.getAll("people").length === 0) return { error: "Tick at least one person." };
  return parseAudience(choice, { people: form.getAll("people").map(String), person: null }, isUuid);
}

export async function saveAnnouncementAction(formData: FormData) {
  const { supabase, staff } = await requireStaff();
  if (!canManageHome(staff.role)) fail(HOME, MANAGERS_ONLY);
  const text = parseTitleBody(formData, { bodyRequired: true, bodyMax: 2000 });
  if ("error" in text) fail(`${ANNOUNCEMENTS}#new`, text.error);
  const cat = parseCategory(formData);
  if ("error" in cat) fail(`${ANNOUNCEMENTS}#new`, cat.error);
  const who = readAudience(formData);
  if ("error" in who) fail(`${ANNOUNCEMENTS}#new`, who.error);

  const publish = formData.get("intent") !== "draft";
  const a = who.audience;
  const row = {
    title: text.title,
    body: text.body,
    category: cat.category,
    important: formData.get("important") === "on",
    pinned: formData.get("pinned") === "on",
    published: publish,
    published_at: publish ? new Date().toISOString() : null,
    audience: a.kind === "everyone" ? "everyone" : a.kind === "department" ? "department" : "people",
    department: a.kind === "department" ? a.department : null,
    people: a.kind === "people" ? a.people : [],
  };
  const { error } = await supabase.from("ee_announcements").insert(row);
  if (error) fail(`${ANNOUNCEMENTS}#new`, friendlyError(error));
  refresh(ANNOUNCEMENTS);
  done(ANNOUNCEMENTS, publish ? "Announcement published." : "Saved as a draft. Employees cannot see it yet.");
}

export async function updateAnnouncementAction(id: string, formData: FormData) {
  const { supabase, staff } = await requireStaff();
  const back = `${ANNOUNCEMENTS}/${id}`;
  if (!canManageHome(staff.role)) fail(HOME, MANAGERS_ONLY);
  if (!isUuid(id)) fail(ANNOUNCEMENTS, "That announcement doesn't exist.");
  const text = parseTitleBody(formData, { bodyRequired: true, bodyMax: 2000 });
  if ("error" in text) fail(back, text.error);
  const cat = parseCategory(formData);
  if ("error" in cat) fail(back, cat.error);
  const { error } = await supabase
    .from("ee_announcements")
    .update({ title: text.title, body: text.body, category: cat.category, important: formData.get("important") === "on", updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) fail(back, friendlyError(error));
  refresh(ANNOUNCEMENTS, back);
  done(back, "Announcement saved.");
}

/** Publish, take back to draft, pin, unpin, archive or restore: one small action, one change at a time. */
export async function setAnnouncementStateAction(id: string, formData: FormData) {
  const { supabase, staff } = await requireStaff();
  const back = `${ANNOUNCEMENTS}/${id}`;
  if (!canManageHome(staff.role)) fail(HOME, MANAGERS_ONLY);
  if (!isUuid(id)) fail(ANNOUNCEMENTS, "That announcement doesn't exist.");
  const change = String(formData.get("change") ?? "");
  const now = new Date().toISOString();
  let patch: Record<string, unknown>;
  let message: string;
  if (change === "publish") {
    const { data } = await supabase.from("ee_announcements").select("published_at").eq("id", id).maybeSingle();
    patch = { published: true, published_at: (data as { published_at: string | null } | null)?.published_at ?? now, updated_at: now };
    message = "Published. Employees can see it now.";
  } else if (change === "unpublish") {
    patch = { published: false, updated_at: now };
    message = "Taken back to a draft. Employees can no longer see it.";
  } else if (change === "pin") {
    patch = { pinned: true, updated_at: now };
    message = "Pinned to the top.";
  } else if (change === "unpin") {
    patch = { pinned: false, updated_at: now };
    message = "Unpinned.";
  } else if (change === "archive") {
    patch = { archived: true, updated_at: now };
    message = "Archived.";
  } else if (change === "restore") {
    patch = { archived: false, updated_at: now };
    message = "Restored.";
  } else {
    fail(back, "Choose what to do.");
  }
  const { error } = await supabase.from("ee_announcements").update(patch).eq("id", id);
  if (error) fail(back, friendlyError(error));
  refresh(ANNOUNCEMENTS, back);
  done(back, message);
}

// ---- Meetings (management) --------------------------------------------------

export async function addMeetingAction(formData: FormData) {
  const { supabase, staff } = await requireStaff();
  if (!canManageHome(staff.role)) fail(HOME, MANAGERS_ONLY);
  const m = parseMeeting(formData);
  if ("error" in m) fail(`${HOME}#meeting`, m.error);
  const { error } = await supabase.from("ee_events").insert({
    title: m.title,
    starts_on: m.starts_on,
    starts_time: m.starts_time,
    place: m.place,
    link: m.link,
    agenda: m.agenda,
    kind: m.kind,
  });
  if (error) fail(`${HOME}#meeting`, friendlyError(error));
  refresh();
  done(`${HOME}#meeting`, m.kind === "meeting" ? "Meeting scheduled." : "Event added.");
}

export async function updateMeetingAction(id: string, formData: FormData) {
  const { supabase, staff } = await requireStaff();
  if (!canManageHome(staff.role)) fail(HOME, MANAGERS_ONLY);
  if (!isUuid(id)) fail(`${HOME}#meeting`, "That meeting doesn't exist.");
  const m = parseMeeting(formData);
  if ("error" in m) fail(`${HOME}#meeting`, m.error);
  const { error } = await supabase
    .from("ee_events")
    .update({ title: m.title, starts_on: m.starts_on, starts_time: m.starts_time, place: m.place, link: m.link, agenda: m.agenda, kind: m.kind, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) fail(`${HOME}#meeting`, friendlyError(error));
  refresh();
  done(`${HOME}#meeting`, "Meeting updated.");
}

/** Cancel keeps the row, so the page can say "cancelled" instead of silently dropping it. */
export async function setMeetingCancelledAction(id: string, formData: FormData) {
  const { supabase, staff } = await requireStaff();
  if (!canManageHome(staff.role)) fail(HOME, MANAGERS_ONLY);
  if (!isUuid(id)) fail(`${HOME}#meeting`, "That meeting doesn't exist.");
  const cancel = formData.get("cancel") === "yes";
  const { error } = await supabase
    .from("ee_events")
    .update({ cancelled_at: cancel ? new Date().toISOString() : null, cancelled_by: cancel ? staff.userId : null, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) fail(`${HOME}#meeting`, friendlyError(error));
  refresh();
  done(`${HOME}#meeting`, cancel ? "Meeting cancelled." : "Meeting is back on.");
}

// ---- Achievements -----------------------------------------------------------

export async function awardAchievementAction(formData: FormData) {
  const { supabase, staff } = await requireStaff();
  if (!canManageHome(staff.role)) fail(HOME, MANAGERS_ONLY);
  const person = String(formData.get("person") ?? "");
  if (!isUuid(person)) fail(`${ACHIEVEMENTS}#award`, "Choose who receives it.");
  const a = parseAchievement(formData);
  if ("error" in a) fail(`${ACHIEVEMENTS}#award`, a.error);
  const row: Record<string, unknown> = { user_id: person, title: a.title, description: a.description, source: a.source ?? "Management" };
  if (a.awarded_on) row.awarded_on = a.awarded_on;
  const { error } = await supabase.from("ee_achievements").insert(row);
  if (error) fail(`${ACHIEVEMENTS}#award`, friendlyError(error));
  refresh(ACHIEVEMENTS);
  done(ACHIEVEMENTS, "Achievement awarded.");
}

export async function updateAchievementAction(id: string, formData: FormData) {
  const { supabase, staff } = await requireStaff();
  if (!canManageHome(staff.role)) fail(HOME, MANAGERS_ONLY);
  if (!isUuid(id)) fail(ACHIEVEMENTS, "That achievement doesn't exist.");
  const a = parseAchievement(formData);
  if ("error" in a) fail(ACHIEVEMENTS, a.error);
  const patch: Record<string, unknown> = { title: a.title, description: a.description, source: a.source, updated_at: new Date().toISOString() };
  if (a.awarded_on) patch.awarded_on = a.awarded_on;
  const { error } = await supabase.from("ee_achievements").update(patch).eq("id", id);
  if (error) fail(ACHIEVEMENTS, friendlyError(error));
  refresh(ACHIEVEMENTS);
  done(ACHIEVEMENTS, "Achievement saved.");
}

/** Archive hides it from the employee's history; nothing is deleted. */
export async function setAchievementArchivedAction(id: string, formData: FormData) {
  const { supabase, staff } = await requireStaff();
  if (!canManageHome(staff.role)) fail(HOME, MANAGERS_ONLY);
  if (!isUuid(id)) fail(ACHIEVEMENTS, "That achievement doesn't exist.");
  const archived = formData.get("archived") === "yes";
  const { error } = await supabase.from("ee_achievements").update({ archived, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) fail(ACHIEVEMENTS, friendlyError(error));
  refresh(ACHIEVEMENTS);
  done(ACHIEVEMENTS, archived ? "Hidden from their history." : "Shown in their history again.");
}

// ---- My notes (private: the author only) ------------------------------------

export async function addNoteAction(formData: FormData) {
  const { supabase } = await requireStaff();
  const n = parseNote(formData);
  if ("error" in n) fail(`${HOME}#notes`, n.error);
  const { data: count } = await supabase.rpc("ee_my_note_count");
  if (typeof count === "number" && count >= NOTE_LIMIT) fail(`${HOME}#notes`, `You have ${NOTE_LIMIT} notes. Delete one to add another.`);
  // user_id is never sent: the database fills it with the signed-in person.
  const { error } = await supabase.from("ee_notes").insert({ body: n.body });
  if (error) fail(`${HOME}#notes`, friendlyError(error));
  refresh();
  done(`${HOME}#notes`, "Note saved.");
}

export async function updateNoteAction(id: string, formData: FormData) {
  const { supabase } = await requireStaff();
  if (!isUuid(id)) fail(`${HOME}#notes`, "That note doesn't exist.");
  const n = parseNote(formData);
  if ("error" in n) fail(`${HOME}#notes`, n.error);
  const { data, error } = await supabase.from("ee_notes").update({ body: n.body, updated_at: new Date().toISOString() }).eq("id", id).select("id");
  if (error) fail(`${HOME}#notes`, friendlyError(error));
  if (!data || data.length === 0) fail(`${HOME}#notes`, "That note doesn't exist.");
  refresh();
  done(`${HOME}#notes`, "Note updated.");
}

export async function deleteNoteAction(id: string) {
  const { supabase } = await requireStaff();
  if (!isUuid(id)) fail(`${HOME}#notes`, "That note doesn't exist.");
  const { error } = await supabase.from("ee_notes").delete().eq("id", id);
  if (error) fail(`${HOME}#notes`, friendlyError(error));
  refresh();
  done(`${HOME}#notes`, "Note deleted.");
}

// ---- Suggestions ------------------------------------------------------------

export async function submitSuggestionAction(formData: FormData) {
  const { supabase } = await requireStaff();
  const s = parseSuggestion(formData);
  if ("error" in s) fail(`${HOME}#suggestions`, s.error);
  const { error } = await supabase.rpc("ee_suggestion_submit", { p_title: s.title, p_body: s.body });
  if (error) fail(`${HOME}#suggestions`, friendlyError(error));
  refresh(SUGGESTIONS);
  done(`${HOME}#suggestions`, "Thank you. Your suggestion was sent privately to management.");
}

/** The author answers a question from management. */
export async function replySuggestionAction(id: string, formData: FormData) {
  const { supabase } = await requireStaff();
  const back = `${SUGGESTIONS}/${id}`;
  if (!isUuid(id)) fail(SUGGESTIONS, "That suggestion doesn't exist.");
  const r = parseReply(formData);
  if ("error" in r) fail(back, r.error);
  const { error } = await supabase.rpc("ee_suggestion_reply", { p_id: id, p_body: r.body });
  if (error) fail(back, friendlyError(error));
  refresh(SUGGESTIONS, back);
  done(back, "Sent.");
}

export async function reviewSuggestionAction(id: string, formData: FormData) {
  const { supabase, staff } = await requireStaff();
  const back = `${SUGGESTIONS}/${id}`;
  if (!canManageHome(staff.role)) fail(HOME, MANAGERS_ONLY);
  if (!isUuid(id)) fail(SUGGESTIONS, "That suggestion doesn't exist.");
  const r = parseReview(formData);
  if ("error" in r) fail(back, r.error);
  const { error } = await supabase.rpc("ee_suggestion_review", { p_id: id, p_status: r.status, p_response: r.response, p_internal: r.internal });
  if (error) fail(back, friendlyError(error));
  refresh(SUGGESTIONS, back);
  done(back, "Review saved.");
}

export async function publishSuggestionAction(id: string, formData: FormData) {
  const { supabase, staff } = await requireStaff();
  const back = `${SUGGESTIONS}/${id}`;
  if (!canManageHome(staff.role)) fail(HOME, MANAGERS_ONLY);
  if (!isUuid(id)) fail(SUGGESTIONS, "That suggestion doesn't exist.");
  const response = String(formData.get("response") ?? "").trim();
  if (response.length > 1000) fail(back, "Keep the response under 1000 characters.");
  const { error } = await supabase.rpc("ee_suggestion_publish", { p_id: id, p_show_name: formData.get("show_name") === "on", p_response: response || null });
  if (error) fail(back, friendlyError(error));
  refresh(SUGGESTIONS, back);
  done(back, "Published on Home.");
}

export async function unpublishSuggestionAction(id: string) {
  const { supabase, staff } = await requireStaff();
  const back = `${SUGGESTIONS}/${id}`;
  if (!canManageHome(staff.role)) fail(HOME, MANAGERS_ONLY);
  if (!isUuid(id)) fail(SUGGESTIONS, "That suggestion doesn't exist.");
  const { error } = await supabase.rpc("ee_suggestion_unpublish", { p_id: id });
  if (error) fail(back, friendlyError(error));
  refresh(SUGGESTIONS, back);
  done(back, "Taken down from Home. It is approved again.");
}

/** Assign a bonus and/or recognition (that is the approval), or clear it. */
export async function setSuggestionBonusAction(id: string, formData: FormData) {
  const { supabase, staff } = await requireStaff();
  const back = `${SUGGESTIONS}/${id}`;
  if (!canManageHome(staff.role)) fail(HOME, MANAGERS_ONLY);
  if (!isUuid(id)) fail(SUGGESTIONS, "That suggestion doesn't exist.");
  const clear = formData.get("clear") === "yes";
  const parsed = clear ? { bonus: null, recognition: null } : parseSuggestionBonus(formData);
  if ("error" in parsed) fail(back, parsed.error);
  const { error } = await supabase.rpc("ee_suggestion_bonus", { p_id: id, p_bonus_egp: parsed.bonus, p_recognition: parsed.recognition });
  if (error) fail(back, friendlyError(error));
  refresh(SUGGESTIONS, back);
  done(back, clear ? "Bonus and recognition cleared." : "Saved. The bonus is approved and still unpaid.");
}

export async function setSuggestionBonusPaidAction(id: string, formData: FormData) {
  const { supabase, staff } = await requireStaff();
  const back = `${SUGGESTIONS}/${id}`;
  if (!canManageHome(staff.role)) fail(HOME, MANAGERS_ONLY);
  if (!isUuid(id)) fail(SUGGESTIONS, "That suggestion doesn't exist.");
  const paid = formData.get("paid") === "yes";
  const { error } = await supabase.rpc("ee_suggestion_bonus_paid", { p_id: id, p_paid: paid });
  if (error) fail(back, friendlyError(error));
  refresh(SUGGESTIONS, back);
  done(back, paid ? "Marked as paid." : "Marked as not paid.");
}
