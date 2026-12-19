import { describe, expect, it } from "vitest";
import { partyAvatarSeed } from "./party-avatar-seed";

describe("partyAvatarSeed", () => {
  it("seeds by the WhatsApp number, digits only, so it matches the inbox", () => {
    expect(partyAvatarSeed("03001234567", "Noor Traders")).toBe("923001234567");
    expect(partyAvatarSeed("+92 300 1234567", "Noor Traders")).toBe("923001234567");
    expect(partyAvatarSeed("923001234567", "Noor Traders")).toBe("923001234567");
  });

  it("falls back to the party name when the phone is blank or not a mobile", () => {
    expect(partyAvatarSeed("", "Noor Traders")).toBe("Noor Traders");
    expect(partyAvatarSeed(null, "Noor Traders")).toBe("Noor Traders");
    expect(partyAvatarSeed("0211111111", "Noor Traders")).toBe("Noor Traders");
  });
});
