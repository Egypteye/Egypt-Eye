import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { IntakeForm } from "@/components/IntakeForm";
import { PageHeader } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { todayInCairo } from "@/lib/dates";
import { getCustomerCard, isUuid, listLeadOwners } from "@/lib/queries";
import { canManageFollowups, canSeeCustomers } from "@/lib/roles";

export const metadata: Metadata = { title: "New inquiry" };

export default async function NewLeadPage({ searchParams }: { searchParams: Promise<{ customer?: string }> }) {
  const { supabase, staff } = await requireStaff();
  if (!canManageFollowups(staff.role)) redirect("/desk");
  const { customer } = await searchParams;
  const today = todayInCairo();

  // Coming from a customer's profile: the inquiry joins that profile and nothing about them is typed again.
  const existing = customer && isUuid(customer) ? await getCustomerCard(supabase, customer) : null;
  if (customer && (!existing || existing.archived)) redirect(canSeeCustomers(staff.role) && isUuid(customer) ? `/customers/${customer}` : "/leads");
  const owners = (await listLeadOwners(supabase)).filter((o) => o.active || o.user_id === staff.userId);

  return (
    <>
      <PageHeader title="New inquiry" subtitle="One form: the customer, what they asked for, the next follow-up and, if they are ready, a booking.">
        <Link href="/leads" className="text-sm font-semibold text-gold-dark underline">
          ← Leads
        </Link>
      </PageHeader>
      <IntakeForm today={today} owners={owners} meId={staff.userId} existing={existing} canOpenCustomer={canSeeCustomers(staff.role)} />
    </>
  );
}
