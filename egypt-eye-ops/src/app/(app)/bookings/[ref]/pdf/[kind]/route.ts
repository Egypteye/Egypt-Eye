import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { renderCustomerPdf, renderSheetPdf } from "@/lib/itinerary-pdf";
import { customerModel, isPdfKind, pdfFileName, sheetModel } from "@/lib/pdf-content";
import { getBookingByRef, isUuid } from "@/lib/queries";
import { itemsForBooking, listSuppliersSafe } from "@/lib/itinerary-queries";
import { canMakeCustomerItinerary, canMakeOperationsSheet } from "@/lib/roles";

// A booking's two PDFs. A route has no page in front of it, so each request is
// checked here (signed in, on the team, the right role for this document), and
// both documents are built from the signed-in person's OWN database session:
//   * "customer": the itinerary a guest may see. Its only source is the database
//     function ee_customer_itinerary, which checks the role itself and returns
//     no price, cost, note, supplier or staff name.
//   * "internal": the Operations sheet, staff only, still with no money.
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
const text = (body: string, status: number) => new NextResponse(body, { status, headers: { ...NO_STORE, "Content-Type": "text/plain; charset=utf-8" } });

export async function GET(_request: Request, { params }: { params: Promise<{ ref: string; kind: string }> }) {
  const session = await getSession();
  if (!session?.user) return text("Sign in first.", 401);
  if (!session.staff) return text("This account is not on the team.", 403);
  const role = session.staff.role;

  const { ref, kind } = await params;
  if (!isPdfKind(kind)) return text("There is no such document.", 404);
  if (kind === "customer" ? !canMakeCustomerItinerary(role) : !canMakeOperationsSheet(role)) {
    return text(kind === "customer" ? "Only reservations, operations or an admin can prepare a customer itinerary." : "This sheet is for the booking team.", 403);
  }

  const found = await getBookingByRef(session.supabase, decodeURIComponent(ref)).catch(() => null);
  if (!found) return text("That booking was not found.", 404);
  const { booking, client, days } = found;

  let body: Buffer;
  if (kind === "customer") {
    if (!isUuid(booking.id)) return text("That booking was not found.", 404);
    const { data, error } = await session.supabase.rpc("ee_customer_itinerary", { p_booking: booking.id });
    if (error) return text(error.message, booking.status === "cancelled" ? 409 : 400);
    const model = customerModel(data);
    if (!model) return text("The itinerary could not be prepared.", 500);
    body = await renderCustomerPdf(model);
  } else {
    const [items, suppliers] = await Promise.all([itemsForBooking(session.supabase, booking.id).catch(() => []), listSuppliersSafe(session.supabase)]);
    body = await renderSheetPdf(sheetModel({ booking, client, days, items, suppliers }));
  }

  return new NextResponse(new Uint8Array(body), {
    headers: {
      ...NO_STORE,
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${pdfFileName(booking.ref, kind)}"`,
    },
  });
}
