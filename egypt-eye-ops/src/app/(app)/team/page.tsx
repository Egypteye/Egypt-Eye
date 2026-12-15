import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Card, Field, Flash, PageHeader, SelectField, buttonClass, buttonQuietClass } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { DEPARTMENTS, DEPARTMENT_NAMES, ROLES, ROLE_LABELS, canManageTeam } from "@/lib/roles";
import { addStaffAction, setStaffAction, setStaffTitleAction } from "./actions";

export const metadata: Metadata = { title: "Team" };

type StaffRow = { user_id: string; email: string; name: string | null; role: (typeof ROLES)[number]; active: boolean; job_title: string | null; department: string | null };

const ROLE_OPTIONS = ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r] }));
const DEPARTMENT_OPTIONS = [{ value: "", label: "None" }, ...DEPARTMENTS.map((d) => ({ value: d, label: DEPARTMENT_NAMES[d] }))];

export default async function TeamPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { supabase, staff } = await requireStaff();
  if (!canManageTeam(staff.role)) redirect("/");
  const { ok, error } = await searchParams;

  const { data, error: loadError } = await supabase.from("ee_staff").select("user_id, email, name, role, active, job_title, department").order("name");
  if (loadError) throw new Error(`Could not load the team: ${loadError.message}`);
  const rows = (data ?? []) as StaffRow[];

  return (
    <>
      <PageHeader title="Team" subtitle="Who can sign in, and what they can do" />
      <Flash error={error} ok={ok} />

      <div className="mb-4 rounded-xl border border-line bg-sand px-4 py-3 text-sm text-ink-soft">
        <p>
          <strong>Admin</strong>: everything, including this page and the Customers area. <strong>Reservations</strong>: leads, bookings, quotes, prices, days and follow-ups.{" "}
          <strong>Operations</strong>: day details, assignments, crew notes, and marking bookings completed. <strong>Marketing</strong>: the calendar, their department's tasks and the restricted Completed Services view (customer profiles are Admin only).{" "}
          <strong>Inspector</strong>: can read everything for review, and change nothing. <strong>Photo Editor</strong>: sees only the photo jobs they are given, with no prices or customer contact details. Nobody can delete a client or booking.
        </p>
        <p className="mt-2">
          The <strong>department</strong> decides which dashboard and calendar someone works in. It is separate from the role, which decides what the database allows. Sales is reserved for later.
        </p>
      </div>

      <Card title={`People (${rows.length})`}>
        <ul className="space-y-3">
          {rows.map((p) => (
            <li key={p.user_id} className="rounded-lg border border-line px-3 py-3">
              <form action={setStaffAction.bind(null, p.user_id)} className="flex flex-wrap items-end gap-3">
                <div className="min-w-48 flex-1">
                  <p className="font-semibold text-ink">
                    {p.name ?? p.email}
                    {p.user_id === staff.userId ? <span className="ml-2 text-xs font-normal text-ink-soft">(you)</span> : null}
                  </p>
                  <p className="text-xs text-ink-soft">{p.email}</p>
                </div>
                <SelectField label="Role" name="role" options={ROLE_OPTIONS} defaultValue={p.role} />
                <SelectField label="Department" name="department" options={DEPARTMENT_OPTIONS} defaultValue={p.department ?? ""} />
                <label className="flex min-h-11 items-center gap-2 text-sm">
                  <input type="checkbox" name="active" defaultChecked={p.active} className="size-5" />
                  Can sign in
                </label>
                <button type="submit" className={buttonQuietClass}>
                  Save
                </button>
              </form>
              <form action={setStaffTitleAction.bind(null, p.user_id)} className="mt-3 flex flex-wrap items-end gap-3 border-t border-line-soft pt-3">
                <Field label="Job title (shown on their Home page)" name="job_title" defaultValue={p.job_title} maxLength={80} className="min-w-48 flex-1" />
                <button type="submit" className={buttonQuietClass}>
                  Save title
                </button>
              </form>
            </li>
          ))}
        </ul>
      </Card>

      <Card title="Add a team member" className="mt-4">
        <p className="mb-3 text-sm text-ink-soft">
          First create their login in Supabase (<em>Authentication → Users → Add user</em>, tick &ldquo;Auto confirm&rdquo;), then add their email here to give them a role.
        </p>
        <form action={addStaffAction} className="grid gap-3 sm:grid-cols-4 sm:items-end">
          <Field label="Email" name="email" type="email" required autoComplete="off" />
          <Field label="Name" name="name" autoComplete="off" />
          <SelectField label="Role" name="role" options={ROLE_OPTIONS} defaultValue="operations" />
          <button type="submit" className={buttonClass}>
            Add
          </button>
        </form>
      </Card>
    </>
  );
}
