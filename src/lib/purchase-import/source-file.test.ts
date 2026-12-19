import { describe, expect, it } from "vitest";
import {
  isPurchaseImportImageMime,
  mimeFromFileName,
  resolvePurchaseImportMimeType,
} from "@/lib/purchase-import/source-file";

describe("purchase import source file types", () => {
  it("accepts PDF and common images by mime or extension", () => {
    expect(resolvePurchaseImportMimeType({ name: "bill.pdf", type: "" } as File)).toBe(
      "application/pdf",
    );
    expect(resolvePurchaseImportMimeType({ name: "scan.JPG", type: "" } as File)).toBe(
      "image/jpeg",
    );
    expect(isPurchaseImportImageMime("image/png")).toBe(true);
    expect(mimeFromFileName("photo.webp")).toBe("image/webp");
  });
});
