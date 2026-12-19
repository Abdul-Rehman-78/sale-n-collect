"use client";

import { useEffect, useState, useTransition } from "react";
import { BotIcon, SendIcon } from "lucide-react";
import { getAskAiAllowedForSession } from "@/actions/org-permissions";
import { askBusiness } from "@/actions/reports";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

const SUGGESTIONS = ["Sales total", "Which invoices failed FBR?", "Low stock items"];

export function AskAiFab({
  offsetBottom = false,
  allowed,
}: { offsetBottom?: boolean; allowed?: boolean } = {}) {
  const [fetchedAllowed, setFetchedAllowed] = useState(false);
  const [fetchDone, setFetchDone] = useState(allowed !== undefined);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (allowed !== undefined) return;
    getAskAiAllowedForSession()
      .then((ok) => {
        setFetchedAllowed(ok);
        setFetchDone(true);
      })
      .catch(() => {
        setFetchedAllowed(false);
        setFetchDone(true);
      });
  }, [allowed]);

  const visible =
    allowed === true || (allowed === undefined && fetchDone && fetchedAllowed);
  const [q, setQ] = useState("");
  const [messages, setMessages] = useState<{ role: "user" | "ai"; text: string }[]>([]);
  const [pending, start] = useTransition();

  function send(text: string) {
    const query = text.trim();
    if (!query) return;
    setMessages((m) => [...m, { role: "user", text: query }]);
    setQ("");
    start(async () => {
      const res = await askBusiness(query);
      setMessages((m) => [
        ...m,
        { role: "ai", text: `${res.answer}${res.facts.length ? "\n" + res.facts.map((f) => "• " + f).join("\n") : ""}` },
      ]);
    });
  }

  if (!visible) return null;

  return (
    <>
      <Button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          "fixed right-4 z-50 size-14 rounded-full shadow-lg",
          offsetBottom
            ? "max-md:bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))] md:bottom-16"
            : "max-md:bottom-[calc(1rem+env(safe-area-inset-bottom,0px))] md:bottom-6"
        )}
        aria-label="Ask AI"
      >
        <BotIcon />
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="flex w-full flex-col sm:max-w-md">
          <SheetHeader>
            <SheetTitle>Ask AI</SheetTitle>
          </SheetHeader>
          <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-4">
            {messages.length === 0 && (
              <p className="text-sm text-muted-foreground">
                Query sales, inventory, and FBR status on this company. No cloud LLM required.
              </p>
            )}
            {messages.map((m, i) => (
              <div
                key={i}
                className={
                  m.role === "user"
                    ? "ml-8 rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground whitespace-pre-wrap"
                    : "mr-8 rounded-lg bg-muted px-3 py-2 text-sm whitespace-pre-wrap"
                }
              >
                {m.text}
              </div>
            ))}
            <div className="flex flex-wrap gap-2">
              {SUGGESTIONS.map((s) => (
                <Button key={s} type="button" variant="outline" size="sm" onClick={() => send(s)}>
                  {s}
                </Button>
              ))}
            </div>
          </div>
          <form
            className="flex gap-2 border-t p-3"
            onSubmit={(e) => {
              e.preventDefault();
              send(q);
            }}
          >
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Ask about invoices, stock, FBR…"
              aria-label="Question"
            />
            <Button type="submit" disabled={pending} aria-label="Send">
              <SendIcon />
            </Button>
          </form>
        </SheetContent>
      </Sheet>
    </>
  );
}
