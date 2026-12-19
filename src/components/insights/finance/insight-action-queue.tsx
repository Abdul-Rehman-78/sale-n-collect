"use client";

import { useCallback, useEffect, useState } from "react";
import { AppLink as Link } from "@/components/loading/app-link";
import { AlertCircle, AlertTriangle, Info, X } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { FinanceInsightItem } from "@/lib/insights/finance/types";
import { MiniSparkline } from "./mini-sparkline";
import { cn } from "@/lib/utils";

const STORAGE_KEY = "jadeedx-finance-insight-dismissed";

const META = {
  danger: { icon: AlertCircle, chip: "fin-badge--bad", label: "Critical" },
  warning: { icon: AlertTriangle, chip: "fin-badge--warn", label: "Warning" },
  info: { icon: Info, chip: "fin-badge--info", label: "Info" },
};

export function InsightActionQueue({ items }: { items: FinanceInsightItem[] }) {
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());
  const [snoozed, setSnoozed] = useState<Set<string>>(new Set());

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) setDismissed(new Set(JSON.parse(raw) as string[]));
      const sn = localStorage.getItem(`${STORAGE_KEY}:snooze`);
      if (sn) {
        const parsed = JSON.parse(sn) as Record<string, number>;
        const now = Date.now();
        const active = new Set(Object.keys(parsed).filter((k) => parsed[k] > now));
        setSnoozed(active);
      }
    } catch {
      /* ignore */
    }
  }, []);

  const dismiss = useCallback((id: string) => {
    setDismissed((prev) => {
      const next = new Set(prev);
      next.add(id);
      localStorage.setItem(STORAGE_KEY, JSON.stringify([...next]));
      return next;
    });
  }, []);

  const snooze = useCallback((id: string) => {
    setSnoozed((prev) => {
      const next = new Set(prev);
      next.add(id);
      const until = Date.now() + 24 * 3600 * 1000;
      localStorage.setItem(`${STORAGE_KEY}:snooze`, JSON.stringify({ [id]: until }));
      return next;
    });
  }, []);

  const visible = items.filter((i) => !dismissed.has(i.id) && !snoozed.has(i.id));

  if (!visible.length) {
    return (
      <Card className="rounded-[var(--radius-card)] border-border shadow-none">
        <CardContent className="py-8 text-center text-sm text-muted-foreground">
          No items need attention for the current filters.
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="rounded-[var(--radius-card)] border-border shadow-none">
      <CardHeader className="pb-2">
        <CardTitle className="text-base font-medium">Needs attention</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {visible.map((item, index) => {
          const meta = META[item.severity];
          const Icon = meta.icon;
          return (
            <div
              key={item.id}
              className={cn(
                "fin-fade-in flex flex-col gap-3 rounded-2xl border border-border p-4 sm:flex-row sm:items-center",
                item.severity === "danger" && "border-destructive/25 bg-destructive/5"
              )}
              style={{ animationDelay: `${Math.min(index, 6) * 40}ms` }}
            >
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <Icon className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden />
                <div className="min-w-0 space-y-1">
                  <span className={cn("fin-badge", meta.chip)}>{meta.label}</span>
                  <p className="text-sm leading-snug text-foreground">{item.headline}</p>
                  {item.sparkline ? (
                    <MiniSparkline values={item.sparkline} className="text-[var(--color-violet-deep)]" />
                  ) : null}
                </div>
              </div>
              <div className="flex w-full shrink-0 flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
                <Link
                  href={item.ctaHref}
                  className={cn(buttonVariants({ size: "sm" }), "max-md:min-h-11 max-md:w-full max-md:justify-center")}
                >
                  {item.ctaLabel}
                </Link>
                <Button type="button" variant="ghost" size="sm" className="max-md:min-h-11" onClick={() => snooze(item.id)}>
                  Snooze
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="max-md:min-h-11 max-md:w-full max-md:rounded-xl"
                  aria-label="Dismiss"
                  onClick={() => dismiss(item.id)}
                >
                  <X className="size-4" />
                </Button>
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
