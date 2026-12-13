import type { Metadata } from "next";
import Link from "next/link";
import { Empty, Flash, LinkButton, PageHeader, buttonClass, inputClass } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { listClients } from "@/lib/queries";
import { canEditClients } from "@/lib/roles";

export const metadata: Metadata = { title: "Clients" };

export default async function ClientsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; archived?: string; ok?: string; error?: string }>;
}) {
  const { supabase, staff } = await requireStaff();
  const { q = "", archived, ok, error } = await searchParams;
  const showArchived = archived === "1";
  const clients = await listClients(supabase, q, showArchived);

  return (
    <>
      <PageHeader title="Clients" subtitle={`${clients.length} shown`}>
        {canEditClients(staff.role) ? <LinkButton href="/clients/new">Add client</LinkButton> : null}
      </PageHeader>
      <Flash error={error} ok={ok} />

      <form className="mb-4 flex gap-2" role="search">
        <input
          name="q"
          defaultValue={q}
          placeholder="Search name, phone or email"
          aria-label="Search clients"
          className={`${inputClass} !mt-0`}
          autoComplete="off"
        />
        {showArchived ? <input type="hidden" name="archived" value="1" /> : null}
        <button type="submit" className={buttonClass}>
          Search
        </button>
      </form>

      {clients.length === 0 ? (
        <Empty>{q ? "No client matches that search." : "No clients yet. Add the first one."}</Empty>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {clients.map((c) => (
            <li key={c.id}>
              <Link
                href={`/clients/${c.id}`}
                className="block rounded-xl border border-black/10 bg-white px-4 py-3 shadow-sm transition hover:border-gold-dark"
              >
                <p className="font-semibold text-ink">
                  {c.name}
                  {c.archived ? <span className="ml-2 text-xs font-normal text-ink-soft">(archived)</span> : null}
                </p>
                <p className="text-sm text-ink-soft tabular">{c.phone ?? "No phone yet"}</p>
                {c.source || c.country ? (
                  <p className="text-xs text-ink-soft">{[c.source, c.country].filter(Boolean).join(" · ")}</p>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      )}

      <p className="mt-6 text-sm">
        <Link
          className="font-semibold text-gold-dark underline"
          href={showArchived ? `/clients${q ? `?q=${encodeURIComponent(q)}` : ""}` : `/clients?archived=1${q ? `&q=${encodeURIComponent(q)}` : ""}`}
        >
          {showArchived ? "Hide archived clients" : "Show archived clients"}
        </Link>
      </p>
    </>
  );
}
