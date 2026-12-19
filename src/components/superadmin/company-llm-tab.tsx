"use client";

import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { useSearchParams } from "next/navigation";
import { Bot, Cpu } from "lucide-react";
import { CompanyLlmControls } from "@/components/superadmin/llm/company-llm-controls";
import { CompanyAiSettingsWorkspace } from "@/components/whatsapp/ai/company-ai-settings-workspace";
import { cn } from "@/lib/utils";

export type CompanyAiSection = "providers" | "assistant";

export function parseCompanyAiSection(value: string | null | undefined): CompanyAiSection {
  return value?.trim().toLowerCase() === "assistant" ? "assistant" : "providers";
}

const SECTIONS: Array<{
  id: CompanyAiSection;
  label: string;
  icon: typeof Cpu;
}> = [
  { id: "providers", label: "Provider settings", icon: Cpu },
  { id: "assistant", label: "Assistant settings", icon: Bot },
];

export function CompanyLlmTab({ tenantId }: { tenantId: string; companyName: string }) {
  const searchParams = useSearchParams();
  const urlSection = parseCompanyAiSection(searchParams.get("section"));
  const [section, setSection] = useState<CompanyAiSection>(urlSection);
  const [defaultsSlot, setDefaultsSlot] = useState<HTMLDivElement | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const idPrefix = useId();

  useEffect(() => {
    setSection(urlSection);
  }, [urlSection]);

  const selectSection = useCallback((next: CompanyAiSection) => {
    setSection(next);
    if (typeof window === "undefined") return;
    try {
      const url = new URL(window.location.href);
      if (next === "providers") {
        url.searchParams.delete("section");
      } else {
        url.searchParams.set("section", next);
      }
      window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    } catch {
      // Ignore history update failures in restricted environments.
    }
  }, []);

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % SECTIONS.length;
    else if (event.key === "ArrowLeft") nextIndex = (index - 1 + SECTIONS.length) % SECTIONS.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = SECTIONS.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    tabRefs.current[nextIndex]?.focus();
  }

  const activeTabId = `${idPrefix}-tab-${section}`;

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Company AI sections"
          className="scrollbar-hide grid w-full max-w-full grid-cols-2 gap-1 overflow-x-auto rounded-[20px] border border-[var(--color-border-subtle)] bg-card p-1.5 sm:inline-flex sm:w-fit"
        >
          {SECTIONS.map((item, index) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                ref={(element) => {
                  tabRefs.current[index] = element;
                }}
                id={`${idPrefix}-tab-${item.id}`}
                type="button"
                role="tab"
                aria-selected={active}
                tabIndex={active ? 0 : -1}
                onClick={() => {
                  if (!active) selectSection(item.id);
                }}
                onKeyDown={(event) => handleKeyDown(event, index)}
                className={cn(
                  "inline-flex h-11 shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-[14px] border px-4 text-sm font-semibold transition-[background-color,color,border-color,transform] active:scale-[0.96] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-10",
                  active
                    ? "border-[var(--color-violet-deep)]/15 bg-[var(--color-violet-soft)] text-[var(--color-ink-solid)] forced-colors:border-[Highlight]"
                    : "border-transparent text-muted-foreground hover:bg-[var(--color-field)]/70 hover:text-foreground",
                )}
              >
                <Icon className="size-4 shrink-0" aria-hidden />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <div
          ref={setDefaultsSlot}
          className="flex w-full items-center empty:hidden sm:w-auto sm:justify-end"
        />
      </div>

      <div role="tabpanel" aria-labelledby={activeTabId} className="min-w-0">
        {section === "providers" ? (
          <CompanyLlmControls tenantId={tenantId} defaultsSlot={defaultsSlot} />
        ) : (
          <CompanyAiSettingsWorkspace
            apiBase={`/api/superadmin/companies/${encodeURIComponent(tenantId)}/ai`}
          />
        )}
      </div>
    </div>
  );
}
