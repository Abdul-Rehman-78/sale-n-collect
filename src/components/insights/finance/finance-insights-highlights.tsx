"use client";

import { AppLink as Link } from "@/components/loading/app-link";
import { Sparkles } from "lucide-react";
import type { DeterministicInsightCard } from "@/lib/analytics/insight-facts";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

type Props = {
  card: DeterministicInsightCard;
  enhancePending: boolean;
  canUseAi: boolean;
  onEnhance: () => void;
};

export function FinanceInsightsHighlights({ card, enhancePending, canUseAi, onEnhance }: Props) {
  return (
    <Card className="rounded-[var(--radius-card)] border-[var(--color-border-subtle)] shadow-none">
      <CardHeader className="space-y-2 pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="size-4 text-[var(--color-ink-3)]" aria-hidden />
            <CardTitle className="text-xl text-[var(--color-ink)]">Highlights</CardTitle>
          </div>
          {canUseAi ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="bg-card max-md:min-h-11 max-md:w-full"
              disabled={enhancePending}
              onClick={onEnhance}
            >
              {enhancePending ? "Enhancing…" : "Enhance with AI"}
            </Button>
          ) : null}
        </div>
        <p className="text-xs text-[var(--color-ink-3)]">{card.disclaimer}</p>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <p className="leading-relaxed text-[var(--color-ink)]">{card.summary}</p>
        {card.bullets.length > 0 ? (
          <ul className="space-y-3 border-t border-[var(--color-border-subtle)] pt-4">
            {card.bullets.map((bullet, index) => (
              <li key={index} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <span className="text-[var(--color-ink-2)]">{bullet.text}</span>
                {bullet.actionHref ? (
                  <Link
                    href={bullet.actionHref}
                    className={cn(
                      buttonVariants({ variant: "outline", size: "sm" }),
                      "shrink-0 bg-card max-md:min-h-11 max-md:w-full max-md:justify-center"
                    )}
                  >
                    {bullet.actionLabel || "View"}
                  </Link>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
      </CardContent>
    </Card>
  );
}
