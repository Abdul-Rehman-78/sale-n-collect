"use client";

import { ArrowRight } from "lucide-react";
import { useI18n } from "@/components/language-provider";
import type { CollectionsSearchAssist } from "@/lib/collections/search-assist";
import { Button } from "@/components/ui/button";

export function SearchAssistNotice({
  assist,
  onAccept,
}: {
  assist: CollectionsSearchAssist;
  onAccept: (query: string) => void;
}) {
  const { t } = useI18n();
  const reviewText = assist.matchCount === 1
    ? t("collections.search.reviewOne")
    : t("collections.search.reviewMany", { count: assist.matchCount });

  return (
    <div className="flex flex-col gap-2 border-b border-[var(--color-border-subtle)] bg-[var(--color-violet-soft)]/45 px-4 py-3 text-sm md:flex-row md:items-center md:justify-between md:px-5">
      <p className="min-w-0 leading-relaxed">
        <span className="font-medium">{t("collections.search.closeMatches")}</span>
        <span className="ms-2 text-muted-foreground">
          {reviewText}
        </span>
      </p>
      <Button
        type="button"
        variant="outline"
        onClick={() => onAccept(assist.suggestedQuery)}
        className="min-h-11 shrink-0 rounded-xl border-[var(--color-border-subtle)] bg-card px-3 text-left"
      >
        {t("collections.search.didYouMean", { suggestion: assist.suggestedQuery })}
        <ArrowRight className="ms-1 size-4" aria-hidden />
      </Button>
    </div>
  );
}
