import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ClientFields } from "@/components/ClientFields";
import {
  Card,
  Empty,
  Flash,
  LinkButton,
  PageHeader,
  ReadOnlyNote,
  StatusBadge,
  buttonClass,
  buttonQuietClass,
} from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { formatDate } from "@/lib/dates";
import { formatUsd } from "@/lib/money";
import { clientBookings, getClient, leadsForClient } from "@/lib/queries";
import { canEditClients } from "@/lib/roles";
import { archiveClientAction, updateClientAction } from "../actions";

export const metadata: Metadata = { title: "Client" };

export default async function ClientPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { supabase, staff } = await requireStaff();
  const { id } = await params;
  const { ok, error } = await searchParams;

  const client = await getClient(supabase, id);
  if (!client) notFound();
  const bookings = await clientBookings(supabase, id);
  // Operations cannot read the follow-up list, so for them this is simply empty.
  const followups = await leadsForClient(supabase, id);
  const editable = canEditClients(staff.role);

  return (
    <>
      <PageHeader title={client.name} subtitle={client.archived ? "Archived" : undefined}>
        <Link href="/clients" className="text-sm font-semibold text-gold-dark underline">
          ← All clients
        </Link>
        {editable && !client.archived ? <LinkButton href={`/bookings/new?client=${client.id}`}>New booking</LinkButton> : null}
      </PageHeader>
      <Flash error={error} ok={ok} />

      <div className="grid gap-4 lg:grid-cols-5">
        <Card title="Profile" className="lg:col-span-3">
          <form action={updateClientAction.bind(null, client.id)} className="space-y-4">
            <ClientFields client={client} disabled={!editable} />
            {editable ? (
              <button type="submit" className={buttonClass}>
                Save profile
              </button>
            ) : (
              <ReadOnlyNote>Only reservations and admins can change client details.</ReadOnlyNote>
            )}
          </form>
          {editable ? (
            <form action={archiveClientAction.bind(null, client.id, !client.archived)} className="mt-4 border-t border-black/5 pt-4">
              <button type="submit" className={buttonQuietClass}>
                {client.archived ? "Restore this client" : "Archive this client"}
              </button>
              <p className="mt-2 text-xs text-ink-soft">Clients are archived, never deleted, so their booking history keeps its name.</p>
            </form>
          ) : null}
        </Card>

        <Card title={`Bookings (${bookings.length})`} className="lg:col-span-2">
          {followups.length > 0 ? (
            <p className="mb-3 text-sm text-ink-soft">
              Follow-up record:{" "}
              {followups.map((f, i) => (
                <span key={f.id}>
                  {i > 0 ? ", " : ""}
                  <Link className="font-semibold text-gold-dark underline" href={`/followups/${f.id}`}>
                    {f.name}
                  </Link>
                </span>
              ))}
            </p>
          ) : null}
          {bookings.length === 0 ? (
            <Empty>No bookings for this client yet.</Empty>
          ) : (
            <ul className="space-y-2">
              {bookings.map((b) => (
                <li key={b.id}>
                  <Link href={`/bookings/${b.ref}`} className="block rounded-lg border border-black/10 px-3 py-2 hover:border-gold-dark">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-gold-dark">{b.ref}</span>
                      <StatusBadge status={b.status} />
                    </div>
                    <p className="text-sm text-ink">
                      {b.service_type ?? "Booking"} · {b.guests} {b.guests === 1 ? "guest" : "guests"}
                    </p>
                    <p className="text-xs text-ink-soft">
                      {b.first_date ? formatDate(b.first_date) : "No dates"}
                      {b.last_date && b.last_date !== b.first_date ? ` → ${formatDate(b.last_date)}` : ""} ·{" "}
                      {formatUsd(b.total_cents)}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
