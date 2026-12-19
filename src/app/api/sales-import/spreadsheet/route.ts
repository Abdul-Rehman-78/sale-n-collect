import { importFailureMessage } from "@/lib/purchase-import/import-failure";
import { runSaleInvoiceSpreadsheetImport } from "@/lib/sales-import/run-spreadsheet-import";
import type { SaleSheetProgressEvent } from "@/lib/sales-import/progress";
import { meterRoute } from "@/lib/cpu-meter";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function handlePOST(request: Request) {
  const formData = await request.formData();
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const emit = (event: SaleSheetProgressEvent) => {
        controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };
      try {
        await runSaleInvoiceSpreadsheetImport(formData, emit);
      } catch (error) {
        const message = importFailureMessage(error);
        controller.enqueue(encoder.encode(`${JSON.stringify({ type: "error", message } satisfies SaleSheetProgressEvent)}\n`));
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}

export const POST = meterRoute("api:sales-import/spreadsheet POST", handlePOST);
