import { describe, expect, it } from "vitest";
import { CONTACT_AVATAR_BACKGROUNDS, CONTACT_AVATAR_INK, contactAvatarBackground, contactAvatarUrl, contactInitials } from "./contact-avatar";

describe("contact avatar", () => {
  it("uses the DiceBear Line Face API with an ERP background and ERP forest ink", () => {
    const url = new URL(contactAvatarUrl("conv-123"));
    expect(url.origin + url.pathname).toBe("https://api.dicebear.com/11.x/line-face/svg");
    expect(url.searchParams.get("seed")).toBe("conv-123");
    expect(CONTACT_AVATAR_BACKGROUNDS).toContain(url.searchParams.get("backgroundColor"));
    expect(url.searchParams.get("inkColor")).toBe(CONTACT_AVATAR_INK);
  });

  it("is static, with no animation parameter", () => {
    expect(new URL(contactAvatarUrl("conv-123")).searchParams.has("animationVariant")).toBe(false);
  });

  it("keeps the same colour for the same contact", () => {
    expect(contactAvatarBackground("abc")).toBe(contactAvatarBackground("abc"));
  });
});

describe("contactInitials", () => {
  it("uses the first letters of the first two words, upper-cased", () => {
    expect(contactInitials("Umer medical store")).toBe("UM");
    expect(contactInitials("  mirza   waseem baig ")).toBe("MW");
    expect(contactInitials("M Sharafat Malik")).toBe("MS");
  });

  it("uses one letter for a single word", () => {
    expect(contactInitials("nmqazi1960")).toBe("N");
    expect(contactInitials("Meru")).toBe("M");
  });

  it("has no initials for a phone number or symbols, so the avatar shows a person icon", () => {
    expect(contactInitials("+923001234567")).toBe("");
    expect(contactInitials("")).toBe("");
    expect(contactInitials("  ")).toBe("");
  });

  it("handles non-Latin names", () => {
    expect(contactInitials("علی احمد")).toBe("عا");
  });
});
