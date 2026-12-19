import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  lookups: vi.fn(),
  fbr: vi.fn(),
  templates: vi.fn(),
}));

vi.mock("@/actions/document-editor-open", () => ({ loadDocumentEditorLookups: mocks.lookups }));
vi.mock("@/actions/fbr", () => ({ getFbrEditorData: mocks.fbr }));
vi.mock("@/actions/print-formats", () => ({ getPrintTemplatePickerData: mocks.templates }));

import { loadSaleInvoiceEditorData } from "./document-editor-fiscal";

describe("sale invoice editor loading", () => {
  it("starts independent lookup groups together without triggering an FBR sync", async () => {
    let release!: () => void;
    const wait = new Promise<void>((resolve) => { release = resolve; });
    mocks.lookups.mockImplementation(async () => { await wait; return { items: [], parties: [], locations: [] }; });
    mocks.fbr.mockResolvedValue({ isSandbox: false });
    mocks.templates.mockResolvedValue({ templates: [], defaultTemplateId: null, selectedTemplateId: null });
    const result = loadSaleInvoiceEditorData("invoice-id");
    expect(mocks.lookups).toHaveBeenCalledOnce();
    expect(mocks.fbr).toHaveBeenCalledWith({ syncIfMissing: false });
    expect(mocks.templates).toHaveBeenCalledWith("invoice-id");
    release();
    await expect(result).resolves.toMatchObject({ lookups: { items: [] }, fiscal: { fbrEditorData: { isSandbox: false } } });
  });

  it("propagates missing FBR data so the editor can offer retry", async () => {
    mocks.lookups.mockResolvedValue({ items: [], parties: [], locations: [] });
    mocks.fbr.mockRejectedValueOnce(new Error("FBR reference data unavailable"));
    await expect(loadSaleInvoiceEditorData("invoice-id")).rejects.toThrow("FBR reference data unavailable");
  });
});
