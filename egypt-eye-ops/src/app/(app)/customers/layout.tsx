import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { canSeeCustomers } from "@/lib/roles";

// A Photo Editor has no access to customer profiles (the database returns
// nothing to them anyway); send them back to Home rather than show an empty page.
export default async function CustomersLayout({ children }: { children: React.ReactNode }) {
  const { staff } = await requireStaff();
  if (!canSeeCustomers(staff.role)) redirect("/home");
  return children;
}
