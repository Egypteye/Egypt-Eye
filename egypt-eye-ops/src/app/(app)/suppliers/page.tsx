import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Card, Empty, Field, Flash, PageHeader, ReadOnlyNote, TextArea, buttonClass, buttonQuietClass, inputClass } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { formatDate } from "@/lib/dates";
import { ITEM_STATUS_LABELS, SUPPLIER_KINDS, SUPPLIER_KIND_LABELS, SUPPLIER_KIND_PLURAL, isSupplierKind, timeOrNull, type Supplier } from "@/lib/itinerary";
import { assignmentsFor, listSuppliers, type Assignment } from "@/lib/itinerary-queries";
import { canManageSuppliers, canSeeBookings, canSeeSuppliers } from "@/lib/roles";
import { addSupplierAction, saveSupplierAction, setSupplierActiveAction } from "./actions";

export const metadata: Metadata = { title: "Suppliers" };

type Params = { kind?: string; archived?: string; open?: string; ok?: string; error?: string };

export default async function SuppliersPage({ searchParams }: { searchParams: Promise<Params> }) {
  const { supabase, staff } = await requireStaff();
  if (!canSeeSuppliers(staff.role)) redirect("/");
  const { kind: kindRaw, archived, open, ok, error } = await searchParams;
  const showArchived = archived === "1";
  const kind = isSupplierKind(kindRaw) ? kindRaw : null;
  const manage = canManageSuppliers(staff.role);
  const links = canSeeBookings(staff.role);

  const all = await listSuppliers(supabase, true);
  const archivedCount = all.filter((s) => !s.active).length;
  const shown = all.filter((s) => (showArchived || s.active) && (kind === null || s.kind === kind));
  const here = `/suppliers${kind || showArchived ? `?${[kind ? `kind=${kind}` : "", showArchived ? "archived=1" : ""].filter(Boolean).join("&")}` : ""}`;
  const assignments: Assignment[] = open ? await assignmentsFor(supabase, open).catch(() => []) : [];

  return (
    <>
      <PageHeader title="Suppliers" subtitle="Guides, drivers, vehicles and other people you work with. Pick them on an activity in a booking." />
      <Flash error={error} ok={ok} />
      {!manage ? <ReadOnlyNote>You can see the directory but not change it. Operations keeps it.</ReadOnlyNote> : null}

      <nav className="mb-4 flex flex-wrap gap-2" aria-label="Kinds of supplier">
        <Link href={showArchived ? "/suppliers?archived=1" : "/suppliers"} className={kind === null ? buttonClass : buttonQuietClass}>
          All
        </Link>
        {SUPPLIER_KINDS.map((k) => (
          <Link key={k} href={`/suppliers?kind=${k}${showArchived ? "&archived=1" : ""}`} className={kind === k ? buttonClass : buttonQuietClass}>
            {SUPPLIER_KIND_PLURAL[k]}
          </Link>
        ))}
        {archivedCount > 0 ? (
          <Link href={`/suppliers?${kind ? `kind=${kind}&` : ""}archived=${showArchived ? "0" : "1"}`} className={buttonQuietClass}>
            {showArchived ? "Hide archived" : `Show archived (${archivedCount})`}
          </Link>
        ) : null}
      </nav>

      {manage ? (
        <Card title="Add a supplier" className="mb-4">
          <form action={addSupplierAction} className="grid gap-3 sm:grid-cols-6" data-testid="add-supplier-form">
            <input type="hidden" name="returnTo" value={here} />
            <Field label="Name" name="name" required maxLength={120} className="sm:col-span-3" autoComplete="off" />
            <label className="block sm:col-span-3">
              <span className="block text-xs font-semibold uppercase tracking-wider text-ink-soft">Kind</span>
              <select name="kind" defaultValue={kind ?? "guide"} className={inputClass}>
                {SUPPLIER_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {SUPPLIER_KIND_LABELS[k]}
                  </option>
                ))}
              </select>
            </label>
            <Field label="Phone" name="phone" type="tel" inputMode="tel" maxLength={40} className="sm:col-span-3" autoComplete="off" />
            <Field label="Notes" name="notes" maxLength={1000} className="sm:col-span-3" autoComplete="off" />
            <div className="sm:col-span-6">
              <button type="submit" className={buttonClass}>
                Add supplier
              </button>
            </div>
          </form>
        </Card>
      ) : null}

      {shown.length === 0 ? <Empty>{all.length === 0 ? "No suppliers yet." : "Nothing here."}</Empty> : null}
      <ul className="grid gap-3" data-testid="supplier-list">
        {shown.map((s) => (
          <li key={s.id}>
            <SupplierCard supplier={s} manage={manage} returnTo={here} isOpen={open === s.id} assignments={open === s.id ? assignments : []} links={links} />
          </li>
        ))}
      </ul>
    </>
  );
}

function SupplierCard({
  supplier: s,
  manage,
  returnTo,
  isOpen,
  assignments,
  links,
}: {
  supplier: Supplier;
  manage: boolean;
  returnTo: string;
  isOpen: boolean;
  assignments: Assignment[];
  links: boolean;
}) {
  const sep = returnTo.includes("?") ? "&" : "?";
  return (
    <Card className="p-4">
      <div data-testid="supplier-card" data-name={s.name} data-kind={s.kind} data-active={String(s.active)}>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-bold text-ink">{s.name}</span>
          <span className="rounded bg-black/5 px-2 py-0.5 text-xs font-semibold text-ink">{SUPPLIER_KIND_LABELS[s.kind]}</span>
          {!s.active ? <span className="rounded bg-terracotta/10 px-2 py-0.5 text-xs font-semibold text-terracotta">Archived</span> : null}
          {s.phone ? (
            <a href={`tel:${s.phone.replace(/[^\d+]/g, "")}`} className="text-sm font-semibold text-gold-dark underline tabular">
              {s.phone}
            </a>
          ) : null}
        </div>
        {s.notes ? <p className="mt-1 text-sm text-ink-soft">{s.notes}</p> : null}

        <details className="mt-2" open={isOpen}>
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-gold-dark">Booked for</summary>
          {isOpen ? (
            assignments.length === 0 ? (
              <p className="text-sm text-ink-soft">Not booked for anything yet.</p>
            ) : (
              <ul className="space-y-1 text-sm" data-testid="supplier-assignments">
                {assignments.map((a) => (
                  <li key={a.id}>
                    <span className="tabular">{a.service_date ? formatDate(a.service_date) : "No date"}</span>
                    {timeOrNull(a.start_time) ? ` ${timeOrNull(a.start_time)}` : ""} · {a.title} ·{" "}
                    {links && a.ref ? (
                      <Link href={`/bookings/${a.ref}`} className="font-semibold text-gold-dark underline">
                        {a.ref}
                      </Link>
                    ) : (
                      (a.ref ?? "")
                    )}{" "}
                    <span className="text-ink-soft">({ITEM_STATUS_LABELS[a.status]})</span>
                  </li>
                ))}
              </ul>
            )
          ) : (
            <Link href={`${returnTo}${sep}open=${s.id}`} className="text-sm font-semibold text-gold-dark underline">
              Show what they are booked for
            </Link>
          )}
        </details>

        {manage ? (
          <details className="mt-1">
            <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-gold-dark">Edit</summary>
            <form action={saveSupplierAction.bind(null, s.id)} className="grid gap-3 sm:grid-cols-6" data-testid="edit-supplier-form">
              <input type="hidden" name="returnTo" value={returnTo} />
              <Field label="Name" name="name" defaultValue={s.name} required maxLength={120} className="sm:col-span-3" autoComplete="off" />
              <label className="block sm:col-span-3">
                <span className="block text-xs font-semibold uppercase tracking-wider text-ink-soft">Kind</span>
                <select name="kind" defaultValue={s.kind} className={inputClass}>
                  {SUPPLIER_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {SUPPLIER_KIND_LABELS[k]}
                    </option>
                  ))}
                </select>
              </label>
              <Field label="Phone" name="phone" type="tel" inputMode="tel" defaultValue={s.phone} maxLength={40} className="sm:col-span-3" autoComplete="off" />
              <TextArea label="Notes" name="notes" defaultValue={s.notes} rows={2} className="sm:col-span-6" />
              <div className="flex flex-wrap gap-2 sm:col-span-6">
                <button type="submit" className={buttonClass}>
                  Save
                </button>
              </div>
            </form>
            <form action={setSupplierActiveAction.bind(null, s.id, !s.active)} className="mt-2">
              <input type="hidden" name="returnTo" value={returnTo} />
              <button type="submit" className={buttonQuietClass}>
                {s.active ? "Archive" : "Bring back"}
              </button>
            </form>
          </details>
        ) : null}
      </div>
    </Card>
  );
}
