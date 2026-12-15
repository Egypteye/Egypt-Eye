import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { formatDate } from "./dates";
import type { Department, Role } from "./roles";
import { taskDepartmentsFor } from "./roles";
import { searchKindsFor, type SearchKind } from "./search";
import { TASK_DEPARTMENT_LABELS } from "./tasks";

type Db = SupabaseClient;

export type SearchHit = { key: string; title: string; detail: string; href: string };
export type SearchResults = Record<SearchKind, SearchHit[]>;

const LIMIT = 8;

function one<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

/**
 * Search every kind this role is offered, on the person's own session. A kind
 * the role is not offered is never queried at all (not queried and filtered
 * after: not queried), and the database's row rules still apply to the rest.
 */
export async function runSearch(db: Db, role: Role, department: Department | null, q: string): Promise<SearchResults> {
  const kinds = new Set(searchKindsFor(role));
  const out: SearchResults = { bookings: [], leads: [], customers: [], tasks: [], team: [] };
  const like = `%${q}%`;
  const jobs: Promise<void>[] = [];

  if (kinds.has("bookings")) {
    jobs.push(
      (async () => {
        // By reference, or by the name of the client it belongs to.
        const { data: people } = await db.from("ee_clients").select("id").ilike("name", like).limit(50);
        const ids = (people ?? []).map((c: { id: string }) => c.id);
        let query = db.from("ee_bookings").select("ref, status, service_type, ee_clients(name)").order("created_at", { ascending: false }).limit(LIMIT);
        query = ids.length ? query.or(`ref.ilike.${like},client_id.in.(${ids.join(",")})`) : query.ilike("ref", like);
        const { data } = await query;
        out.bookings = (data ?? []).map((b) => {
          const row = b as unknown as { ref: string; status: string; service_type: string | null; ee_clients: { name: string } | { name: string }[] | null };
          const who = one(row.ee_clients)?.name ?? "";
          return { key: row.ref, title: `${row.ref}${who ? ` · ${who}` : ""}`, detail: [row.status, row.service_type].filter(Boolean).join(" · "), href: `/bookings/${row.ref}` };
        });
      })(),
    );
  }

  if (kinds.has("leads")) {
    jobs.push(
      (async () => {
        const { data } = await db
          .from("ee_leads")
          .select("id, name, status, next_followup_on")
          .or(`name.ilike.${like},phone.ilike.${like},email.ilike.${like},instagram.ilike.${like}`)
          .order("updated_at", { ascending: false })
          .limit(LIMIT);
        out.leads = (data ?? []).map((l: { id: string; name: string; status: string; next_followup_on: string | null }) => ({
          key: l.id,
          title: l.name,
          detail: l.status === "open" && l.next_followup_on ? `open · next follow-up ${formatDate(l.next_followup_on)}` : l.status,
          href: `/followups/${l.id}`,
        }));
      })(),
    );
  }

  if (kinds.has("customers")) {
    jobs.push(
      (async () => {
        const { data } = await db
          .from("ee_clients")
          .select("id, name, country, email")
          .is("merged_into", null)
          .or(`name.ilike.${like},phone.ilike.${like},email.ilike.${like},instagram.ilike.${like}`)
          .order("updated_at", { ascending: false })
          .limit(LIMIT);
        out.customers = (data ?? []).map((c: { id: string; name: string; country: string | null; email: string | null }) => ({
          key: c.id,
          title: c.name,
          detail: [c.country, c.email].filter(Boolean).join(" · "),
          href: `/customers/${c.id}`,
        }));
      })(),
    );
  }

  if (kinds.has("tasks")) {
    const departments = taskDepartmentsFor(role, department);
    if (departments.length > 0) {
      jobs.push(
        (async () => {
          const { data } = await db
            .from("ee_tasks")
            .select("id, title, department, status, due_on")
            .in("department", departments)
            .ilike("title", like)
            .order("updated_at", { ascending: false })
            .limit(LIMIT);
          out.tasks = (data ?? []).map((t: { id: string; title: string; department: keyof typeof TASK_DEPARTMENT_LABELS; status: string; due_on: string | null }) => ({
            key: t.id,
            title: t.title,
            detail: [TASK_DEPARTMENT_LABELS[t.department], t.status, t.due_on ? `due ${formatDate(t.due_on)}` : null].filter(Boolean).join(" · "),
            href: `/tasks?dept=${t.department}`,
          }));
        })(),
      );
    }
  }

  if (kinds.has("team")) {
    jobs.push(
      (async () => {
        const { data } = await db.from("ee_staff").select("user_id, name, role, job_title, active").or(`name.ilike.${like},email.ilike.${like},job_title.ilike.${like}`).order("name").limit(LIMIT);
        out.team = (data ?? []).map((s: { user_id: string; name: string | null; role: string; job_title: string | null; active: boolean }) => ({
          key: s.user_id,
          title: s.name ?? "(no name)",
          detail: [s.job_title ?? s.role, s.active ? null : "inactive"].filter(Boolean).join(" · "),
          href: "/team",
        }));
      })(),
    );
  }

  await Promise.all(jobs);
  return out;
}
