import { describe, expect, it } from "vitest";
import { FBR_DI_SANDBOX_BUYER_NAME } from "@/lib/fbr-sandbox-buyers";
import { partyPhoneLengthIssue } from "@/lib/phone-pk";
import {
  buildCollectionPartyIndex,
  computePartyEnrichment,
  computeReceivablePatchFromPartyUpdate,
  matchCollectionParty,
  normalizeCollectionPhoneForParty,
  planBatchCollectionParties,
  splitCollectionTaxId,
  type ExistingSyncParty,
} from "@/lib/collections/party-sync-rules";

function customer(
  partial: Partial<ExistingSyncParty> & Pick<ExistingSyncParty, "id" | "name">,
): ExistingSyncParty {
  return {
    kind: "customer",
    ntn: "",
    cnic: "",
    phone: "",
    email: "",
    registrationType: "Unregistered",
    ...partial,
  };
}

describe("splitCollectionTaxId", () => {
  it("maps a 13-digit CNIC to formatted cnic and Unregistered", () => {
    expect(splitCollectionTaxId("3520217618822")).toEqual({
      ntn: "",
      cnic: "35202-1761882-2",
      registrationType: "Unregistered",
    });
    expect(splitCollectionTaxId("35202-7022964-7")).toEqual({
      ntn: "",
      cnic: "35202-7022964-7",
      registrationType: "Unregistered",
    });
  });

  it("maps a 7-digit or 8-digit NTN to normalized 7-digit ntn and Registered", () => {
    expect(splitCollectionTaxId("6585578")).toEqual({
      ntn: "6585578",
      cnic: "",
      registrationType: "Registered",
    });
    expect(splitCollectionTaxId("1234567-8")).toEqual({
      ntn: "1234567",
      cnic: "",
      registrationType: "Registered",
    });
  });

  it("returns blank fields and Unregistered when empty or invalid", () => {
    expect(splitCollectionTaxId("")).toEqual({
      ntn: "",
      cnic: "",
      registrationType: "Unregistered",
    });
    expect(splitCollectionTaxId("12345")).toEqual({
      ntn: "",
      cnic: "",
      registrationType: "Unregistered",
    });
  });
});

describe("normalizeCollectionPhoneForParty", () => {
  it("normalizes Pakistan and international numbers so every result passes partyPhoneLengthIssue", () => {
    const samples = [
      ["03004278297", "+923004278297"],
      ["923224010856", "+923224010856"],
      ["+923218801215", "+923218801215"],
      ["966532930539", "+966532930539"],
      ["+966541567091", "+966541567091"],
      ["447538188145", "+447538188145"],
      ["97455890307", "+97455890307"],
      ["16477862636", "+16477862636"],
      ["021-34567890", "02134567890"],
      ["0561234567", "+966561234567"],
      ["00971 50 123 4567", "+971501234567"],
      ["+1 (236) 881-2555", "+12368812555"],
      ["+44 (0) 7911 123456", "+447911123456"],
    ] as const;

    for (const [raw, expected] of samples) {
      const normalized = normalizeCollectionPhoneForParty(raw);
      expect(normalized).toBe(expected);
      expect(partyPhoneLengthIssue(normalized)).toBeNull();
    }
  });

  it("drops unusable phone values rather than storing invalid ones", () => {
    expect(normalizeCollectionPhoneForParty("")).toBe("");
    expect(normalizeCollectionPhoneForParty("9230012345")).toBe("");
    expect(normalizeCollectionPhoneForParty("not-a-phone")).toBe("");
  });
});

describe("matchCollectionParty", () => {
  it("keeps distinct individuals who share a name but have different CNICs separate", () => {
    const existing = [
      customer({ id: "p1", name: "Ishtiaq Ali", cnic: "35202-2274033-7", phone: "+923087229737" }),
    ];
    const index = buildCollectionPartyIndex(existing);

    expect(
      matchCollectionParty({ partyName: "Ishtiaq Ali", taxId: "35202-2274033-7" }, index)?.id,
    ).toBe("p1");
    expect(
      matchCollectionParty({ partyName: "Ishtiaq Ali", taxId: "35202-0775413-9" }, index),
    ).toBeNull();
  });

  it("keeps distinct named family members with the same CNIC separate", () => {
    const existing = [
      customer({ id: "p1", name: "Muhammad Zubair Tariq", cnic: "35201-1973839-6" }),
    ];
    const index = buildCollectionPartyIndex(existing);

    expect(
      matchCollectionParty(
        { partyName: "Fatima Salam W/O Zubair Tariq", taxId: "35201-1973839-6" },
        index,
      ),
    ).toBeNull();
  });

  it("collapses duplicate blank-taxId entries with the same name and phone", () => {
    const existing = [
      customer({ id: "p1", name: "Rehan Tariq", phone: "+923094226151" }),
    ];
    const index = buildCollectionPartyIndex(existing);

    expect(
      matchCollectionParty({ partyName: "  rehan   tariq ", contactPhone: "03094226151" }, index)?.id,
    ).toBe("p1");
  });

  it("skips FBR sandbox buyer fixture names", () => {
    const existing = [customer({ id: "sb", name: FBR_DI_SANDBOX_BUYER_NAME, ntn: "2046004" })];
    const index = buildCollectionPartyIndex(existing);
    expect(
      matchCollectionParty({ partyName: FBR_DI_SANDBOX_BUYER_NAME, taxId: "2046004" }, index),
    ).toBeNull();
    expect(
      matchCollectionParty({ partyName: "FBR Sandbox Unregistered Buyer" }, index),
    ).toBeNull();
  });
});

describe("computePartyEnrichment", () => {
  it("only fills missing fields and never overwrites existing master data", () => {
    const party = customer({
      id: "p1",
      name: "Hamza Umar",
      phone: "+923001112223",
      email: "",
      ntn: "",
      cnic: "",
    });
    expect(
      computePartyEnrichment(party, {
        partyName: "Hamza Umar",
        contactPhone: "03219998887",
        contactEmail: "hamza@example.com",
        taxId: "35202-7022964-7",
      }),
    ).toEqual({
      email: "hamza@example.com",
      cnic: "35202-7022964-7",
    });
  });
});

describe("planBatchCollectionParties", () => {
  it("deduplicates repeated new clients within the same import batch", () => {
    let seq = 0;
    const plan = planBatchCollectionParties(
      [
        { partyName: "Alpha Traders", taxId: "6585578", contactPhone: "03001234567" },
        { partyName: "Alpha Traders", taxId: "6585578", contactEmail: "accounts@alpha.pk" },
        { partyName: "Ishtiaq Ali", taxId: "35202-2274033-7", contactPhone: "923087229737" },
        { partyName: "Ishtiaq Ali", taxId: "35202-0775413-9", contactPhone: "923214514190" },
        { partyName: FBR_DI_SANDBOX_BUYER_NAME, taxId: "2046004" },
      ],
      [],
      "tenant-1",
      () => `new-${++seq}`,
    );

    expect(plan.partyIds).toEqual(["new-1", "new-1", "new-2", "new-3", null]);
    expect(plan.newParties).toHaveLength(3);
    expect(plan.enrichUpdates).toEqual([]);
    expect(plan.newParties[0]?.ntn).toBe("6585578");
    expect(plan.newParties[0]?.email).toBe("accounts@alpha.pk");
    expect(plan.newParties[0]?.registrationType).toBe("Registered");
    expect(plan.newParties[1]?.cnic).toBe("35202-2274033-7");
    expect(plan.newParties[1]?.registrationType).toBe("Unregistered");
  });
});

describe("computeReceivablePatchFromPartyUpdate", () => {
  it("returns null when only FBR-specific fields change", () => {
    expect(
      computeReceivablePatchFromPartyUpdate(
        { id: "p1", name: "Acme", phone: "+923001234567", email: "a@b.com", ntn: "1234567", cnic: "" },
        { id: "p1", name: "Acme", phone: "+923001234567", email: "a@b.com", ntn: "1234567", cnic: "" },
      ),
    ).toBeNull();
  });

  it("returns only changed name, phone, email, and primary taxId", () => {
    expect(
      computeReceivablePatchFromPartyUpdate(
        { id: "p1", name: "Acme", phone: "+923001234567", email: "", ntn: "", cnic: "" },
        { id: "p1", name: "Acme Corp", phone: "03009998887", email: "billing@acme.pk", ntn: "", cnic: "3520212345671" },
      ),
    ).toEqual({
      partyName: "Acme Corp",
      contactPhone: "+923009998887",
      contactEmail: "billing@acme.pk",
      taxId: "35202-1234567-1",
    });
  });
});
