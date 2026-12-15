"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/auth";
import { friendlyError } from "@/lib/errors";
import { done, fail } from "@/lib/flash";
import { AUDIENCE_PEOPLE, AUDIENCE_PERSON, parseAudience, parseOptionalDate, parseTitleBody } from "@/lib/home";
import { isUuid } from "@/lib/queries";
import { canManageHome } from "@/lib/roles";

// Daily objectives used to live on Home. Home is now the personal page, so the
// same objectives, with the same database rules, live under My Desk. Ticking
// one is the employee's own; adding and closing is management's.

const PAGE = "/desk/objectives";
const MANAGERS_ONLY = "Only management can change objectives.";

function refresh() {
  revalidatePath(PAGE);
  revalidatePath("/desk");
}

export async function addObjectiveAction(formData: FormData) {
  const { supabase, staff } = await requireStaff();
  if (!canManageHome(staff.role)) fail(PAGE, MANAGERS_ONLY);
  const text = parseTitleBody(formData, { bodyRequired: false, bodyMax: 600 });
  if ("error" in text) fail(PAGE, text.error);
  const due = parseOptionalDate(formData, "due_on", "due date");
  if ("error" in due) fail(PAGE, due.error);
  const choice = String(formData.get("audience") ?? "");
  if (choice === AUDIENCE_PEOPLE) fail(PAGE, "Choose who it is for.");
  const who = parseAudience(choice, { people: [], person: String(formData.get("person") ?? "") || null }, isUuid);
  if ("error" in who) fail(PAGE, who.error);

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
  if (error) fail(PAGE, friendlyError(error));
  refresh();
  done(PAGE, "Objective added.");
}

export async function closeObjectiveAction(id: string) {
  const { supabase, staff } = await requireStaff();
  if (!canManageHome(staff.role)) fail(PAGE, MANAGERS_ONLY);
  if (!isUuid(id)) fail(PAGE, "That objective doesn't exist.");
  const { error } = await supabase.from("ee_objectives").update({ closed: true }).eq("id", id);
  if (error) fail(PAGE, friendlyError(error));
  refresh();
  done(PAGE, "Objective closed.");
}

/** An employee ticks or unticks their own objective. */
export async function setObjectiveDoneAction(id: string, formData: FormData) {
  const { supabase } = await requireStaff();
  if (!isUuid(id)) fail(PAGE, "That objective doesn't exist.");
  const doneNow = formData.get("done") === "yes";
  const { error } = await supabase.rpc("ee_set_objective_done", { p_objective: id, p_done: doneNow });
  if (error) fail(PAGE, friendlyError(error));
  refresh();
  done(PAGE);
}

void AUDIENCE_PERSON;
