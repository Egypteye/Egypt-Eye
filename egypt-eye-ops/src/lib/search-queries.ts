import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { formatDate } from "./dates";
import { matchesSearch } from "./customers";
import type { Department, Role } from "./roles";
import { taskDepartmentsFor } from "./roles";
import { searchKindsFor, type SearchKind } from "./search";
import { TASK_DEPARTMENT_LABELS } from "./tasks";

type Db = SupabaseClient;

export type SearchHit = { key: string; title: string; detail: string; href: string };
export type SearchResults = Record<SearchKind, SearchHit[]>;

const LIMIT = 8;
/** How many of the most recent records the smarter phone/handle matching looks through. */
const SMART_POOL = 1000;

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
        type L = { id: string; name: string; status: string; next_followup_on: string | null };
        // Also find a number typed another way ("+20 100 123 4567" for "0100 123 4567") or a handle with an @,
        // the way the customer list does: compared in the app over the recent inquiries this role can see.
        const { data: recent } = await db
          .from("ee_leads")
          .select("id, name, status, next_followup_on, phone, email, instagram")
          .order("updated_at", { ascending: false })
          .limit(SMART_POOL);
        const smart = ((recent ?? []) as (L & { phone: string | null; email: string | null; instagram: string | null })[]).filter((l) =>
          matchesSearch({ name: l.name, first_name: null, last_name: null, email: l.email, instagram: l.instagram, other_socials: null, phone: l.phone, whatsapp: null }, q),
        );
        const seen = new Set<string>();
        out.leads = [...((data ?? []) as L[]), ...smart]
          .filter((l) => (seen.has(l.id) ? false : (seen.add(l.id), true)))
          .slice(0, LIMIT)
          .map((l) => ({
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
        type C = { id: string; name: string; country: string | null; email: string | null };
        const { data: recent } = await db
          .from("ee_clients")
          .select("id, name, first_name, last_name, country, email, instagram, other_socials, phone, whatsapp")
          .is("merged_into", null)
          .order("updated_at", { ascending: false })
          .limit(SMART_POOL);
        const smart = ((recent ?? []) as (C & Parameters<typeof matchesSearch>[0])[]).filter((c) => matchesSearch(c, q));
        const seen = new Set<string>();
        out.customers = [...((data ?? []) as C[]), ...smart]
          .filter((c) => (seen.has(c.id) ? false : (seen.add(c.id), true)))
          .slice(0, LIMIT)
          .map((c) => ({ key: c.id, title: c.name, detail: [c.country, c.email].filter(Boolean).join(" · "), href: `/customers/${c.id}` }));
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
