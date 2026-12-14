import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { NewLeadForm } from "@/components/NewLeadForm";
import { Card, PageHeader } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { todayInCairo } from "@/lib/dates";
import { canManageFollowups } from "@/lib/roles";

export const metadata: Metadata = { title: "Add to follow-up list" };

export default async function NewLeadPage() {
  const { staff } = await requireStaff();
  if (!canManageFollowups(staff.role)) redirect("/");
  const today = todayInCairo();

  return (
    <>
      <PageHeader title="Add to follow-up list" subtitle="Someone has asked about a trip.">
        <Link href="/followups" className="text-sm font-semibold text-gold-dark underline">
          ← Follow-ups
        </Link>
      </PageHeader>
      <Card>
        <NewLeadForm today={today} />
      </Card>
    </>
  );
}
