import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { NewCustomerForm } from "@/components/NewCustomerForm";
import { Card, PageHeader } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { canCreateCustomers } from "@/lib/roles";

export const metadata: Metadata = { title: "Add customer" };

export default async function NewCustomerPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { staff } = await requireStaff();
  if (!canCreateCustomers(staff.role)) redirect("/customers");
  const { next } = await searchParams;

  return (
    <>
      <PageHeader title="Add customer">
        <Link href="/customers" className="text-sm font-semibold text-gold-dark underline">
          ← All customers
        </Link>
      </PageHeader>
      <Card>
        <p className="mb-4 text-sm text-ink-soft">
          Only the name is needed. Everything else can be added as you learn it, by anyone on the team. We&rsquo;ll check
          whether this person is already here (by phone, email or Instagram) before adding them.
        </p>
        <NewCustomerForm next={next === "booking" ? "booking" : undefined} />
      </Card>
    </>
  );
}
