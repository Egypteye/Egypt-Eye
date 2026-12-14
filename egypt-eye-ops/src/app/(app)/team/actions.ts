"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/auth";
import { friendlyError } from "@/lib/errors";
import { done, fail } from "@/lib/flash";
import { isUuid } from "@/lib/queries";
import { canManageTeam, isDepartmentValue, isRole } from "@/lib/roles";

export async function addStaffAction(formData: FormData) {
  const { supabase, staff } = await requireStaff();
  if (!canManageTeam(staff.role)) fail("/", "Only an admin can manage the team.");

  const email = String(formData.get("email") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  const role = String(formData.get("role") ?? "");
  if (!email.includes("@")) fail("/team", "Enter the person's email.");
  if (!isRole(role)) fail("/team", "Choose a role.");

  const { error } = await supabase.rpc("ee_add_staff", { p_email: email, p_name: name, p_role: role });
  if (error) fail("/team", friendlyError(error));

  revalidatePath("/team");
  done("/team", "Team member saved.");
}

export async function setStaffAction(userId: string, formData: FormData) {
  const { supabase, staff } = await requireStaff();
  if (!canManageTeam(staff.role)) fail("/", "Only an admin can manage the team.");
  if (!isUuid(userId)) fail("/team", "That person doesn't exist.");

  const role = String(formData.get("role") ?? "");
  if (!isRole(role)) fail("/team", "Choose a role.");
  const active = formData.get("active") === "on";

  const { error } = await supabase.rpc("ee_set_staff", { p_user: userId, p_role: role, p_active: active });
  if (error) fail("/team", friendlyError(error));

  // The department is optional: blank means "none" (Admin, Inspector, Photo Editor).
  const rawDepartment = String(formData.get("department") ?? "");
  if (rawDepartment !== "" && !isDepartmentValue(rawDepartment)) fail("/team", "Choose a department from the list.");
  const { error: deptError } = await supabase.rpc("ee_set_staff_department", { p_user: userId, p_department: rawDepartment || null });
  if (deptError) fail("/team", friendlyError(deptError));

  revalidatePath("/team");
  done("/team", "Saved.");
}

/** The job title shown under a person's name on their Home page. Blank clears it. */
export async function setStaffTitleAction(userId: string, formData: FormData) {
  const { supabase, staff } = await requireStaff();
  if (!canManageTeam(staff.role)) fail("/", "Only an admin can manage the team.");
  if (!isUuid(userId)) fail("/team", "That person doesn't exist.");

  const title = String(formData.get("job_title") ?? "").trim();
  if (title.length > 80) fail("/team", "Keep the job title under 80 characters.");

  const { error } = await supabase.rpc("ee_set_staff_title", { p_user: userId, p_title: title });
  if (error) fail("/team", friendlyError(error));

  revalidatePath("/team");
  revalidatePath("/home");
  done("/team", "Job title saved.");
}
