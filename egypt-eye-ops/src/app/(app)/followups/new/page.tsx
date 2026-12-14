import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { IntakeForm } from "@/components/IntakeForm";
import { PageHeader } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { todayInCairo } from "@/lib/dates";
import { getClient, isUuid, listLeadOwners } from "@/lib/queries";
import { canManageFollowups } from "@/lib/roles";

export const metadata: Metadata = { title: "New inquiry" };

export default async function NewLeadPage({ searchParams }: { searchParams: Promise<{ customer?: string }> }) {
  const { supabase, staff } = await requireStaff();
  if (!canManageFollowups(staff.role)) redirect("/");
  const { customer } = await searchParams;
  const today = todayInCairo();

  // Coming from a customer's profile: the inquiry joins that profile and nothing about them is typed again.
  const existing = customer && isUuid(customer) ? await getClient(supabase, customer) : null;
  if (customer && (!existing || existing.archived)) redirect(`/customers/${isUuid(customer) ? customer : ""}`);
  const owners = (await listLeadOwners(supabase)).filter((o) => o.active || o.user_id === staff.userId);

  return (
    <>
      <PageHeader title="New inquiry" subtitle="One form: the customer, what they asked for, the next follow-up and, if they are ready, a booking.">
        <Link href="/followups" className="text-sm font-semibold text-gold-dark underline">
          ← Follow-ups
        </Link>
      </PageHeader>
      <IntakeForm today={today} owners={owners} meId={staff.userId} existing={existing} />
    </>
  );
}
