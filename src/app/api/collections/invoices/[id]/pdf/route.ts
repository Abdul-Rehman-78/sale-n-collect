import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { loadCollectionInvoicePdf } from "@/lib/collections/pdf";
import { loadCollectionInvoicePrintData } from "@/lib/collections/print-data";
import { meterRoute } from "@/lib/cpu-meter";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Chromium-rendered PDF of a collections invoice. Download by default, `?inline=1` opens it in the browser. */
async function handleGET(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const printData = await loadCollectionInvoicePrintData(id);
  if (!printData) {
    return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
  }

  const pdf = await loadCollectionInvoicePdf(id, printData.invoiceNo, printData.partyName, { printData });
  if (!pdf) {
    return NextResponse.json({ error: "Could not render the PDF" }, { status: 500 });
  }

  const inline = new URL(req.url).searchParams.get("inline") === "1";
  return new NextResponse(new Uint8Array(pdf.content), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${pdf.filename}"`,
      "Cache-Control": "no-store",
    },
  });
}

export const GET = meterRoute("api:collections/invoices/[id]/pdf GET", handleGET);
