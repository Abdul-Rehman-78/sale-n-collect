import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { clearCollectionFlyerCache, collectionFlyerDocument, collectionFlyerMarkup } from "./flyer-sheet";

describe("MAB consultancy flyer assets", () => {
  it("inlines optimized JPEG assets and stays under 80 KB total on disk", () => {
    const assetDir = path.join(process.cwd(), "public/collections/flyers/mab-consultancy");
    const files = readdirSync(assetDir).sort();
    expect(files).toEqual(["fbr.jpg", "icma.jpg", "ltba.jpg", "mab.jpg", "pipfa.jpg"]);

    const totalBytes = files.reduce((sum, file) => sum + statSync(path.join(assetDir, file)).size, 0);
    expect(totalBytes).toBeLessThan(80_000);

    clearCollectionFlyerCache();
    const { sheet } = collectionFlyerMarkup("mab-consultancy");
    expect(sheet).toContain("data:image/jpeg;base64,");
    expect(sheet).not.toContain('src="mab.jpg"');
    expect(sheet).not.toContain('src="fbr.jpg"');
    expect(sheet).not.toContain('src="ltba.jpg"');
    expect(sheet).not.toContain('src="pipfa.jpg"');
    expect(sheet).not.toContain('src="icma.jpg"');
    expect(sheet).not.toContain(".png");

    const doc = collectionFlyerDocument("mab-consultancy");
    expect(doc).toContain("data:image/jpeg;base64,");
  });
});
