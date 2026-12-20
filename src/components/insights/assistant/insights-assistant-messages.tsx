"use client";

import { useEffect, useRef, useState } from "react";
import { AlertCircle, Check, Copy, RotateCcw } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import type { InsightsAssistantResponse } from "@/lib/llm/insights/insights-assistant-types";
import { InsightsAssistantResultTable } from "@/components/insights/assistant/insights-assistant-result-table";
import { AssistantMark } from "./assistant-mark";
import { Spinner } from "@/components/ui/spinner";
import { assistantAnswerForClipboard } from "./assistant-conversation";

export type InsightsAssistantMessage =
  | { role: "user"; text: string; id?: string }
  | { role: "assistant"; response: InsightsAssistantResponse; id?: string }
  | { role: "error"; text: string; id: string }
  | { role: "pending"; id: string };

type Props = {
  messages: InsightsAssistantMessage[];
  onRetry?: (turnId: string) => void;
  pending?: boolean;
};

function AssistantAnswer({ response }: { response: InsightsAssistantResponse }) {
  const [copyState, setCopyState] = useState<"idle" | "copied" | "error">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  async function copyAnswer() {
    try {
      await navigator.clipboard.writeText(assistantAnswerForClipboard(response));
      setCopyState("copied");
    } catch {
      setCopyState("error");
    }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopyState("idle"), 2200);
  }

  return (
    <article className="jadeedx-assistant-answer">
      <div className="jadeedx-response-label"><AssistantMark animated={false} /><span>Amekit Sales and Collect</span><span className="jadeedx-response-label-line" /></div>
      <p className="jadeedx-answer-text">{response.answer}</p>
      {response.table && <InsightsAssistantResultTable table={response.table} />}
      <div className="jadeedx-answer-actions">
        <button type="button" onClick={() => void copyAnswer()} aria-label="Copy answer" className="jadeedx-text-button">
          {copyState === "copied" ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
          {copyState === "copied" ? "Copied" : "Copy answer"}
        </button>
        <span role="status" className={copyState === "error" ? "jadeedx-copy-error" : "sr-only"}>
          {copyState === "copied" ? "Answer copied to clipboard" : copyState === "error" ? "Could not copy. Select the text to copy it." : ""}
        </span>
      </div>
    </article>
  );
}

export function InsightsAssistantMessages({ messages, onRetry, pending }: Props) {
  const reducedMotion = useReducedMotion();
  return (
    <div className="jadeedx-conversation">
      {messages.map((message, index) => (
        <motion.div key={message.id ?? index}
          initial={reducedMotion ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }} className={`jadeedx-message is-${message.role}`}>
          {message.role === "user" ? <div className="jadeedx-user-message">{message.text}</div>
            : message.role === "assistant" ? <AssistantAnswer response={message.response} />
            : message.role === "pending" ? (
              <div className="jadeedx-thinking" role="status"><Spinner className="size-5" /><span>Checking your ERP data…</span></div>
            ) : (
              <div className="jadeedx-request-error" role="alert">
                <AlertCircle size={18} aria-hidden /><div><span className="jadeedx-error-heading">Couldn’t get an answer</span><p>{message.text}</p>
                  {onRetry && <button type="button" className="jadeedx-text-button" disabled={pending} onClick={() => onRetry(message.id)}>
                    <RotateCcw size={14} aria-hidden /> Retry
                  </button>}
                </div>
              </div>
            )}
        </motion.div>
      ))}
    </div>
  );
}
