import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ClientFields } from "@/components/ClientFields";
import { Card, Flash, PageHeader, buttonClass } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { canEditClients } from "@/lib/roles";
import { createClientAction } from "../actions";

export const metadata: Metadata = { title: "Add client" };

export default async function NewClientPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const { staff } = await requireStaff();
  if (!canEditClients(staff.role)) redirect("/clients");
  const { next, error } = await searchParams;

  return (
    <>
      <PageHeader title="Add client">
        <Link href="/clients" className="text-sm font-semibold text-gold-dark underline">
          ← All clients
        </Link>
      </PageHeader>
      <Flash error={error} />
      <Card>
        <p className="mb-4 text-sm text-ink-soft">
          Search the client list first, so the same person isn&rsquo;t added twice. Only the name is required; the
          rest can be filled in as you learn it.
        </p>
        <form action={createClientAction} className="space-y-4">
          <input type="hidden" name="returnTo" value={`/clients/new${next ? `?next=${encodeURIComponent(next)}` : ""}`} />
          {next === "booking" ? <input type="hidden" name="next" value="booking" /> : null}
          <ClientFields />
          <button type="submit" className={buttonClass}>
            {next === "booking" ? "Add client and continue to the booking" : "Add client"}
          </button>
        </form>
      </Card>
    </>
  );
}
