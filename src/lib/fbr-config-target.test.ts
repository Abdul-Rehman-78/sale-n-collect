import { describe, expect, it } from "vitest";
import { FBR_ENDPOINTS } from "@/lib/fbr-constants";
import {
  getActiveFbrToken,
  resolveFbrApiEnvironment,
  selectActiveFbrConfig,
  shouldUseLiveFbrApi,
} from "@/lib/fbr-config";
import type { FbrConfig } from "@/types/database";

function cfg(partial: Partial<FbrConfig>): FbrConfig {
  return {
    id: "1",
    tenantId: "t1",
    environment: "sandbox",
    useSimulator: false,
    sandboxToken: "sandbox-tok",
    productionToken: "prod-tok",
    businessActivity: "Manufacturer",
    businessSector: "All Other Sectors",
    assignedScenarios: "SN001",
    statlCheckEnabled: true,
    refDataSyncedAt: null,
    updatedAt: "",
    ...partial,
  };
}

describe("selectActiveFbrConfig", () => {
  it("uses the row that has the production token when an empty sandbox row also exists", () => {
    const picked = selectActiveFbrConfig([
      cfg({ id: "empty", environment: "sandbox", useSimulator: true, productionToken: "" }),
      cfg({ id: "live", environment: "production", useSimulator: false, productionToken: "prod-tok" }),
    ]);
    expect(picked?.id).toBe("live");
  });
});

describe("resolveFbrApiEnvironment", () => {
  it("uses document fiscal env when tenant config is still sandbox", () => {
    expect(resolveFbrApiEnvironment(cfg({ environment: "sandbox" }), "production")).toBe("production");
  });

  it("falls back to tenant production when no override", () => {
    expect(resolveFbrApiEnvironment(cfg({ environment: "production" }))).toBe("production");
  });
});

describe("getActiveFbrToken with fiscal override", () => {
  it("returns production token for production fiscal env even when tenant env is sandbox", async () => {
    const token = await getActiveFbrToken(cfg({ environment: "sandbox" }), "production");
    expect(token).toBe("prod-tok");
  });
});

describe("shouldUseLiveFbrApi", () => {
  it("uses live API for production invoices when a production token exists", () => {
    expect(
      shouldUseLiveFbrApi(cfg({ environment: "sandbox", useSimulator: true }), "production", "prod-tok"),
    ).toBe(true);
  });

  it("respects simulator flag for sandbox invoices", () => {
    expect(shouldUseLiveFbrApi(cfg({ useSimulator: true }), "sandbox", "sandbox-tok")).toBe(false);
    expect(shouldUseLiveFbrApi(cfg({ useSimulator: false }), "sandbox", "sandbox-tok")).toBe(true);
  });
});

describe("FBR production endpoints", () => {
  it("matches PRAL postinvoicedata URL", () => {
    expect(FBR_ENDPOINTS.postProduction).toBe(
      "https://gw.fbr.gov.pk/di_data/v1/di/postinvoicedata"
    );
    expect(FBR_ENDPOINTS.validateProduction).toBe(
      "https://gw.fbr.gov.pk/di_data/v1/di/validateinvoicedata"
    );
  });
});
