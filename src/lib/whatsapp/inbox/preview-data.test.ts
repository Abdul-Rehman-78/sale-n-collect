import { describe, expect, it } from "vitest";
import {
  getPreviewList,
  getPreviewThread,
  PREVIEW_CONVERSATION_ID,
} from "./preview-data";

describe("WhatsApp inbox preview data", () => {
  it("provides a useful conversation list while keeping sending disabled", () => {
    const all = getPreviewList();
    const unread = getPreviewList("", true);
    const searched = getPreviewList("North Star");

    expect(all.conversations).toHaveLength(13);
    expect(all.unread).toBeGreaterThan(0);
    expect(all.verified).toBe(false);
    expect(all.canSend).toBe(false);
    expect(
      unread.conversations.every((conversation) => conversation.unread > 0),
    ).toBe(true);
    expect(
      searched.conversations.map((conversation) => conversation.profileName),
    ).toEqual(["North Star Supplies"]);
  });

  it("provides a populated sample thread with reply and attachment examples", () => {
    const thread = getPreviewThread(PREVIEW_CONVERSATION_ID);

    expect(thread.messages).toHaveLength(15);
    expect(thread.messages.some((message) => message.payload.template)).toBe(
      true,
    );
    expect(
      thread.messages.some((message) => message.payload.attachmentId),
    ).toBe(true);
    expect(thread.messages.some((message) => message.payload.replyTo)).toBe(
      true,
    );
    expect(
      thread.messages.every(
        (message, index, messages) =>
          index === 0 ||
          Date.parse(messages[index - 1].createdAt) <=
            Date.parse(message.createdAt),
      ),
    ).toBe(true);
    expect(thread.hasMore).toBe(false);
  });
});
