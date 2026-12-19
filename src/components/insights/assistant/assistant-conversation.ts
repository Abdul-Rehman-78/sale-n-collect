import type { AskInsightsAssistantInput, AskInsightsAssistantResult } from "@/actions/insights-assistant";
import type { InsightsAssistantResponse } from "@/lib/llm/insights/insights-assistant-types";

export type AssistantRequestContext = Omit<AskInsightsAssistantInput, "question">;
export type AssistantTurn = {
  id: string;
  requestId: string;
  question: string;
  context: AssistantRequestContext;
  status: "pending" | "complete" | "error";
  response?: InsightsAssistantResponse;
  error?: string;
};
export type AssistantConversation = {
  turns: AssistantTurn[];
  draft: string;
  pendingRequestId: string | null;
  remainingQuestions?: number;
};

export function emptyAssistantConversation(): AssistantConversation {
  return { turns: [], draft: "", pendingRequestId: null };
}

export function beginAssistantTurn(state: AssistantConversation, input: { id: string; requestId: string; question: string; context: AssistantRequestContext }): AssistantConversation {
  const question = input.question.trim();
  if (!question || state.pendingRequestId) return state;
  return {
    ...state,
    draft: "",
    pendingRequestId: input.requestId,
    turns: [...state.turns, { ...input, question, context: { ...input.context }, status: "pending" }],
  };
}

export function beginAssistantRetry(state: AssistantConversation, turnId: string, requestId: string): AssistantConversation {
  if (state.pendingRequestId || !state.turns.some((turn) => turn.id === turnId && turn.status === "error")) return state;
  return {
    ...state,
    pendingRequestId: requestId,
    turns: state.turns.map((turn) => turn.id === turnId
      ? { ...turn, requestId, status: "pending", error: undefined, response: undefined }
      : turn),
  };
}

export function settleAssistantTurn(state: AssistantConversation, requestId: string, result: AskInsightsAssistantResult): AssistantConversation {
  if (state.pendingRequestId !== requestId) return state;
  return {
    ...state,
    pendingRequestId: null,
    remainingQuestions: (result.ok ? result.data.remainingQuestions : result.remainingQuestions) ?? state.remainingQuestions,
    turns: state.turns.map((turn) => turn.requestId === requestId
      ? result.ok
        ? { ...turn, status: "complete", response: result.data, error: undefined }
        : { ...turn, status: "error", error: result.error, response: undefined }
      : turn),
  };
}

export function assistantAnswerForClipboard(response: InsightsAssistantResponse): string {
  const { table } = response;
  if (!table) return response.answer;
  const cells = [
    table.columns.map((column) => column.label).join("\t"),
    ...table.rows.map((row) => table.columns.map((column) =>
      String(row[column.key] ?? "—").replace(/[\t\r\n]+/g, " ")
    ).join("\t")),
  ];
  return [response.answer, "", ...(table.title ? [table.title] : []), ...cells].join("\n");
}
