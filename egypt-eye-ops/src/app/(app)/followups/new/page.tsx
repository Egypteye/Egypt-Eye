import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LeadFields } from "@/components/LeadFields";
import { NextDateFields } from "@/components/NextDateFields";
import { Card, Flash, PageHeader, buttonClass } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { todayInCairo } from "@/lib/dates";
import { canManageFollowups } from "@/lib/roles";
import { createLeadAction } from "../actions";

export const metadata: Metadata = { title: "Add to follow-up list" };

export default async function NewLeadPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { staff } = await requireStaff();
  if (!canManageFollowups(staff.role)) redirect("/");
  const { error } = await searchParams;
  const today = todayInCairo();

  return (
    <>
      <PageHeader title="Add to follow-up list" subtitle="Someone has asked about a trip.">
        <Link href="/followups" className="text-sm font-semibold text-gold-dark underline">
          ← Follow-ups
        </Link>
      </PageHeader>
      <Flash error={error} />
      <Card>
        <form action={createLeadAction} className="space-y-4">
          <LeadFields today={today} />
          <div className="border-t border-black/5 pt-4">
            <NextDateFields today={today} />
          </div>
          <button type="submit" className={buttonClass}>
            Add to the list
          </button>
        </form>
      </Card>
    </>
  );
}
