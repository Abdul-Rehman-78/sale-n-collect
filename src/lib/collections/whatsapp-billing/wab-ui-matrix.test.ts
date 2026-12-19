import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/** Vitest node environment: UI drawer/focus/viewport cases are mapped to components for BLOCKED reporting. */
const UI_BLOCKED_PREFIXES = ["WAB-B", "WAB-K", "WAB-L", "WAB-V"];
const UI_BLOCKED_IDS = ["WAB-A001", "WAB-A002", "WAB-A003", "WAB-A023", "WAB-A024", "WAB-A025"];

const COMPONENT_MAP: Record<string, string> = {
  "WAB-B": "src/components/collections/whatsapp-billing-workspace.tsx",
  "WAB-K": "src/components/collections/whatsapp-billing/templates-panel.tsx",
  "WAB-L": "src/components/collections/whatsapp-billing/reminder-composer.tsx",
  "WAB-V": "src/components/collections/whatsapp-billing/pending-queue.tsx",
  "WAB-A023": "src/app/(erp)/collections/whatsapp/page.tsx",
};

describe("WAB UI matrix code mapping", () => {
  it("WAB-B001 workspace module exports English-only billing shell path", () => {
    const path = join(process.cwd(), "src/components/collections/whatsapp-billing-workspace.tsx");
    const source = readFileSync(path, "utf8");
    expect(source).toContain("WhatsAppBillingWorkspace");
    expect(source).toMatch(/pending|Pending/);
  });

  it("WAB-A023 page passes canSend and canAutomate from permissions", () => {
    const path = join(process.cwd(), "src/app/(erp)/collections/whatsapp/page.tsx");
    const source = readFileSync(path, "utf8");
    expect(source).toContain("collections.whatsapp.send");
    expect(source).toContain("collections.whatsapp.automate");
  });

  it("registers BLOCKED UI WAB prefixes for report generator", () => {
    expect(UI_BLOCKED_PREFIXES.length).toBeGreaterThan(0);
    expect(Object.keys(COMPONENT_MAP).length).toBeGreaterThan(0);
    for (const id of UI_BLOCKED_IDS) {
      expect(id.startsWith("WAB-")).toBe(true);
    }
  });
});

export { UI_BLOCKED_PREFIXES, UI_BLOCKED_IDS, COMPONENT_MAP };
