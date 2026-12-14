import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { customerSheets, buildXlsx, toCsv } from "@/lib/export";
import { BOOKED_FILTERS } from "@/lib/customers";
import { allCustomers, customerTripsWithMoney } from "@/lib/queries";
import { filterCustomers } from "@/lib/customers";
import { canExportCustomers } from "@/lib/roles";

// Management only. The download holds contact details and prices for many
// people, so it is checked here (a route has no page in front of it) and the
// database still decides what this person may read at all.
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };

export async function GET(request: Request) {
  const session = await getSession();
  if (!session?.user) return new NextResponse("Sign in first.", { status: 401, headers: NO_STORE });
  if (!session.staff || !canExportCustomers(session.staff.role)) {
    return new NextResponse("Only an admin can download the customer list.", { status: 403, headers: NO_STORE });
  }

  const url = new URL(request.url);
  const format = url.searchParams.get("format") === "csv" ? "csv" : "xlsx";
  const booked = url.searchParams.get("booked") ?? "";
  const customers = filterCustomers(await allCustomers(session.supabase), {
    q: url.searchParams.get("q") ?? "",
    stage: url.searchParams.get("stage") ?? "",
    country: url.searchParams.get("country") ?? "",
    source: url.searchParams.get("source") ?? "",
    booked: (BOOKED_FILTERS as readonly string[]).includes(booked) ? booked : "any",
    archived: url.searchParams.get("archived") === "1",
  });
  const trips = await customerTripsWithMoney(session.supabase);
  const sheets = customerSheets(customers, trips);
  const stamp = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(new Date());

  if (format === "csv") {
    return new NextResponse(toCsv(sheets.customers), {
      headers: { ...NO_STORE, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="egypt-eye-customers-${stamp}.csv"` },
    });
  }
  const file = buildXlsx([
    { name: "Customers", rows: sheets.customers },
    { name: "Bookings", rows: sheets.bookings },
  ]);
  return new NextResponse(Buffer.from(file), {
    headers: {
      ...NO_STORE,
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="egypt-eye-customers-${stamp}.xlsx"`,
    },
  });
}
