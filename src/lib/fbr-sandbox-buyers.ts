import { FBR_SCENARIOS, type FbrScenarioId, getScenarioFixture } from "@/lib/fbr-scenarios";

/** Canonical PRAL sandbox buyers — aligned with successful JDX SNR snapshot audit trails. */
export type FbrSandboxBuyerKey = "registered" | "unregistered" | "unregistered_with_cnic";

export type FbrSandboxBuyerProfile = {
  key: FbrSandboxBuyerKey;
  /** Stable display name; used to find or upsert the Party row per tenant. */
  name: string;
  ntn: string;
  strn: string;
  cnic: string;
  phone: string;
  address: string;
  province: string;
  registrationType: "Registered" | "Unregistered";
};

/** PRAL DI sandbox sample buyer name (SN001, SN005, etc.). */
export const FBR_DI_SANDBOX_BUYER_NAME = "FERTILIZER MANUFAC IRS NEW";

export const FBR_SANDBOX_BUYERS: Record<FbrSandboxBuyerKey, FbrSandboxBuyerProfile> = {
  registered: {
    key: "registered",
    name: FBR_DI_SANDBOX_BUYER_NAME,
    /** DI SN001 / SN006 — 7-digit NTN. */
    ntn: "2046004",
    strn: "3277876123456",
    cnic: "",
    phone: "021-11111111",
    address: "Karachi",
    province: "Sindh",
    registrationType: "Registered",
  },
  unregistered: {
    key: "unregistered",
    name: "FBR Sandbox Unregistered Buyer",
    ntn: "",
    strn: "",
    cnic: "",
    phone: "0300-1234567",
    address: "Shop 4, Saddar Bazaar, Karachi",
    province: "Sindh",
    registrationType: "Unregistered",
  },
  unregistered_with_cnic: {
    key: "unregistered_with_cnic",
    name: FBR_DI_SANDBOX_BUYER_NAME,
    ntn: "",
    strn: "",
    cnic: "1000000000000",
    phone: "021-11111111",
    address: "Karachi",
    province: "Sindh",
    registrationType: "Unregistered",
  },
};

export function scenarioBuyerKey(scenarioId: string): FbrSandboxBuyerKey {
  const fixture = getScenarioFixture(scenarioId);
  if (fixture?.buyerKey) return fixture.buyerKey;
  if (scenarioId === "SN002") return "unregistered";
  return fixture?.buyerRegistration === "Unregistered" ? "unregistered_with_cnic" : "registered";
}

export function getScenarioBuyerProfile(scenarioId: string): FbrSandboxBuyerProfile {
  return FBR_SANDBOX_BUYERS[scenarioBuyerKey(scenarioId)];
}

export function isFbrSandboxBuyerName(name: string) {
  const trimmed = name.trim();
  return trimmed.startsWith("FBR Sandbox ") || trimmed === FBR_DI_SANDBOX_BUYER_NAME;
}

export function scenarioIdsForBuyerKey(key: FbrSandboxBuyerKey): FbrScenarioId[] {
  return FBR_SCENARIOS.filter((s) => scenarioBuyerKey(s.id) === key).map((s) => s.id);
}
