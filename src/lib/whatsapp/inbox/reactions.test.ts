import { describe, expect, it } from "vitest";
import { applyReactionToPayload, summarizeReactions } from "./reactions";

describe("applyReactionToPayload", () => {
  it("adds a reaction keyed by the sender", () => {
    const next = applyReactionToPayload({ type: "text", text: "Hi" }, "923001234567", "👍");
    expect(next).toEqual({ type: "text", text: "Hi", reactions: { "923001234567": "👍" } });
  });
  it("replaces the same sender's earlier reaction", () => {
    const next = applyReactionToPayload(
      { type: "text", reactions: { "923001234567": "👍", "923009999999": "❤️" } },
      "923001234567",
      "😂",
    );
    expect(next.reactions).toEqual({ "923001234567": "😂", "923009999999": "❤️" });
  });
  it("removes the reaction when the emoji is empty or missing", () => {
    const base = { type: "text", reactions: { "923001234567": "👍" } };
    expect(applyReactionToPayload(base, "923001234567", "").reactions).toBeUndefined();
    expect(applyReactionToPayload(base, "923001234567", undefined).reactions).toBeUndefined();
  });
  it("does not mutate its input", () => {
    const base = { type: "text", reactions: { a: "👍" } };
    applyReactionToPayload(base, "b", "❤️");
    expect(base.reactions).toEqual({ a: "👍" });
  });
});

describe("summarizeReactions", () => {
  it("groups identical emoji with a count and keeps first-seen order", () => {
    expect(summarizeReactions({ a: "👍", b: "❤️", c: "👍" })).toEqual([
      { emoji: "👍", count: 2 },
      { emoji: "❤️", count: 1 },
    ]);
  });
  it("returns an empty list when there are no reactions", () => {
    expect(summarizeReactions(undefined)).toEqual([]);
    expect(summarizeReactions({})).toEqual([]);
  });
});
