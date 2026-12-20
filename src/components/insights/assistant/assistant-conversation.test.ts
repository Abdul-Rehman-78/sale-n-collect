import { describe, expect, it } from "vitest";
import {
  beginAssistantTurn,
  beginAssistantRetry,
  settleAssistantTurn,
  emptyAssistantConversation,
  assistantAnswerForClipboard,
} from "./assistant-conversation";

const context = { period: "monthly" as const, tab: null, pagePath: "/docs/sale_invoice" };
const success = {
  ok: true as const,
  data: {
    answer: "Sales are PKR 10,000.",
    source: "keyword" as const,
    queryPlan: [{ tool: "get_sales_summary" as const, label: "Sales" }],
    remainingQuestions: 28,
  },
};

describe("assistant conversation", () => {
  it("rejects a second submission while a request is running", () => {
    const first = beginAssistantTurn(emptyAssistantConversation(), {
      id: "turn-1", requestId: "req-1", question: "  Sales?  ", context,
    });
    const duplicate = beginAssistantTurn(first, {
      id: "turn-2", requestId: "req-2", question: "Customers?", context,
    });
    expect(first.turns[0].question).toBe("Sales?");
    expect(duplicate.turns.map((turn) => turn.question)).toEqual(["Sales?"]);
    expect(duplicate.pendingRequestId).toBe("req-1");
  });

  it("does not send whitespace or clear a draft for an invalid submission", () => {
    const state = { ...emptyAssistantConversation(), draft: "Keep this" };
    expect(beginAssistantTurn(state, { id: "a", requestId: "b", question: "  ", context })).toBe(state);
  });

  it("retries the captured question and context without creating another user turn", () => {
    const pending = beginAssistantTurn(emptyAssistantConversation(), {
      id: "turn-1", requestId: "req-1", question: "Sales?", context,
    });
    const failed = settleAssistantTurn(pending, "req-1", { ok: false, error: "Connection lost" });
    const retry = beginAssistantRetry({ ...failed, draft: "A different draft" }, "turn-1", "req-2");
    expect(retry.turns).toHaveLength(1);
    expect(retry.turns[0]).toMatchObject({ question: "Sales?", context, status: "pending", requestId: "req-2" });
    expect(retry.draft).toBe("A different draft");
    expect(retry.turns[0].error).toBeUndefined();
  });

  it("ignores stale completions after retry and after clearing a conversation", () => {
    const pending = beginAssistantTurn(emptyAssistantConversation(), {
      id: "turn-1", requestId: "req-1", question: "Sales?", context,
    });
    const failed = settleAssistantTurn(pending, "req-1", { ok: false, error: "Offline" });
    const retry = beginAssistantRetry(failed, "turn-1", "req-2");
    expect(settleAssistantTurn(retry, "req-1", success)).toBe(retry);
    const empty = emptyAssistantConversation();
    expect(settleAssistantTurn(empty, "req-2", success)).toBe(empty);
  });

  it("preserves a draft written during the request and records the latest usage", () => {
    const pending = beginAssistantTurn({ ...emptyAssistantConversation(), draft: "Sales?" }, {
      id: "turn-1", requestId: "req-1", question: "Sales?", context,
    });
    expect(pending.draft).toBe("");
    const settled = settleAssistantTurn({ ...pending, draft: "Next question" }, "req-1", success);
    expect(settled.draft).toBe("Next question");
    expect(settled.remainingQuestions).toBe(28);
    expect(settled.pendingRequestId).toBeNull();
    expect(settled.turns[0].response?.answer).toBe("Sales are PKR 10,000.");
  });

  it("keeps an exhausted quota visible on a failed request", () => {
    const pending = beginAssistantTurn(emptyAssistantConversation(), {
      id: "turn-1", requestId: "req-1", question: "Sales?", context,
    });
    const failed = settleAssistantTurn(pending, "req-1", { ok: false, error: "Daily limit", remainingQuestions: 0 });
    expect(failed.remainingQuestions).toBe(0);
    expect(failed.turns[0].status).toBe("error");
  });
});

it("copies the full answer and result table, preserving zero and empty cells", () => {
  expect(assistantAnswerForClipboard({
    ...success.data,
    table: {
      title: "Customers",
      columns: [{ key: "name", label: "Name" }, { key: "amount", label: "Amount" }],
      rows: [{ name: "Amal", amount: 0 }, { name: "Amekit Sales and Collect", amount: null }],
    },
  })).toBe("Sales are PKR 10,000.\n\nCustomers\nName\tAmount\nAmal\t0\nJadeedX\t—");
});
