import { describe, expect, it } from "vitest";
import {
  getSuperadminBackHref,
  getSuperadminBreadcrumbSegments,
  getSuperadminMobileTitle,
} from "@/lib/superadmin-breadcrumb";

describe("superadmin breadcrumb: Email settings", () => {
  it("shows Settings > Email for the platform email page", () => {
    expect(getSuperadminBreadcrumbSegments("/superadmin/settings/email")).toEqual([
      { label: "Settings", href: "/superadmin/settings" },
      { label: "Email" },
    ]);
  });

  it("goes back to Settings from the Email page", () => {
    expect(getSuperadminBackHref("/superadmin/settings/email")).toBe("/superadmin/settings");
  });

  it("uses Email as the mobile title", () => {
    expect(getSuperadminMobileTitle("/superadmin/settings/email")).toBe("Email");
  });

  it("keeps the AI Providers breadcrumb unchanged", () => {
    expect(getSuperadminBreadcrumbSegments("/superadmin/settings/ai")).toEqual([
      { label: "Settings", href: "/superadmin/settings" },
      { label: "AI Providers" },
    ]);
  });
});
