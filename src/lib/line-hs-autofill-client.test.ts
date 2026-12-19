import { beforeEach, describe, expect, it, vi } from "vitest";

const lookup = vi.hoisted(() => vi.fn(async (name: string) => ({ hsCode: name === "bolt" ? "7318.1500" : "8414.5110" })));
const batchLookup = vi.hoisted(() => vi.fn(async (names: string[]) => names.map((name) => ({ hsCode: name === "bolt" ? "7318.1500" : "8414.5110" }))));
vi.mock("@/actions/fbr-hs-lookup", () => ({ lookupHsCodeForItemName: lookup, lookupHsCodesForItemNames: batchLookup }));

import { createLineHsAutofill } from "./line-hs-autofill-client";

type Line = { description: string; hsCode: string };

describe("line HS autofill", () => {
  let lines: Record<string, Line>;
  const hsManual = { current: new Set<string>() };

  beforeEach(() => {
    lookup.mockClear();
    batchLookup.mockClear();
    lines = { a: { description: "ceiling fan", hsCode: "8414.9999" } };
    hsManual.current = new Set();
  });

  function autofill() {
    return createLineHsAutofill<Line>({
      getLine: (id) => lines[id],
      updateLine: (id, patch) => {
        lines[id] = { ...lines[id], ...patch };
      },
      hsManual,
      getAllClientIds: () => Object.keys(lines),
    });
  }

  it("keeps a catalog HS when the item name has not changed", async () => {
    await autofill().reconcileAll();
    expect(lines.a.hsCode).toBe("8414.9999");
    expect(lookup).not.toHaveBeenCalled();
    expect(batchLookup).not.toHaveBeenCalled();
  });

  it("fills an empty HS and replaces one after the name drifts", async () => {
    lines.a.hsCode = "";
    const hs = autofill();
    await hs.reconcile("a");
    expect(lines.a.hsCode).toBe("8414.5110");

    lines.a.description = "bolt";
    hs.noteDescriptionChange("a");
    await hs.reconcile("a");
    expect(lines.a.hsCode).toBe("7318.1500");
  });

  it("leaves a manual HS in place after the name changes", async () => {
    const hs = autofill();
    hs.markManual("a");
    lines.a.description = "bolt";
    hs.noteDescriptionChange("a");
    await hs.reconcile("a");
    expect(lines.a.hsCode).toBe("8414.9999");
    expect(lookup).not.toHaveBeenCalled();
  });

  it("ignores a lookup that finishes after lookups are cancelled", async () => {
    lines.a.hsCode = "";
    let release: () => void = () => undefined;
    lookup.mockImplementationOnce(
      () => new Promise((resolve) => {
        release = () => resolve({ hsCode: "8414.5110" });
      }),
    );
    const hs = autofill();
    const pending = hs.reconcile("a");
    hs.cancelAll();
    release();
    await pending;
    expect(lines.a.hsCode).toBe("");
  });

  it("batches and deduplicates outstanding lookups without changing manual codes", async () => {
    lines = { a: { description: "bolt", hsCode: "" }, b: { description: "bolt", hsCode: "" }, c: { description: "fan", hsCode: "" }, d: { description: "fan", hsCode: "custom" } };
    const hs = autofill();
    hs.markManual("d");
    await hs.reconcileAll();
    expect(batchLookup).toHaveBeenCalledOnce();
    expect(batchLookup).toHaveBeenCalledWith(["bolt", "fan"]);
    expect(lines).toEqual({ a: { description: "bolt", hsCode: "7318.1500" }, b: { description: "bolt", hsCode: "7318.1500" }, c: { description: "fan", hsCode: "8414.5110" }, d: { description: "fan", hsCode: "custom" } });
  });

  it("does not overwrite a manual edit or a changed description during a batch", async () => {
    lines = { a: { description: "bolt", hsCode: "" }, b: { description: "fan", hsCode: "" } };
    let release: (rows: { hsCode: string }[]) => void = () => undefined;
    batchLookup.mockImplementationOnce(() => new Promise((resolve) => { release = resolve; }));
    const hs = autofill();
    const pending = hs.reconcileAll();
    hs.markManual("a");
    lines.a.hsCode = "manual";
    lines.b.description = "changed fan";
    release([{ hsCode: "7318.1500" }, { hsCode: "8414.5110" }]);
    await pending;
    expect(lines.a.hsCode).toBe("manual");
    expect(lines.b.hsCode).toBe("");
  });
});
