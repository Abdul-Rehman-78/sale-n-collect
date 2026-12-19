import { describe, expect, it } from "vitest";
import { isJunkFolder } from "./junk-check";

describe("isJunkFolder", () => {
  it("accepts folders marked as junk by the server", () => {
    expect(isJunkFolder({ path: "Trash-Bin", specialUse: "\\Junk" })).toBe(true);
  });

  it("accepts junk and spam folders by name, including nested paths", () => {
    expect(isJunkFolder({ path: "Junk" })).toBe(true);
    expect(isJunkFolder({ path: "Junk Email" })).toBe(true);
    expect(isJunkFolder({ path: "INBOX.Spam" })).toBe(true);
    expect(isJunkFolder({ path: "Spam/" })).toBe(true);
  });

  it("leaves the inbox, sent and other folders out", () => {
    expect(isJunkFolder({ path: "INBOX" })).toBe(false);
    expect(isJunkFolder({ path: "Sent" })).toBe(false);
    expect(isJunkFolder({ path: "Archive" })).toBe(false);
  });
});
