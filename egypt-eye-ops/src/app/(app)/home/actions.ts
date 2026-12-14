"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/auth";
import { isIsoDate } from "@/lib/dates";
import { friendlyError } from "@/lib/errors";
import { done, fail } from "@/lib/flash";
import {
  AVATAR_MAX_BYTES,
  AUDIENCE_PEOPLE,
  AUDIENCE_PERSON,
  avatarExt,
  avatarPathFor,
  isOwnAvatarPath,
  parseAudience,
  parseBonus,
  parseMaxTakers,
  parseOptionalDate,
  parseTitleBody,
} from "@/lib/home";
import { isUuid } from "@/lib/queries";
import { canManageHome } from "@/lib/roles";

// Everything an employee can do here is small (tick an objective, take a
// mission, hand it in, set a photo). Everything else is management's. The
// role checks give a clear message; the database refuses the same things.

const HOME = "/home";
const MANAGERS_ONLY = "Only management can change the Home page.";

function refresh() {
  revalidatePath(HOME);
}

function readAudience(form: FormData, allowPeople: boolean, allowPerson: boolean) {
  const choice = String(form.get("audience") ?? "");
  const people = form.getAll("people").map(String);
  const person = String(form.get("person") ?? "") || null;
  if (!allowPeople && choice === AUDIENCE_PEOPLE) return { error: "Choose who it is for." };
  if (!allowPerson && choice === AUDIENCE_PERSON) return { error: "Choose who it is for." };
  return parseAudience(choice, { people, person }, isUuid);
}

// ---- Vision (management) ---------------------------------------------------

export async function saveVisionAction(formData: FormData) {
  const { supabase, staff } = await requireStaff();
  if (!canManageHome(staff.role)) fail(HOME, MANAGERS_ONLY);
  const parsed = parseTitleBody(formData, { bodyRequired: false, bodyMax: 2000 });
  if ("error" in parsed) fail(`${HOME}#vision`, parsed.error);

  const { error } = await supabase
    .from("ee_vision")
    .update({ title: parsed.title, body: parsed.body, updated_by: staff.userId, updated_at: new Date().toISOString() })
    .eq("id", 1);
  if (error) fail(`${HOME}#vision`, friendlyError(error));
  refresh();
  done(`${HOME}#vision`, "Vision saved.");
}

// ---- Objectives ------------------------------------------------------------

export async function addObjectiveAction(formData: FormData) {
  const { supabase, staff } = await requireStaff();
  if (!canManageHome(staff.role)) fail(HOME, MANAGERS_ONLY);
  const text = parseTitleBody(formData, { bodyRequired: false, bodyMax: 600 });
  if ("error" in text) fail(`${HOME}#objectives`, text.error);
  const due = parseOptionalDate(formData, "due_on", "due date");
  if ("error" in due) fail(`${HOME}#objectives`, due.error);
  const who = readAudience(formData, false, true);
  if ("error" in who) fail(`${HOME}#objectives`, who.error);

  const a = who.audience;
  const row = {
    title: text.title,
    description: text.body,
    due_on: due.date,
    scope: a.kind === "everyone" ? "company" : a.kind === "department" ? "department" : "person",
    department: a.kind === "department" ? a.department : null,
    assignee: a.kind === "person" ? a.person : null,
  };
  const { error } = await supabase.from("ee_objectives").insert(row);
  if (error) fail(`${HOME}#objectives`, friendlyError(error));
  refresh();
  done(`${HOME}#objectives`, "Objective added.");
}

export async function closeObjectiveAction(id: string) {
  const { supabase, staff } = await requireStaff();
  if (!canManageHome(staff.role)) fail(HOME, MANAGERS_ONLY);
  if (!isUuid(id)) fail(HOME, "That objective doesn't exist.");
  const { error } = await supabase.from("ee_objectives").update({ closed: true }).eq("id", id);
  if (error) fail(`${HOME}#objectives`, friendlyError(error));
  refresh();
  done(`${HOME}#objectives`, "Objective closed.");
}

/** An employee ticks or unticks their own objective. */
export async function setObjectiveDoneAction(id: string, formData: FormData) {
  const { supabase } = await requireStaff();
  if (!isUuid(id)) fail(HOME, "That objective doesn't exist.");
  const doneNow = formData.get("done") === "yes";
  const { error } = await supabase.rpc("ee_set_objective_done", { p_objective: id, p_done: doneNow });
  if (error) fail(`${HOME}#objectives`, friendlyError(error));
  refresh();
  done(`${HOME}#objectives`);
}

// ---- Announcements ---------------------------------------------------------

export async function addAnnouncementAction(formData: FormData) {
  const { supabase, staff } = await requireStaff();
  if (!canManageHome(staff.role)) fail(HOME, MANAGERS_ONLY);
  const text = parseTitleBody(formData, { bodyRequired: true, bodyMax: 2000 });
  if ("error" in text) fail(`${HOME}#announcements`, text.error);
  const who = readAudience(formData, true, false);
  if ("error" in who) fail(`${HOME}#announcements`, who.error);

  const a = who.audience;
  const row = {
    title: text.title,
    body: text.body,
    important: formData.get("important") === "on",
    audience: a.kind === "everyone" ? "everyone" : a.kind === "department" ? "department" : "people",
    department: a.kind === "department" ? a.department : null,
    people: a.kind === "people" ? a.people : [],
  };
  const { error } = await supabase.from("ee_announcements").insert(row);
  if (error) fail(`${HOME}#announcements`, friendlyError(error));
  refresh();
  done(`${HOME}#announcements`, "Announcement published.");
}

export async function archiveAnnouncementAction(id: string) {
  const { supabase, staff } = await requireStaff();
  if (!canManageHome(staff.role)) fail(HOME, MANAGERS_ONLY);
  if (!isUuid(id)) fail(HOME, "That announcement doesn't exist.");
  const { error } = await supabase.from("ee_announcements").update({ archived: true }).eq("id", id);
  if (error) fail(`${HOME}#announcements`, friendlyError(error));
  refresh();
  done(`${HOME}#announcements`, "Announcement removed from the page.");
}

// ---- Missions --------------------------------------------------------------

export async function addMissionAction(formData: FormData) {
  const { supabase, staff } = await requireStaff();
  if (!canManageHome(staff.role)) fail(HOME, MANAGERS_ONLY);
  const text = parseTitleBody(formData, { bodyRequired: false, bodyMax: 1000 });
  if ("error" in text) fail(`${HOME}#missions`, text.error);
  const bonus = parseBonus(formData);
  if ("error" in bonus) fail(`${HOME}#missions`, bonus.error);
  const deadline = parseOptionalDate(formData, "deadline", "deadline");
  if ("error" in deadline) fail(`${HOME}#missions`, deadline.error);
  const max = parseMaxTakers(formData);
  if ("error" in max) fail(`${HOME}#missions`, max.error);
  const who = readAudience(formData, true, false);
  if ("error" in who) fail(`${HOME}#missions`, who.error);

  const a = who.audience;
  const row = {
    title: text.title,
    description: text.body,
    bonus_egp: bonus.bonus,
    deadline: deadline.date,
    max_takers: max.max,
    eligible: a.kind === "everyone" ? "everyone" : a.kind === "department" ? "department" : "people",
    department: a.kind === "department" ? a.department : null,
    people: a.kind === "people" ? a.people : [],
  };
  const { error } = await supabase.from("ee_missions").insert(row);
  if (error) fail(`${HOME}#missions`, friendlyError(error));
  refresh();
  done(`${HOME}#missions`, "Mission published.");
}

export async function setMissionStatusAction(id: string, formData: FormData) {
  const { supabase, staff } = await requireStaff();
  if (!canManageHome(staff.role)) fail(HOME, MANAGERS_ONLY);
  if (!isUuid(id)) fail(HOME, "That mission doesn't exist.");
  const status = String(formData.get("status") ?? "");
  if (status !== "open" && status !== "closed") fail(`${HOME}#missions`, "Choose open or closed.");
  const { error } = await supabase.from("ee_missions").update({ status }).eq("id", id);
  if (error) fail(`${HOME}#missions`, friendlyError(error));
  refresh();
  done(`${HOME}#missions`, status === "closed" ? "Mission closed." : "Mission reopened.");
}

/** An employee shows interest, takes a mission, or backs out. */
export async function claimMissionAction(id: string, formData: FormData) {
  const { supabase } = await requireStaff();
  if (!isUuid(id)) fail(HOME, "That mission doesn't exist.");
  const action = String(formData.get("action") ?? "");
  if (action !== "interested" && action !== "accepted" && action !== "withdraw") fail(`${HOME}#missions`, "Choose what to do.");
  const { error } = await supabase.rpc("ee_mission_claim", { p_mission: id, p_action: action });
  if (error) fail(`${HOME}#missions`, friendlyError(error));
  refresh();
  done(
    `${HOME}#missions`,
    action === "accepted" ? "It's yours. Hand it in here when it's done." : action === "interested" ? "Noted. Management can see you're interested." : "You're no longer on that mission.",
  );
}

export async function submitMissionAction(id: string, formData: FormData) {
  const { supabase } = await requireStaff();
  if (!isUuid(id)) fail(HOME, "That mission doesn't exist.");
  const note = String(formData.get("note") ?? "").trim().slice(0, 1000);
  const { error } = await supabase.rpc("ee_mission_submit", { p_mission: id, p_note: note });
  if (error) fail(`${HOME}#missions`, friendlyError(error));
  refresh();
  done(`${HOME}#missions`, "Handed in. Management will review it.");
}

export async function reviewMissionAction(id: string, userId: string, formData: FormData) {
  const { supabase, staff } = await requireStaff();
  if (!canManageHome(staff.role)) fail(HOME, MANAGERS_ONLY);
  if (!isUuid(id) || !isUuid(userId)) fail(HOME, "That mission doesn't exist.");
  const decision = String(formData.get("decision") ?? "");
  if (decision !== "approve" && decision !== "reject") fail(`${HOME}#missions`, "Choose approve or reject.");
  const note = String(formData.get("note") ?? "").trim().slice(0, 600);
  const { error } = await supabase.rpc("ee_mission_review", {
    p_mission: id,
    p_user: userId,
    p_approve: decision === "approve",
    p_note: note,
  });
  if (error) fail(`${HOME}#missions`, friendlyError(error));
  refresh();
  done(`${HOME}#missions`, decision === "approve" ? "Approved." : "Sent back with your note.");
}

export async function setBonusPaidAction(id: string, userId: string, formData: FormData) {
  const { supabase, staff } = await requireStaff();
  if (!canManageHome(staff.role)) fail(HOME, MANAGERS_ONLY);
  if (!isUuid(id) || !isUuid(userId)) fail(HOME, "That mission doesn't exist.");
  const paid = formData.get("paid") === "yes";
  const { error } = await supabase.rpc("ee_mission_bonus_paid", { p_mission: id, p_user: userId, p_paid: paid });
  if (error) fail(`${HOME}#missions`, friendlyError(error));
  refresh();
  done(`${HOME}#missions`, paid ? "Bonus marked as paid." : "Bonus marked as not paid.");
}

// ---- Events ----------------------------------------------------------------

export async function addEventAction(formData: FormData) {
  const { supabase, staff } = await requireStaff();
  if (!canManageHome(staff.role)) fail(HOME, MANAGERS_ONLY);
  const text = parseTitleBody(formData, { bodyRequired: false, bodyKey: "note", bodyMax: 300 });
  if ("error" in text) fail(`${HOME}#events`, text.error);
  const date = String(formData.get("starts_on") ?? "");
  if (!isIsoDate(date)) fail(`${HOME}#events`, "Enter the date of the event.");
  const { error } = await supabase.from("ee_events").insert({ title: text.title, starts_on: date, note: text.body });
  if (error) fail(`${HOME}#events`, friendlyError(error));
  refresh();
  done(`${HOME}#events`, "Event added.");
}

export async function deleteEventAction(id: string) {
  const { supabase, staff } = await requireStaff();
  if (!canManageHome(staff.role)) fail(HOME, MANAGERS_ONLY);
  if (!isUuid(id)) fail(HOME, "That event doesn't exist.");
  const { error } = await supabase.from("ee_events").delete().eq("id", id);
  if (error) fail(`${HOME}#events`, friendlyError(error));
  refresh();
  done(`${HOME}#events`, "Event removed.");
}

// ---- Own photo ---------------------------------------------------------------

/**
 * Called by the photo picker with an already-shrunk image. Returns a message
 * instead of redirecting because the picker is a small client component.
 */
export async function saveAvatarAction(formData: FormData): Promise<{ error?: string }> {
  const { supabase, staff } = await requireStaff();
  const file = formData.get("photo");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a photo first." };
  const ext = avatarExt(file.type);
  if (!ext) return { error: "Use a JPG, PNG or WebP photo." };
  if (file.size > AVATAR_MAX_BYTES) return { error: "That photo is too large. Try a smaller one." };

  const path = avatarPathFor(staff.userId, ext, Date.now());
  const { error: uploadError } = await supabase.storage.from("ee-avatars").upload(path, file, { contentType: file.type, upsert: false });
  if (uploadError) return { error: "The photo could not be uploaded. Please try again." };

  const { error: saveError } = await supabase.rpc("ee_set_my_avatar", { p_path: path });
  if (saveError) {
    await supabase.storage.from("ee-avatars").remove([path]);
    return { error: friendlyError(saveError) };
  }
  // Tidy up the one it replaces, so photos do not pile up.
  if (isOwnAvatarPath(staff.userId, staff.avatarPath) && staff.avatarPath !== path) {
    await supabase.storage.from("ee-avatars").remove([staff.avatarPath as string]);
  }
  refresh();
  return {};
}

export async function removeAvatarAction() {
  const { supabase, staff } = await requireStaff();
  const { error } = await supabase.rpc("ee_set_my_avatar", { p_path: null });
  if (error) fail(HOME, friendlyError(error));
  if (isOwnAvatarPath(staff.userId, staff.avatarPath)) {
    await supabase.storage.from("ee-avatars").remove([staff.avatarPath as string]);
  }
  refresh();
  done(HOME, "Photo removed.");
}
