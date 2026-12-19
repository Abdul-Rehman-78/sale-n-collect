import { describe, expect, it } from "vitest";
import { mergeUsedServices } from "./used-services";

describe("mergeUsedServices", () => {
  it("puts the most used service first and counts case and spacing variants together", () => {
    const used = ["Audit", "Tax Return", "tax  return", "TAX RETURN", "Audit", "Bookkeeping"];
    expect(mergeUsedServices([], used)).toEqual(["Tax Return", "Audit", "Bookkeeping"]);
  });

  it("breaks ties by saved order, then newest first, and ranks used above unused", () => {
    expect(mergeUsedServices([], ["Newest", "Older"])).toEqual(["Newest", "Older"]);
    expect(mergeUsedServices(["Saved B", "Saved A"], [])).toEqual(["Saved B", "Saved A"]);
    expect(mergeUsedServices(["Saved B"], ["Newest"])).toEqual(["Newest", "Saved B"]); // used beats unused
  });

  it("keeps a saved but unused service after the ones that are used", () => {
    expect(mergeUsedServices(["Never used"], ["Used once"])).toEqual(["Used once", "Never used"]);
    expect(mergeUsedServices(["Saved"], ["Saved", "Saved", "Other"])).toEqual(["Saved", "Other"]);
  });

  it("skips blanks and text too long to be a service name", () => {
    expect(mergeUsedServices([], ["", "   ", "x".repeat(201), "Bookkeeping"])).toEqual(["Bookkeeping"]);
  });

  it("caps the list", () => {
    expect(mergeUsedServices([], Array.from({ length: 800 }, (_, i) => `S${i}`))).toHaveLength(500);
    expect(mergeUsedServices([], ["a", "b", "c"], 2)).toEqual(["a", "b"]);
  });
});
