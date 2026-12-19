import { describe, expect, it } from "vitest";
import { MESSAGE_STATUSES } from "@/lib/email-center/contracts";
import { messageStatusTone } from "./message-status-tone";

describe("messageStatusTone", () => {
  it("maps delivered and sent states to ready", () => {
    expect(messageStatusTone("sent")).toBe("ready");
    expect(messageStatusTone("delivered")).toBe("ready");
    expect(messageStatusTone("opened")).toBe("ready");
  });

  it("maps queued to pending", () => {
    expect(messageStatusTone("queued")).toBe("pending");
  });

  it("maps failure states to danger", () => {
    expect(messageStatusTone("failed")).toBe("danger");
    expect(messageStatusTone("bounced")).toBe("danger");
    expect(messageStatusTone("complained")).toBe("danger");
    expect(messageStatusTone("blocked")).toBe("danger");
  });

  it("maps received replies to the violet verifying tone", () => {
    expect(messageStatusTone("received")).toBe("verifying");
  });

  it("gives every known message status a tone that is not neutral", () => {
    for (const status of MESSAGE_STATUSES) {
      expect(messageStatusTone(status), status).not.toBe("neutral");
    }
  });

  it("falls back to neutral for a status the mapper does not know", () => {
    expect(messageStatusTone("unknown" as never)).toBe("neutral");
  });
});
