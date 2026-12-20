import { describe, expect, it } from "vitest";
import { receivableIdsToLink, suggestParentGroups } from "@/lib/collections/parent-grouping";

const company = (id: string, partyName: string, taxId = "") => ({
  id,
  partyName,
  partyType: "company" as const,
  taxId,
  parentId: null,
  referenceNo: id,
});

describe("suggestParentGroups", () => {
  it("treats a legal suffix as the same company name", () => {
    const suggestions = suggestParentGroups({
      receivables: [
        company("a", "Siddique Motors (SMC-Pvt) Ltd"),
        company("b", "Siddique Motors"),
      ],
      parents: [],
    });
    expect(suggestions).toHaveLength(1);
    expect(suggestions[0]).toMatchObject({ mode: "create", entityType: "company", name: "Siddique Motors (SMC-Pvt) Ltd" });
    expect(suggestions[0]?.members.map((member) => member.id).sort()).toEqual(["a", "b"]);
    expect(suggestions[0]?.members.every((member) => member.checked)).toBe(true);
  });

  it("groups different names that share an NTN and keeps different NTNs apart", () => {
    const same = suggestParentGroups({
      receivables: [
        company("a", "Jadeed X", "1234567"),
        company("b", "Completely Different", "1234567-8"),
      ],
      parents: [],
    });
    expect(same).toHaveLength(1);
    expect(same[0]?.members.every((member) => member.checked)).toBe(true);

    const split = suggestParentGroups({
      receivables: [
        company("a", "Noor Solutions", "1111111"),
        company("b", "Noor Solutions (Pvt) Ltd", "2222222"),
      ],
      parents: [],
    });
    expect(split).toHaveLength(0);
  });

  it("does not group a single shared given name, and does group a repeated full name", () => {
    expect(suggestParentGroups({
      receivables: [
        { id: "a", partyName: "Ahmed Khan", partyType: "individual", taxId: "", parentId: null, referenceNo: "a" },
        { id: "b", partyName: "Ahmed Raza", partyType: "individual", taxId: "", parentId: null, referenceNo: "b" },
      ],
      parents: [],
    })).toHaveLength(0);

    const family = suggestParentGroups({
      receivables: [
        { id: "a", partyName: "Ahmed Khan", partyType: "individual", taxId: "", parentId: null, referenceNo: "a" },
        { id: "b", partyName: "Ahmed Khan", partyType: "employee", taxId: "", parentId: null, referenceNo: "b" },
      ],
      parents: [],
    });
    expect(family).toHaveLength(1);
    expect(family[0]).toMatchObject({ entityType: "family", mode: "create" });
  });

  it("keeps a company with its legal-suffix form and leaves a different company alone", () => {
    const suggestions = suggestParentGroups({
      receivables: [
        company("a", "Amekit Sales and Collect"),
        company("b", "Amekit Sales and Collect (Pvt) Ltd"),
        company("c", "Al-Noor Electronics"),
        company("d", "Noor Solutions"),
      ],
      parents: [],
    });
    expect(suggestions).toHaveLength(1);
    expect(suggestions[0]?.members.map((member) => member.id).sort()).toEqual(["a", "b"]);
  });

  it("adds a matching unlinked company to an existing parent and ignores rows that already have one", () => {
    const suggestions = suggestParentGroups({
      receivables: [
        company("a", "Siddique Motors (Pvt) Ltd"),
        { ...company("b", "Siddique Motors"), parentId: "parent-1" },
      ],
      parents: [{ id: "parent-1", name: "Siddique Motors", entityType: "company", memberTaxIds: [] }],
    });
    expect(suggestions).toHaveLength(1);
    expect(suggestions[0]).toMatchObject({ mode: "existing", parentId: "parent-1", name: "Siddique Motors" });
    expect(suggestions[0]?.members.map((member) => member.id)).toEqual(["a"]);
  });

  it("lets a blank tax id join a name match and refuses to bridge two tax ids", () => {
    const joined = suggestParentGroups({
      receivables: [
        company("a", "Alpha Steel", "3333333"),
        company("b", "Alpha Steel (Pvt) Ltd", ""),
      ],
      parents: [],
    });
    expect(joined[0]?.members.map((member) => member.id).sort()).toEqual(["a", "b"]);

    const bridged = suggestParentGroups({
      receivables: [
        company("a", "Alpha Steel", "3333333"),
        company("b", "Alpha Steel Works", ""),
        company("c", "Alpha Steel", "4444444"),
      ],
      parents: [],
    });
    const memberIds = bridged.flatMap((group) => group.members.map((member) => member.id));
    expect(new Set(memberIds).size).toBe(memberIds.length);
    expect(bridged.every((group) => {
      const ids = group.members.map((member) => member.id);
      return !(ids.includes("a") && ids.includes("c"));
    })).toBe(true);
  });
});

describe("receivableIdsToLink", () => {
  it("keeps only checked receivables that are still unlinked", () => {
    expect(receivableIdsToLink(["a", "b", "missing"], [
      { id: "a", parentId: null },
      { id: "b", parentId: "parent-1" },
      { id: "c", parentId: null },
      { id: "d", parentId: null, deletedAt: "2026-10-01" },
    ])).toEqual(["a"]);
  });
});
