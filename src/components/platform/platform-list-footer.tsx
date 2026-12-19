"use client";

import { useI18n } from "@/components/language-provider";
import { cn } from "@/lib/utils";

const DEFAULT_PAGE_SIZE = 25;

function listWindow(page: number, pageSize: number, total: number) {
  const size = Number.isFinite(pageSize) && pageSize > 0 ? pageSize : DEFAULT_PAGE_SIZE;
  const totalPages = Math.max(1, Math.ceil(total / size));
  const safePage = Math.min(Math.max(1, page || 1), totalPages);
  const rangeStart = total === 0 ? 0 : (safePage - 1) * size + 1;
  const rangeEnd = Math.min(safePage * size, total);
  return { totalPages, safePage, rangeStart, rangeEnd };
}

function pageItems(page: number, totalPages: number) {
  const items: (number | "ellipsis")[] = [];
  const add = (n: number) => {
    if (n >= 1 && n <= totalPages && !items.includes(n)) items.push(n);
  };
  add(1);
  if (page > 3) items.push("ellipsis");
  for (let i = Math.max(2, page - 1); i <= Math.min(totalPages - 1, page + 1); i++) add(i);
  if (page < totalPages - 2) items.push("ellipsis");
  if (totalPages > 1) add(totalPages);

  const unique: (number | "ellipsis")[] = [];
  for (const item of items) {
    if (item === "ellipsis" && unique[unique.length - 1] === "ellipsis") continue;
    unique.push(item);
  }
  return unique;
}

export function PlatformListFooter({
  page,
  pageSize,
  total,
  onPage,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPage: (page: number) => void;
}) {
  const { t } = useI18n();
  if (total <= 0) return null;

  const { totalPages, safePage, rangeStart, rangeEnd } = listWindow(page, pageSize, total);
  const items = totalPages > 1 ? pageItems(safePage, totalPages) : [];

  return (
    <div className="grid w-full grid-cols-1 gap-3 sm:grid-cols-[1fr_auto_1fr] sm:items-center">
      <p className="ltr-isolate text-center text-sm text-muted-foreground tabular-nums sm:text-start">
        {t("common.showingRange", {
          start: rangeStart,
          end: rangeEnd,
          total: total.toLocaleString("en-PK"),
        })}
      </p>
      <div className="flex justify-center">
        {items.length > 0 ? (
          <nav className="flex flex-wrap items-center justify-center gap-1" aria-label={t("common.pagination")}>
            {items.map((item, index) =>
              item === "ellipsis" ? (
                <span key={`e-${index}`} className="px-1 text-sm text-muted-foreground" aria-hidden>
                  …
                </span>
              ) : (
                <button
                  key={item}
                  type="button"
                  onClick={() => onPage(item)}
                  className={cn(
                    "flex size-8 cursor-pointer items-center justify-center rounded-full text-sm font-medium tabular-nums transition-[color,background-color,transform] active:scale-[0.96] sm:size-9",
                    item === safePage
                      ? "bg-[var(--color-ink-solid)] text-[var(--color-on-ink)]"
                      : "text-muted-foreground hover:bg-[var(--color-field)] hover:text-[var(--color-ink)]"
                  )}
                  aria-current={item === safePage ? "page" : undefined}
                >
                  {item}
                </button>
              )
            )}
          </nav>
        ) : null}
      </div>
      <span className="hidden sm:block" aria-hidden />
    </div>
  );
}
