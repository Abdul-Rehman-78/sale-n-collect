"use client";

import { useState, useTransition } from "react";
import { BotIcon, SendIcon, XIcon } from "lucide-react";
import { askInsightsAssistant } from "@/actions/insights-assistant";
import { InsightsAssistantMessages, type InsightsAssistantMessage } from "@/components/insights/assistant/insights-assistant-messages";
import { InsightsAssistantSuggestions } from "@/components/insights/assistant/insights-assistant-suggestions";
import { useDashboardPeriod } from "@/components/dashboard-period";
import type { InsightsTab } from "@/lib/analytics/insights-permissions";
import { defaultInsightsSuggestions } from "@/lib/analytics/insights-assistant-fallback";
import type { InsightsPermissionSnapshot } from "@/lib/analytics/insights-permissions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type Props = {
  perms: InsightsPermissionSnapshot;
  tab: InsightsTab | null;
};

export function InsightsAssistantPanel({ perms, tab }: Props) {
  const { period } = useDashboardPeriod();
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<InsightsAssistantMessage[]>([]);
  const [suggestions, setSuggestions] = useState(() => defaultInsightsSuggestions(perms, tab));
  const [pending, start] = useTransition();

  function submit(text: string) {
    const trimmed = text.trim();
    if (!trimmed || pending) return;
    setMessages((prev) => [...prev, { role: "user", text: trimmed }]);
    setQuestion("");
    start(async () => {
      const result = await askInsightsAssistant({ question: trimmed, period, tab });
      if (!result.ok) {
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            response: {
              answer: result.error,
              source: "keyword",
              queryPlan: [{ tool: "get_period_bounds", label: "Unavailable" }],
              remainingQuestions: result.remainingQuestions,
            },
          },
        ]);
        return;
      }
      if (result.data.suggestions?.length) {
        setSuggestions(result.data.suggestions);
      }
      setMessages((prev) => [...prev, { role: "assistant", response: result.data }]);
    });
  }

  return (
    <>
      <Button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "fixed right-4 z-50 size-14 rounded-full shadow-lg",
          "max-md:bottom-[calc(1rem+env(safe-area-inset-bottom,0px))] md:bottom-6"
        )}
        aria-label={open ? "Close Insights assistant" : "Open Insights assistant"}
        aria-expanded={open}
      >
        {open ? <XIcon /> : <BotIcon />}
      </Button>

      {open ? (
        <div
          className={cn(
            "fixed z-50 flex w-[min(100vw-2rem,24rem)] flex-col overflow-hidden rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card shadow-xl",
            "max-md:bottom-[calc(5.5rem+env(safe-area-inset-bottom,0px))] max-md:right-4 max-md:max-h-[min(70vh,520px)]",
            "md:bottom-24 md:right-6 md:h-[min(70vh,560px)]"
          )}
          role="dialog"
          aria-label="Insights assistant"
        >
          <div className="border-b border-[var(--color-border-subtle)] px-4 py-3">
            <p className="text-sm font-semibold text-[var(--color-ink)]">Insights assistant</p>
            <p className="text-xs text-[var(--color-ink-3)]">
              Uses your header period ({period}). Deterministic metrics; optional LLM routing.
            </p>
          </div>
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-3">
            <InsightsAssistantMessages messages={messages} />
            <InsightsAssistantSuggestions
              suggestions={suggestions}
              disabled={pending}
              onSelect={submit}
            />
          </div>
          <form
            className="flex gap-2 border-t border-[var(--color-border-subtle)] p-3"
            onSubmit={(e) => {
              e.preventDefault();
              submit(question);
            }}
          >
            <Input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask about sales, FBR, purchases…"
              aria-label="Insights question"
              disabled={pending}
            />
            <Button type="submit" disabled={pending} aria-label="Send question">
              <SendIcon />
            </Button>
          </form>
        </div>
      ) : null}
    </>
  );
}
