import { describe, expect, it } from "vitest";
import { EMPTY_DOCUMENT_CAPS } from "@/lib/permissions/document-caps";
import { initialInvoiceMode, invoiceActions, invoiceMutationError, documentMutationError } from "@/lib/sale-invoice-workflow";

const caps = Object.fromEntries(Object.keys(EMPTY_DOCUMENT_CAPS).map((key) => [key, true])) as typeof EMPTY_DOCUMENT_CAPS;
const posted = { status: "posted", fbrStatus: "draft", cancelled: false };

describe("sale invoice workflow", () => {
  it("opens editable drafts in the editor and posted invoices as records", () => {
    expect(initialInvoiceMode(null, caps)).toBe("edit");
    expect(initialInvoiceMode({ ...posted, status: "draft" }, caps)).toBe("edit");
    for (const fbrStatus of ["draft", "failed", "provisional", "pending", "fiscalized"]) {
      expect(initialInvoiceMode({ ...posted, fbrStatus }, caps)).toBe("view");
    }
    expect(initialInvoiceMode({ ...posted, status: "draft" }, EMPTY_DOCUMENT_CAPS)).toBe("view");
  });

  it("offers submission or recovery only for eligible posted invoices", () => {
    expect(invoiceActions(posted, caps)).toMatchObject({ edit: true, send: true, retry: false, cancel: true });
    expect(invoiceActions({ ...posted, fbrStatus: "failed" }, caps)).toMatchObject({ send: false, retry: true });
    expect(invoiceActions({ ...posted, fbrStatus: "provisional" }, caps).retry).toBe(true);
    for (const doc of [{ ...posted, fbrStatus: "pending" }, { ...posted, fbrStatus: "fiscalized" }, { ...posted, cancelled: true }]) {
      expect(invoiceActions(doc, caps)).toMatchObject({ edit: false, send: false, retry: false, cancel: false });
    }
    expect(invoiceActions(posted, EMPTY_DOCUMENT_CAPS)).toMatchObject({ edit: false, send: false, retry: false, cancel: false, print: false });
  });

  it("rejects locked edits and cancellations before data is replaced", () => {
    expect(invoiceMutationError({ ...posted, fbrStatus: "fiscalized" }, "cancel")).toMatch(/fiscalized/i);
    expect(invoiceMutationError({ ...posted, cancelled: true }, "draft")).toMatch(/cancelled/i);
    expect(invoiceMutationError({ ...posted, fbrStatus: "pending" }, "update")).toMatch(/pending/i);
    expect(invoiceMutationError({ ...posted, status: "draft" }, "update")).toMatch(/posted/i);
    expect(invoiceMutationError(posted, "draft")).toMatch(/posted/i);
    expect(invoiceMutationError(posted, "update")).toBeNull();
    expect(documentMutationError(posted, "post")).toMatch(/already posted/i);
    expect(documentMutationError(posted, "draft")).toMatch(/already posted/i);
    expect(documentMutationError(posted, "update")).toBeNull();
  });
});
