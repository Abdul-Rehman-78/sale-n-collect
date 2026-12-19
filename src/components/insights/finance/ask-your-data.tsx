"use client";

import { AppLink as Link } from "@/components/loading/app-link";
import { useEffect, useState } from "react";
import { ArrowUpRight, Clock, MessageSquareText, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { answerFinanceQuestion } from "@/lib/insights/finance/ask-data";
import type { FinanceOverviewResponse } from "@/lib/insights/finance/types";
import { cn } from "@/lib/utils";

const CHIPS = [
  "Which vendor grew the most this year?",
  "What do we owe next week?",
  "Show overdue payables",
  "Released POs not received",
  "FBR failures",
];

const RECENT_KEY = "jadeedx-insights-ask-recent";
const RECENT_LIMIT = 5;

type Answer = { question: string; text: string; href?: string };

function readRecent(): string[] {
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string").slice(0, RECENT_LIMIT) : [];
  } catch {
    return [];
  }
}

function writeRecent(list: string[]) {
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  } catch {
    /* storage can be disabled; recent questions are a convenience only */
  }
}

/**
 * "Ask your data" trigger plus a sheet with suggestions, recent questions and a
 * source-footnoted answer. Answers come from answerFinanceQuestion (rule-based, no cloud call).
 */
export function AskYourData({
  data,
  open,
  onOpenChange,
}: {
  data: FinanceOverviewResponse;
  /** Controlled by the Insights workspace so quick actions can open the same sheet. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [q, setQ] = useState("");
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [recent, setRecent] = useState<string[]>([]);

  useEffect(() => {
    if (open) setRecent(readRecent());
  }, [open]);

  function run(raw: string) {
    const question = raw.trim();
    if (!question) return;
    const res = answerFinanceQuestion(question, data);
    setQ(question);
    setAnswer({ question, text: res.text, href: res.href });
    const next = [question, ...recent.filter((item) => item.toLowerCase() !== question.toLowerCase())].slice(0, RECENT_LIMIT);
    setRecent(next);
    writeRecent(next);
  }

  function clearRecent() {
    setRecent([]);
    writeRecent([]);
  }

  const sourceParts = [
    data.fy?.name,
    data.coverage?.periodLabel,
    `as of ${new Date(data.asOf).toLocaleString("en-PK", { dateStyle: "medium", timeStyle: "short" })}`,
  ].filter(Boolean);

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="min-h-11 bg-card sm:min-h-8"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => onOpenChange(true)}
      >
        <MessageSquareText className="size-4" aria-hidden />
        Ask your data
      </Button>

      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side="right"
          className="w-full gap-0 overflow-hidden p-0 sm:max-w-md"
        >
          <SheetHeader className="space-y-1 border-b border-border p-4 pe-14">
            <SheetTitle className="text-base font-semibold text-[var(--color-ink)]">Ask your data</SheetTitle>
            <SheetDescription className="text-xs leading-relaxed">
              Answers use this Insights view only. Rule-based, no new AI call, and no invented numbers.
            </SheetDescription>
          </SheetHeader>

          <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4 scrollbar-hide">
            <form
              className="flex flex-col gap-2 sm:flex-row"
              role="search"
              onSubmit={(e) => {
                e.preventDefault();
                run(q);
              }}
            >
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Ask about vendors, payables, POs…"
                  aria-label="Ask your data"
                  className="min-h-11 pl-9 sm:min-h-9"
                />
              </div>
              <Button type="submit" className="min-h-11 sm:min-h-9" disabled={!q.trim()}>
                Ask
              </Button>
            </form>

            <section aria-labelledby="ask-suggestions">
              <h3 id="ask-suggestions" className="mb-2 text-xs font-medium text-muted-foreground">
                Suggested questions
              </h3>
              <div className="flex flex-wrap gap-2">
                {CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => run(chip)}
                    className="inline-flex min-h-11 cursor-pointer items-center rounded-full border border-border bg-card px-3 text-left text-xs font-medium text-[var(--color-ink)] transition-colors hover:border-[var(--color-ink-3)] hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-violet-deep)] sm:min-h-8"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </section>

            {answer ? (
              <section aria-live="polite" aria-label="Answer" className="fin-fade-in rounded-2xl border border-border bg-muted/30 p-4">
                <p className="text-xs font-medium text-muted-foreground">Question</p>
                <p className="mb-3 text-sm font-medium text-[var(--color-ink)] break-words">{answer.question}</p>
                <p className="text-xs font-medium text-muted-foreground">Answer</p>
                <p className="mt-1 text-sm leading-relaxed text-[var(--color-ink)] break-words">{answer.text}</p>
                {answer.href ? (
                  <Link
                    href={answer.href}
                    className="mt-3 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-[var(--color-ink)] underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-violet-deep)] sm:min-h-8"
                  >
                    Open the source list
                    <ArrowUpRight className="size-4" aria-hidden />
                  </Link>
                ) : null}
                <p className="mt-3 border-t border-border pt-2 text-[11px] leading-relaxed text-muted-foreground">
                  Source: {sourceParts.join(" · ")}
                </p>
              </section>
            ) : (
              <p className="rounded-2xl border border-dashed border-border p-4 text-sm text-muted-foreground">
                Pick a suggestion or type a question. Answers show the figure, where it comes from and a link to the list.
              </p>
            )}

            {recent.length ? (
              <section aria-labelledby="ask-recent">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h3 id="ask-recent" className="text-xs font-medium text-muted-foreground">
                    Recent questions
                  </h3>
                  <button
                    type="button"
                    onClick={clearRecent}
                    className="inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-xs font-medium text-muted-foreground hover:text-[var(--color-ink)] sm:min-h-8"
                  >
                    <X className="size-3.5" aria-hidden />
                    Clear
                  </button>
                </div>
                <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
                  {recent.map((item) => (
                    <li key={item}>
                      <button
                        type="button"
                        onClick={() => run(item)}
                        className={cn(
                          "flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left text-sm text-[var(--color-ink)] transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-violet-deep)]"
                        )}
                      >
                        <Clock className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                        <span className="min-w-0 break-words">{item}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
