import { describe, expect, it } from "vitest";
import { invalidPartyEmails, partyEmailList, splitPartyEmails } from "@/lib/party-emails";

describe("partyEmailList", () => {
  it("puts the primary first, then extras, without duplicates or invalid entries", () => {
    expect(
      partyEmailList({ email: "a@x.com", additionalEmails: ["b@x.com", "A@X.com", "bad", ""] }),
    ).toEqual(["a@x.com", "b@x.com"]);
  });

  it("works for a legacy party with only the primary email, or none", () => {
    expect(partyEmailList({ email: "a@x.com" })).toEqual(["a@x.com"]);
    expect(partyEmailList({ email: "", additionalEmails: [] })).toEqual([]);
    expect(partyEmailList(null)).toEqual([]);
  });

  it("keeps extras when the primary is blank", () => {
    expect(partyEmailList({ email: "", additionalEmails: ["b@x.com"] })).toEqual(["b@x.com"]);
  });
});

describe("splitPartyEmails", () => {
  it("makes the first address the primary and the rest extras", () => {
    expect(splitPartyEmails(["a@x.com", "b@x.com", "B@x.com", "c@x.com"])).toEqual({
      email: "a@x.com",
      additionalEmails: ["b@x.com", "c@x.com"],
    });
    expect(splitPartyEmails([])).toEqual({ email: "", additionalEmails: [] });
  });
});

describe("invalidPartyEmails", () => {
  it("lists entries that are not valid emails", () => {
    expect(invalidPartyEmails(["a@x.com", "nope", " "])).toEqual(["nope"]);
  });
});
